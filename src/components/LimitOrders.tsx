import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { createIntent } from '@/lib/idempotency';
import { formatAgo, formatEur, formatNumber, formatPct } from '@/lib/format';
import { saveErrorText } from '@/lib/save-feedback';
import type { HoldingRow } from '@/lib/types';
import { cn, docId } from '@/lib/utils';
import { AmountField } from '@/components/finance/AmountField';
import { FormGroup, Notice, OpSummary, type SummaryLine } from '@/components/finance/FormKit';
import { PieceLogo } from '@/components/finance/PieceLogo';
import { Segmented } from '@/components/Segmented';
import { SearchPick } from '@/components/SearchPick';

type Asset = 'bitcoin' | 'ethereum';
type Currency = 'USD' | 'EUR';

interface LimitOrderRow {
  _id: string;
  asset: Asset;
  spendEur: number;
  limitPrice: number;
  limitCurrency: Currency;
  holdingId: string;
  status: 'open' | 'filling' | 'filled' | 'cancelled' | 'reverted';
  quantity: number | null;
}

const NAMES: Record<Asset, string> = { bitcoin: 'Bitcoin', ethereum: 'Ethereum' };
const SYMBOLS: Record<Asset, string> = { bitcoin: 'BTC', ethereum: 'ETH' };
const ASSET_OPTIONS: { id: Asset; label: string }[] = [{ id: 'bitcoin', label: 'Bitcoin' }, { id: 'ethereum', label: 'Ethereum' }];
const CURRENCY_OPTIONS: { id: Currency; label: string }[] = [{ id: 'EUR', label: '€' }, { id: 'USD', label: '$' }];

const PRESETS: { asset: Asset; spendEur: string; limitPrice: string; limitCurrency: Currency; label: string }[] = [
  { asset: 'bitcoin', spendEur: '1000', limitPrice: '53299.9', limitCurrency: 'EUR', label: 'BTC · 1.000 € a 53.299,90 €' },
  { asset: 'ethereum', spendEur: '500', limitPrice: '1492', limitCurrency: 'EUR', label: 'ETH · 500 € a 1.492 €' },
];

function assetOf(holding: HoldingRow): Asset | null {
  const symbol = holding.symbol.toUpperCase();
  const name = holding.name.toLowerCase();
  if (symbol === 'BTC' || symbol === 'WBTC' || name.includes('bitcoin')) return 'bitcoin';
  if (symbol === 'ETH' || symbol === 'WETH' || symbol === 'BETH' || name.includes('ethereum') || name.includes('ether')) return 'ethereum';
  return null;
}

function priceText(order: { limitPrice: number; limitCurrency: Currency }): string {
  const cents = Number.isInteger(order.limitPrice) ? 0 : 2;
  return new Intl.NumberFormat('es-ES', { minimumFractionDigits: cents, maximumFractionDigits: 2 }).format(order.limitPrice) + (order.limitCurrency === 'USD' ? ' $' : ' €');
}

/**
 * Órdenes límite (Bloque F.2): Balance no envía órdenes a ningún exchange; guarda una copia de la tuya y, cuando
 * el precio leído llega al límite, apunta la compra a ese precio. Mismas reglas y misma petición que antes; ahora
 * los valores se ven y se escriben, hay un resumen antes de guardar y un segundo toque no envía otra orden.
 */
export function LimitOrders({ holdings, onBooked }: { holdings: HoldingRow[]; onBooked: () => void }) {
  const [orders, setOrders] = useState<LimitOrderRow[]>([]);
  const [asset, setAsset] = useState<Asset>('bitcoin');
  const [spendEur, setSpendEur] = useState('1000');
  const [limitPrice, setLimitPrice] = useState('53299.9');
  const [limitCurrency, setLimitCurrency] = useState<Currency>('EUR');
  const [holdingId, setHoldingId] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const sending = useRef(false);
  // B018: una clave por orden; se repite si se vuelve a guardar la misma orden sin confirmación del servidor.
  const [intent] = useState(() => createIntent('limit'));
  const [undoing, setUndoing] = useState<string | null>(null);
  const [undoAsk, setUndoAsk] = useState<string | null>(null);
  const seenFills = useRef<Set<string> | null>(null);
  const pickAsset = useCallback((next: Asset) => { setAsset(next); setProblem(''); }, []);

  const coins = holdings.filter((holding) => holding.assetClass === 'crypto' && holding.currency === 'EUR' && assetOf(holding) != null);

  const load = async () => {
    const data = await api<{ orders: LimitOrderRow[] }>('/api/limits');
    setOrders(data.orders);
    const filled = data.orders.filter((order) => order.status === 'filled').map((order) => order._id);
    if (seenFills.current == null) seenFills.current = new Set(filled);
    else if (filled.some((id) => !seenFills.current?.has(id))) {
      filled.forEach((id) => seenFills.current?.add(id));
      onBooked();
    }
  };

  useEffect(() => {
    let stop = false;
    const pull = () => {
      load().catch((err: Error) => { if (!stop) setError(err.message); });
    };
    pull();
    const timer = window.setInterval(pull, 60_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const match = coins.filter((holding) => assetOf(holding) === asset);
    if (!match.some((holding) => docId(holding) === holdingId)) setHoldingId(match[0] ? docId(match[0]) : '');
  }, [asset, holdings]);

  const spend = Number(spendEur) > 0 ? Number(spendEur) : null;
  const limit = Number(limitPrice) > 0 ? Number(limitPrice) : null;
  const choices = coins.filter((holding) => assetOf(holding) === asset);
  const target = choices.find((holding) => docId(holding) === holdingId) || null;
  const valued = target?.unitMarketValue != null && target.unitMarketValue > 0 ? target.unitMarketValue : null;
  const mark = limitCurrency === 'USD' ? '$' : '€';

  const save = async () => {
    if (busy || sending.current) return;
    setError('');
    setSaved('');
    if (!holdingId) return;
    if (spend == null) { setProblem('Pon cuántos euros quieres meter.'); return; }
    if (limit == null) { setProblem('Pon el precio límite.'); return; }
    setProblem('');
    sending.current = true;
    setBusy(true);
    try {
      const order = { asset, spendEur: spend, limitPrice: limit, limitCurrency, holdingId };
      await api('/api/limits', {
        method: 'POST',
        body: JSON.stringify(order),
        idempotencyKey: intent.keyFor(order),
      });
      intent.settle();
      setSaved(`Orden guardada en espera: ${NAMES[asset]} · ${formatEur(spend)} a ${priceText({ limitPrice: limit, limitCurrency })}.`);
      setOpen(false);
      await load().catch(() => undefined);
    } catch (err) {
      setError(saveErrorText(err));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const cancel = async (id: string) => {
    if (cancelling) return;
    setError('');
    setCancelling(id);
    try {
      await api(`/api/limits/${id}/cancel`, { method: 'POST' });
      setOrders((rows) => rows.map((order) => (order._id === id ? { ...order, status: 'cancelled' } : order)));
      setAsking(null);
    } catch (err) {
      setError(saveErrorText(err));
    } finally {
      setCancelling(null);
    }
  };

  // Deshacer una ejecución (etapa 03): la compra apuntada sale del libro y la orden no se reactiva.
  const undo = async (id: string) => {
    if (undoing) return;
    setError('');
    setUndoing(id);
    try {
      const data = await api<{ order: LimitOrderRow }>(`/api/limits/${id}/undo`, { method: 'POST' });
      setOrders((rows) => rows.map((order) => (order._id === id ? { ...order, ...data.order } : order)));
      setUndoAsk(null);
      onBooked?.();
    } catch (err) {
      setError(saveErrorText(err));
    } finally {
      setUndoing(null);
    }
  };

  const visible = orders.filter((order) => order.status !== 'cancelled');
  const lines: SummaryLine[] = [];
  if (spend != null) lines.push({ label: 'Metes', value: formatEur(spend) });
  if (limit != null) lines.push({ label: `Si ${NAMES[asset]} llega a`, value: `${priceText({ limitPrice: limit, limitCurrency })} o menos` });
  if (spend != null && limit != null && limitCurrency === 'EUR') lines.push({ label: 'Recibirías', value: `${formatNumber(Math.round((spend / limit) * 1e8) / 1e8, 8)} ${SYMBOLS[asset]}`, tag: 'calculado' });
  if (target && target.name !== NAMES[asset]) lines.push({ label: 'Entra en', value: target.name });

  return (
    <section className="rounded-[28px] bg-white p-4 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold">Órdenes límite</h3>
        {!open && (
          <button type="button" onClick={() => { setOpen(true); setSaved(''); }} className="rounded-full bg-slate-950 px-3.5 py-1.5 text-[13px] font-semibold text-white dark:bg-white dark:text-slate-950">Nueva</button>
        )}
      </div>
      <p className="mt-1 text-[13px] font-medium leading-snug text-slate-600 dark:text-slate-400">
        Balance no envía órdenes a ningún exchange: guarda una copia de la tuya. Cuando el precio leído llega a tu límite o baja de él, apunta la compra a ese precio y resta los euros. Hasta entonces no toca el saldo; si la cancelas antes, no se anota nada.
      </p>
      {saved && <div className="mt-3"><Notice>{saved}</Notice></div>}
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      {visible.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/10">
          {visible.map((order) => (
            <li key={order._id} className="py-2.5">
              <div className="flex items-center gap-3">
                <PieceLogo name={NAMES[order.asset]} symbol={SYMBOLS[order.asset]} assetClass="crypto" size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">{NAMES[order.asset]} · {formatEur(order.spendEur)}</span>
                  <span className="block text-[12px] font-medium text-slate-600 dark:text-slate-400">
                    {order.status === 'reverted' ? 'Deshecha · la compra se quitó del saldo' : order.status === 'filled' ? `Apuntada a ${priceText(order)}${order.quantity ? ` · ${formatNumber(order.quantity, 8)} ${SYMBOLS[order.asset]}` : ''}` : order.status === 'filling' ? 'Apuntándose en el saldo…' : `En espera · límite ${priceText(order)}`}
                  </span>
                </span>
                {order.status === 'open' && asking !== order._id && (
                  <button type="button" onClick={() => setAsking(order._id)} className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">Cancelar</button>
                )}
                {order.status === 'filled' && undoAsk !== order._id && (
                  <button type="button" onClick={() => setUndoAsk(order._id)} className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">Deshacer</button>
                )}
              </div>
              {undoAsk === order._id && (
                <div className="mt-2 flex flex-wrap items-center gap-2 pl-11">
                  <p className="text-[12px] font-medium text-slate-600 dark:text-slate-400">Se quita la compra apuntada y vuelven los euros. La orden no vuelve a esperar.</p>
                  <button type="button" disabled={undoing != null} onClick={() => { void undo(order._id); }} className="rounded-full bg-slate-950 px-3 py-1 text-[12px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">{undoing === order._id ? 'Deshaciendo…' : 'Deshacer la compra'}</button>
                  <button type="button" disabled={undoing != null} onClick={() => setUndoAsk(null)} className="px-2 py-1 text-[12px] font-semibold text-slate-600 dark:text-slate-300">Mantener</button>
                </div>
              )}
              {asking === order._id && (
                <div className="mt-2 flex flex-wrap items-center gap-2 pl-11">
                  <p className="text-[12px] font-medium text-slate-600 dark:text-slate-400">Se deja de vigilar y no se anota nada.</p>
                  <button type="button" disabled={cancelling != null} onClick={() => { void cancel(order._id); }} className="rounded-full bg-slate-950 px-3 py-1 text-[12px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">{cancelling === order._id ? 'Cancelando…' : 'Cancelar la orden'}</button>
                  <button type="button" disabled={cancelling != null} onClick={() => setAsking(null)} className="px-2 py-1 text-[12px] font-semibold text-slate-600 dark:text-slate-300">Mantener</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {open && (
        <fieldset disabled={busy} className="mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <Segmented id="limit-asset" label="Cripto de la orden" value={asset} onChange={pickAsset} options={ASSET_OPTIONS} />
          {choices.length === 0 ? (
            <Notice tone="warn">Para guardarla, {NAMES[asset]} tiene que estar en una cuenta en euros.</Notice>
          ) : (
            <>
              <FormGroup footer={valued ? <>Última valoración de {target?.name}: {formatEur(valued)}{target?.valuedAt ? ` (${formatAgo(target.valuedAt)})` : ''}. No es el precio del exchange.</> : undefined}>
                {choices.length > 1 ? (
                  <SearchPick row label="Entra en" value={holdingId} disabled={busy} onChange={setHoldingId} options={choices.map((holding) => ({ id: docId(holding), label: holding.name, hint: `${formatNumber(holding.quantity, 8)} ${holding.symbol}`, logo: <PieceLogo name={holding.name} symbol={holding.symbol} image={holding.quoteImage} assetClass="crypto" /> }))} />
                ) : (
                  <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
                    <span className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">Entra en</span>
                    <span className="flex min-w-0 flex-1 items-center justify-end gap-2.5">
                      <PieceLogo name={choices[0].name} symbol={choices[0].symbol} image={choices[0].quoteImage} assetClass="crypto" />
                      <span className="min-w-0 text-right">
                        <span className="block truncate text-[15px] font-semibold">{choices[0].name}</span>
                        <span className="block truncate text-[12px] font-medium text-slate-500 dark:text-slate-400">{formatNumber(choices[0].quantity, 8)} {choices[0].symbol}</span>
                      </span>
                    </span>
                  </div>
                )}
                <LimitRow id="limit-spend" label="Metes" value={spendEur} unit="€" onChange={(raw) => { setSpendEur(raw); setProblem(''); }} />
                <LimitRow
                  id="limit-price"
                  label="Precio límite"
                  value={limitPrice}
                  unit={mark}
                  hint={valued && limit != null && limitCurrency === 'EUR' ? `${formatPct((limit / valued - 1) * 100)} sobre la valoración` : undefined}
                  onChange={(raw) => { setLimitPrice(raw); setProblem(''); }}
                />
              </FormGroup>
              <div className="flex items-center justify-between gap-3 px-1">
                <span className="text-[13px] font-medium text-slate-600 dark:text-slate-400">Moneda del límite</span>
                <Segmented id="limit-currency" label="Moneda del límite" value={limitCurrency} onChange={setLimitCurrency} options={CURRENCY_OPTIONS} className="w-28" />
              </div>
              {problem && <p role="alert" className="px-1 text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem}</p>}
              <OpSummary
                title="Si se ejecuta"
                lines={lines}
                note={limitCurrency === 'USD' ? 'El límite en dólares se compara con el cambio del momento; la cantidad se calcula entonces.' : 'Se apunta al precio límite, aunque el precio leído sea algo menor.'}
              />
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setAsset(preset.asset);
                      setSpendEur(preset.spendEur);
                      setLimitPrice(preset.limitPrice);
                      setLimitCurrency(preset.limitCurrency);
                      setProblem('');
                    }}
                    className="rounded-full px-3 py-1 text-[12px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200 dark:text-slate-300 dark:ring-white/15"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => { setOpen(false); setProblem(''); setError(''); }} className="rounded-full px-3 py-2 text-[14px] font-semibold text-slate-600 dark:text-slate-300">Ahora no</button>
                <button
                  type="button"
                  disabled={busy || !holdingId}
                  aria-busy={busy || undefined}
                  onClick={() => { void save(); }}
                  className={cn('inline-flex h-11 items-center justify-center gap-2 rounded-full bg-slate-950 px-5 text-[15px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950')}
                >
                  {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" aria-hidden />}
                  {busy ? 'Guardando…' : 'Guardar en espera'}
                </button>
              </div>
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}

function LimitRow({ id, label, value, unit, hint, onChange }: { id: string; label: string; value: string; unit: string; hint?: string; onChange: (raw: string) => void }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
      <label htmlFor={id} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">{label}</label>
      <AmountField id={id} size="row" label={label} value={value} unit={unit} hint={hint} onChange={onChange} className="flex-1" />
    </div>
  );
}
