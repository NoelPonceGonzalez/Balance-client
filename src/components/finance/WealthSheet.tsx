/**
 * 5.A — Patrimonio neto (Wealth). Hoja que se abre desde el Resumen: activos, pasivos, liquidez, financiación,
 * distribución, evolución y los bienes y deudas manuales con sus valoraciones. Las cifras salen de `/api/wealth`
 * (mismas reglas que el Resumen para cuentas y posiciones); aquí no se calcula ningún total.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { SearchPick } from '@/components/SearchPick';
import { AmountField } from '@/components/finance/AmountField';
import { ActionBar, FormGroup, Notice, RowDate, RowStatic, RowSwitch, RowText, VerbChips, type SaveState } from '@/components/finance/FormKit';
import { CoverageNote, Line, MiniLine, Section, ShareBar, money, pct, signedMoney, tone, type Figure } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { createIntent } from '@/lib/idempotency';
import { localDay } from '@/lib/quick-entry';
import { saveErrorText } from '@/lib/save-feedback';
import { cn } from '@/lib/utils';

type Side = 'asset' | 'liability';
type Liquidity = 'available' | 'reserved' | 'marketable' | 'illiquid';

interface Slice { key: string; label: string; eur: number; share: number | null }
interface Distribution { denominator: 'assets' | 'liabilities'; total: number; slices: Slice[] }
interface ItemView {
  id: string; side: Side; kind: string; kindLabel: string; name: string; currency: string; value: number | null; eur: number | null;
  valuedOn: string | null; ageDays: number | null; stale: boolean; counts: boolean; liquidity: Liquidity | null; linkedAssetId: string | null;
  acquisitionValue: number | null; acquiredOn: string | null; sinceAcquisition: number | null; missing: string | null;
}
interface WealthContract {
  meta: { asOf: string };
  extrasIncluded: boolean;
  warnings: string[];
  view: {
    assets: Figure; liabilities: Figure; net: Figure; financial: Figure; nonFinancial: Figure; invested: Figure;
    liquidity: Record<Liquidity, Figure>;
    financed: { assetId: string; name: string; valueEur: number | null; debtEur: number | null; netEur: number | null; financed: number | null }[];
    byClass: Distribution; byCurrency: Distribution; byLiquidity: Distribution; byLocation: Distribution; liabilitiesByKind: Distribution;
    netShares: { financial: number | null; nonFinancial: number | null };
    largest: { label: string; share: number | null } | null;
    items: ItemView[];
    coverage: Figure['coverage'];
  };
}
interface Valuation { id: string; value: number; date: string; note?: string; createdAt: string; supersededBy?: string | null; voided?: boolean }
interface StoredItem { id: string; side: Side; kind: string; name: string; currency: string; eurPerUnit: number | null; liquidity: Liquidity | null; counts: boolean; linkedAssetId: string | null; acquisitionValue: number | null; acquiredOn: string | null; valuations: Valuation[]; notes: string }
interface SeriesPoint { day: string; netEur: number | null; complete: boolean }

const ASSET_KINDS = [
  { id: 'home', label: 'Vivienda' }, { id: 'property', label: 'Inmueble' }, { id: 'vehicle', label: 'Vehículo' }, { id: 'metal', label: 'Metales' },
  { id: 'collectible', label: 'Coleccionable' }, { id: 'deposit', label: 'Depósito' }, { id: 'financial_other', label: 'Otro financiero' }, { id: 'other', label: 'Otro' },
];
const LIABILITY_KINDS = [
  { id: 'mortgage', label: 'Hipoteca' }, { id: 'personal_loan', label: 'Préstamo' }, { id: 'vehicle_loan', label: 'Financiación coche' },
  { id: 'card', label: 'Tarjeta' }, { id: 'debt', label: 'Deuda' }, { id: 'other_liability', label: 'Otro' },
];
const LIQUIDITY_OPTIONS: { id: Liquidity | 'auto'; label: string }[] = [
  { id: 'auto', label: 'Según el tipo' }, { id: 'available', label: 'Disponible' }, { id: 'reserved', label: 'Reservado' },
  { id: 'marketable', label: 'Negociable' }, { id: 'illiquid', label: 'Ilíquido' },
];
const LIQUIDITY_TEXT: Record<Liquidity, string> = { available: 'Efectivo disponible', reserved: 'Efectivo reservado', marketable: 'Inversiones negociables', illiquid: 'Activos ilíquidos' };
const SPREADS = [
  { id: 'byClass', label: 'Clase' }, { id: 'byLiquidity', label: 'Liquidez' }, { id: 'byCurrency', label: 'Moneda' },
  { id: 'byLocation', label: 'Dónde' }, { id: 'liabilitiesByKind', label: 'Deudas' },
] as const;
type Spread = (typeof SPREADS)[number]['id'];

function ageText(days: number | null): string {
  if (days == null) return 'Sin valorar';
  if (days <= 0) return 'Valorado hoy';
  if (days < 45) return `Valorado hace ${days} días`;
  const months = Math.round(days / 30);
  return months < 18 ? `Valorado hace ${months} meses` : `Valorado hace ${Math.round(days / 365)} años`;
}

export function WealthSheet({ hidden, countExtras, onClose }: { hidden: boolean; countExtras: boolean; onClose: () => void }) {
  const [data, setData] = useState<WealthContract | null>(null);
  const [items, setItems] = useState<StoredItem[]>([]);
  const [series, setSeries] = useState<SeriesPoint[]>([]);
  const [error, setError] = useState('');
  const [spread, setSpread] = useState<Spread>('byClass');
  const [screen, setScreen] = useState<{ mode: 'home' } | { mode: 'item'; id: string } | { mode: 'new'; side: Side }>({ mode: 'home' });
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const [wealth, list, line] = await Promise.all([
        api<WealthContract>(`/api/wealth?extras=${countExtras ? 1 : 0}`),
        api<{ items: StoredItem[] }>('/api/wealth/items'),
        api<{ points: SeriesPoint[] }>('/api/wealth/series?days=365').catch(() => ({ points: [] })),
      ]);
      if (mine !== seq.current) return;
      setData(wealth);
      setItems(list.items);
      setSeries(line.points);
      setError('');
    } catch (err) {
      if (mine === seq.current) setError(saveErrorText(err));
    }
  }, [countExtras]);

  useEffect(() => { void load(); }, [load]);

  const view = data?.view;
  const assets = items.filter((item) => item.side === 'asset');
  const current = screen.mode === 'item' ? items.find((item) => item.id === screen.id) : null;
  const currentView = screen.mode === 'item' ? view?.items.find((item) => item.id === screen.id) : null;
  const title = screen.mode === 'new' ? (screen.side === 'asset' ? 'Añadir bien' : 'Añadir deuda') : current ? current.name : 'Patrimonio neto';
  const distribution = view ? view[spread] : null;
  const back = () => setScreen({ mode: 'home' });
  const changed = async () => { await load(); };

  return (
    <Modal title={title} onClose={onClose} wide>
      {screen.mode !== 'home' && (
        <button type="button" onClick={back} className="-mt-1 mb-3 flex items-center gap-1 px-1 text-[14px] font-semibold text-slate-600 dark:text-slate-300">
          <ChevronLeft size={16} aria-hidden /> Patrimonio neto
        </button>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {!view && !error && <p role="status" className="px-1 py-8 text-center text-[14px] text-slate-400">Calculando el patrimonio…</p>}

      {view && screen.mode === 'home' && (
        <div className="space-y-6">
          <div className="space-y-1 px-1">
            <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Patrimonio neto{data?.extrasIncluded ? ' · con extras' : ' · sin extras'}</p>
            <p className={cn('text-[34px] font-semibold leading-none tracking-tight tabular-nums', view.net.eur != null && view.net.eur < 0 && 'text-[#ea3943]')}>{money(view.net.eur, hidden)}</p>
            <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Activos {money(view.assets.eur, hidden)} · Pasivos {money(view.liabilities.eur, hidden)}</p>
          </div>
          <CoverageNote coverage={view.coverage} label="Cifra incompleta" />

          <Section title="Liquidez" aside="sobre activos">
            <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              {(['available', 'reserved', 'marketable', 'illiquid'] as Liquidity[]).map((key) => (
                <Line key={key} label={LIQUIDITY_TEXT[key]} detail={key === 'marketable' ? 'Se pueden vender, pero no son efectivo' : key === 'reserved' ? 'Cuentas de planes de ahorro y depósitos' : key === 'illiquid' ? 'Bienes, inmuebles y lo que no se vende al momento' : undefined} value={money(view.liquidity[key].eur, hidden)} />
              ))}
            </div>
          </Section>

          {view.financed.length > 0 && (
            <Section title="Bienes financiados">
              <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                {view.financed.map((row) => (
                  <Line
                    key={row.assetId}
                    label={row.name}
                    detail={`Vale ${money(row.valueEur, hidden)} · debes ${money(row.debtEur, hidden)}${row.financed != null ? ` · ${pct(row.financed)} financiado` : ''}`}
                    value={money(row.netEur, hidden)}
                    onClick={() => setScreen({ mode: 'item', id: row.assetId })}
                  />
                ))}
              </div>
              <p className="px-1 text-[12px] text-slate-400">Valor neto = valor − deuda. Cada importe cuenta una sola vez en el patrimonio.</p>
            </Section>
          )}

          <Section title="Bienes y deudas" aside={`${items.length}`}>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              {view.items.length === 0 && <p className="py-3 text-[14px] text-slate-500 dark:text-slate-400">Vivienda, coche, metales, hipoteca, préstamos… Lo que no es una cuenta ni una inversión se apunta aquí con su valor y su fecha.</p>}
              {view.items.map((item) => (
                <Line
                  key={item.id}
                  label={item.name}
                  muted={!item.counts}
                  detail={`${item.kindLabel} · ${ageText(item.ageDays)}${item.stale ? ' · conviene actualizarlo' : ''}${item.counts ? '' : ' · no entra en el total'}`}
                  value={item.side === 'liability' ? (item.eur == null ? '—' : `−${money(item.eur, hidden)}`) : money(item.eur, hidden)}
                  valueClass={item.side === 'liability' ? 'text-[#ea3943]' : undefined}
                  onClick={() => setScreen({ mode: 'item', id: item.id })}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setScreen({ mode: 'new', side: 'asset' })} className="h-10 flex-1 rounded-full text-[14px] font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Añadir bien</button>
              <button type="button" onClick={() => setScreen({ mode: 'new', side: 'liability' })} className="h-10 flex-1 rounded-full text-[14px] font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Añadir deuda</button>
            </div>
          </Section>

          <Section title="Distribución" aside={distribution ? `sobre ${distribution.denominator === 'assets' ? 'activos' : 'pasivos'} · ${money(distribution.total, hidden)}` : undefined}>
            <VerbChips id="wealth-spread" label="Ver por" value={spread} options={SPREADS.map((item) => ({ id: item.id, label: item.label }))} onChange={setSpread} />
            <ul className="space-y-2.5 pt-1">
              {distribution && distribution.slices.length === 0 && <li className="px-1 text-[14px] text-slate-400">Nada que repartir todavía.</li>}
              {distribution?.slices.map((slice) => (
                <li key={slice.key} className="space-y-1 px-1">
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="truncate font-medium">{slice.label}</span>
                    <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{money(slice.eur, hidden)} · {pct(slice.share)}</span>
                  </div>
                  <ShareBar share={slice.share} />
                </li>
              ))}
            </ul>
            {view.largest && view.largest.share != null && <p className="px-1 text-[12px] text-slate-400">Mayor concentración: {view.largest.label}, {pct(view.largest.share)} de los activos.</p>}
            {view.netShares.financial == null && view.net.eur != null && view.net.eur <= 0 && <p className="px-1 text-[12px] text-slate-400">Con el patrimonio neto en cero o negativo no se calculan porcentajes sobre el neto.</p>}
          </Section>

          <Section title="Evolución" aside="patrimonio neto con bienes y deudas">
            <MiniLine points={series.map((point) => ({ value: point.netEur, complete: point.complete }))} />
            <p className="px-1 text-[12px] text-slate-400">
              Fotos diarias de cuentas y posiciones (sin extras) más bienes y deudas por su valoración de cada día. Punteado: días con datos incompletos. La gráfica del Resumen no cambia.
            </p>
          </Section>
          {data && data.warnings.length > 0 && <CoverageNote coverage={{ complete: false, missing: data.warnings }} label="Avisos de las cuentas" />}
        </div>
      )}

      {view && screen.mode === 'new' && (
        <ItemForm side={screen.side} assets={assets} onDone={async (id) => { await changed(); setScreen(id ? { mode: 'item', id } : { mode: 'home' }); }} />
      )}
      {view && screen.mode === 'item' && current && (
        <ItemDetail item={current} view={currentView || null} assets={assets} hidden={hidden} onChanged={changed} onArchived={async () => { await changed(); back(); }} />
      )}
    </Modal>
  );
}

function ItemForm({ side, assets, onDone }: { side: Side; assets: StoredItem[]; onDone: (id: string | null) => Promise<void> }) {
  const ids = useId();
  const kinds = side === 'asset' ? ASSET_KINDS : LIABILITY_KINDS;
  const [kind, setKind] = useState(kinds[0].id);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(localDay());
  const [currency, setCurrency] = useState('EUR');
  const [rate, setRate] = useState('');
  const [liquidity, setLiquidity] = useState<Liquidity | 'auto'>('auto');
  const [linked, setLinked] = useState('');
  const [acquisition, setAcquisition] = useState('');
  const [acquiredOn, setAcquiredOn] = useState('');
  const [counts, setCounts] = useState(true);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState('');
  const [intent] = useState(() => createIntent('wealth'));
  const code = currency.trim().toUpperCase() || 'EUR';

  const save = async () => {
    setError('');
    if (!name.trim()) { setError('Ponle un nombre.'); return; }
    if (value.trim() === '') { setError(side === 'asset' ? 'Escribe cuánto vale hoy.' : 'Escribe cuánto queda por pagar.'); return; }
    const body: Record<string, unknown> = {
      side, kind, name: name.trim(), currency: code, value: Number(value), valueDate: date, counts,
      ...(code !== 'EUR' && rate ? { eurPerUnit: Number(rate) } : {}),
      ...(side === 'asset' && liquidity !== 'auto' ? { liquidity } : {}),
      ...(side === 'liability' && linked ? { linkedAssetId: linked } : {}),
      ...(side === 'asset' && acquisition ? { acquisitionValue: Number(acquisition) } : {}),
      ...(side === 'asset' && acquiredOn ? { acquiredOn } : {}),
    };
    setState('saving');
    try {
      const made = await api<{ id: string }>('/api/wealth/items', { method: 'POST', body: JSON.stringify(body), idempotencyKey: intent.keyFor(body) });
      intent.settle();
      setState('saved');
      await onDone(made.id);
    } catch (err) {
      setState('idle');
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    }
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <VerbChips id={`${ids}-kind`} label="Tipo" value={kind} options={kinds} onChange={setKind} />
      <FormGroup>
        <RowText id={`${ids}-name`} label="Nombre" placeholder={side === 'asset' ? 'Piso de Valencia' : 'Hipoteca del piso'} value={name} onChange={setName} maxLength={80} />
      </FormGroup>
      <AmountField id={`${ids}-value`} label={side === 'asset' ? 'Valor actual' : 'Deuda pendiente'} value={value} unit={code === 'EUR' ? '€' : code} decimals={2} onChange={setValue} hint={side === 'asset' ? 'Lo que vale hoy, no lo que costó' : 'Lo que queda por pagar (principal)'} />
      <FormGroup footer="La fecha es desde cuándo vale esta cifra. Actualizarla más adelante no cambia el pasado.">
        <RowDate id={`${ids}-date`} label="Fecha del valor" value={date} onChange={setDate} />
        <RowText id={`${ids}-cur`} label="Moneda" value={currency} onChange={(next) => setCurrency(next.toUpperCase().slice(0, 8))} maxLength={8} />
        {code !== 'EUR' && (
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <label htmlFor={`${ids}-rate`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">€ por 1 {code}</label>
            <AmountField id={`${ids}-rate`} size="row" label="Tipo de cambio" decimals={6} value={rate} onChange={setRate} className="flex-1" />
          </div>
        )}
        <RowSwitch id={`${ids}-counts`} label="Entra en el patrimonio" checked={counts} onChange={setCounts} />
      </FormGroup>
      {code !== 'EUR' && !rate && <Notice tone="info">Sin tipo de cambio se guarda, pero queda fuera del total en euros (se avisa como dato que falta).</Notice>}
      {side === 'asset' ? (
        <>
          <div className="space-y-2">
            <p className="px-1 text-[13px] font-semibold text-slate-500 dark:text-slate-400">Liquidez</p>
            <VerbChips id={`${ids}-liq`} label="Liquidez" value={liquidity} options={LIQUIDITY_OPTIONS} onChange={setLiquidity} />
          </div>
          <FormGroup title="Adquisición (opcional)" footer="Solo para ver la revalorización. No es un ingreso ni un gasto.">
            <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
              <label htmlFor={`${ids}-acq`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">Costó</label>
              <AmountField id={`${ids}-acq`} size="row" label="Valor de adquisición" decimals={2} unit={code === 'EUR' ? '€' : code} value={acquisition} onChange={setAcquisition} className="flex-1" />
            </div>
            <RowDate id={`${ids}-acqd`} label="Fecha de compra" value={acquiredOn} onChange={setAcquiredOn} />
          </FormGroup>
        </>
      ) : (
        <FormGroup footer="Solo informa: la deuda se resta una vez y el bien suma una vez.">
          <SearchPick row label="Financia" empty="Ningún bien" value={linked} options={[{ id: '', label: 'Ningún bien' }, ...assets.map((item) => ({ id: item.id, label: item.name }))]} onChange={setLinked} />
        </FormGroup>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <ActionBar state={state} label="Guardar" onPrimary={() => { void save(); }} />
    </div>
  );
}

function valuationState(entry: Valuation): string {
  if (entry.voided) return 'Retirada';
  if (entry.supersededBy) return 'Corregida';
  return 'Vigente';
}

function ItemDetail({ item, view, assets, hidden, onChanged, onArchived }: { item: StoredItem; view: ItemView | null; assets: StoredItem[]; hidden: boolean; onChanged: () => Promise<void>; onArchived: () => Promise<void> }) {
  const ids = useId();
  const [value, setValue] = useState('');
  const [date, setDate] = useState(localDay());
  const [fixing, setFixing] = useState<Valuation | null>(null);
  const [fixValue, setFixValue] = useState('');
  const [fixDate, setFixDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<'archive' | Valuation | null>(null);
  const [intent] = useState(() => createIntent('wealth'));
  const unit = item.currency === 'EUR' ? '€' : item.currency;
  const history = useMemo(() => [...item.valuations].sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1)), [item.valuations]);
  const linkedName = item.linkedAssetId ? assets.find((asset) => asset.id === item.linkedAssetId)?.name : null;

  const run = async (path: string, method: string, body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(path, { method, body: JSON.stringify(body), idempotencyKey: intent.keyFor([path, body]) });
      intent.settle();
      await onChanged();
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addValue = async () => {
    if (value.trim() === '') { setError('Escribe el valor.'); return; }
    if (await run(`/api/wealth/items/${item.id}/valuations`, 'POST', { value: Number(value), date })) setValue('');
  };
  const correct = async () => {
    if (!fixing || fixValue.trim() === '') return;
    if (await run(`/api/wealth/items/${item.id}/valuations/${fixing.id}/correct`, 'POST', { value: Number(fixValue), date: fixDate || fixing.date })) setFixing(null);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="space-y-1 px-1">
        <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">{view?.kindLabel || item.kind}{item.side === 'liability' ? ' · deuda pendiente' : ''}</p>
        <p className={cn('text-[30px] font-semibold leading-none tracking-tight tabular-nums', item.side === 'liability' && 'text-[#ea3943]')}>
          {view?.value == null ? '—' : hidden ? '•••••' : `${item.side === 'liability' ? '−' : ''}${new Intl.NumberFormat('es-ES', { style: 'currency', currency: item.currency.length === 3 ? item.currency : 'EUR' }).format(view.value)}`}
        </p>
        <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
          {ageText(view?.ageDays ?? null)}{view?.valuedOn ? ` (${formatDay(view.valuedOn)})` : ''}{item.currency !== 'EUR' ? ` · ${money(view?.eur ?? null, hidden)}` : ''}
        </p>
        {view?.sinceAcquisition != null && (
          <p className={cn('text-[13px] font-semibold', tone(view.sinceAcquisition))}>
            {signedMoney(view.sinceAcquisition, hidden)} desde la compra · revalorización, no ingreso
          </p>
        )}
        {linkedName && <p className="text-[13px] text-slate-500 dark:text-slate-400">Financia: {linkedName}</p>}
        {view?.missing && <p className="text-[13px] font-semibold text-amber-700 dark:text-amber-300">{view.missing}</p>}
      </div>

      <Section title={item.side === 'asset' ? 'Actualizar valor' : 'Actualizar deuda pendiente'}>
        <AmountField id={`${ids}-new`} label={item.side === 'asset' ? 'Valor' : 'Pendiente'} value={value} unit={unit} decimals={2} onChange={setValue} hint="Se añade con su fecha; el valor anterior queda en el historial." />
        <FormGroup>
          <RowDate id={`${ids}-newdate`} label="Fecha" value={date} onChange={setDate} />
        </FormGroup>
        <button type="button" disabled={busy} onClick={() => { void addValue(); }} className="h-11 w-full rounded-full bg-slate-950 text-[15px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Guardar valor</button>
      </Section>

      <Section title="Historial de valoraciones" aside={`${history.length}`}>
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
          {history.map((entry) => {
            const live = !entry.voided && !entry.supersededBy;
            return (
              <li key={entry.id} className="py-2.5">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-[15px] font-semibold tabular-nums', !live && 'text-slate-400 line-through')}>{hidden ? '•••••' : `${entry.value.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`}</span>
                    <span className="block text-[13px] text-slate-500 dark:text-slate-400">{formatDay(entry.date)} · {valuationState(entry)}{entry.note ? ` · ${entry.note}` : ''}</span>
                  </span>
                  {live && (
                    <span className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => { setFixing(entry); setFixValue(String(entry.value)); setFixDate(entry.date); }} className="rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Corregir</button>
                      <button type="button" onClick={() => setAsking(entry)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">Retirar</button>
                    </span>
                  )}
                </div>
                {fixing?.id === entry.id && (
                  <div className="mt-2 space-y-2">
                    <AmountField id={`${ids}-fix`} size="row" label="Valor corregido" value={fixValue} unit={unit} decimals={2} onChange={setFixValue} />
                    <FormGroup><RowDate id={`${ids}-fixd`} label="Fecha" value={fixDate} onChange={setFixDate} /></FormGroup>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setFixing(null)} className="h-10 flex-1 rounded-full text-[14px] font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Cancelar</button>
                      <button type="button" disabled={busy} onClick={() => { void correct(); }} className="h-10 flex-1 rounded-full bg-slate-950 text-[14px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Guardar corrección</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="px-1 text-[12px] text-slate-400">Corregir guarda otra valoración y deja la anterior tachada; retirar la quita del cálculo sin borrarla.</p>
      </Section>

      <Section title="Ajustes">
        <FormGroup>
          <RowSwitch id={`${ids}-counts`} label="Entra en el patrimonio" checked={item.counts} disabled={busy} onChange={(next) => { void run(`/api/wealth/items/${item.id}`, 'PATCH', { counts: next }); }} />
          {item.side === 'asset' && (
            <RowStatic label="Liquidez" value={view?.liquidity ? LIQUIDITY_TEXT[view.liquidity] : '—'} />
          )}
          {item.side === 'liability' && (
            <SearchPick row label="Financia" empty="Ningún bien" value={item.linkedAssetId || ''} options={[{ id: '', label: 'Ningún bien' }, ...assets.map((asset) => ({ id: asset.id, label: asset.name }))]} onChange={(id) => { void run(`/api/wealth/items/${item.id}`, 'PATCH', { linkedAssetId: id || null }); }} />
          )}
        </FormGroup>
        {item.side === 'asset' && (
          <VerbChips id={`${ids}-liq`} label="Liquidez" value={(item.liquidity || 'auto') as Liquidity | 'auto'} options={LIQUIDITY_OPTIONS} disabled={busy} onChange={(next) => { void run(`/api/wealth/items/${item.id}`, 'PATCH', { liquidity: next === 'auto' ? null : next }); }} />
        )}
        <button type="button" onClick={() => setAsking('archive')} className="px-1 text-[14px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">Archivar</button>
      </Section>

      {asking && (
        <Notice tone="warn" action={
          <span className="flex gap-2">
            <button type="button" onClick={() => setAsking(null)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold">Cancelar</button>
            <button type="button" disabled={busy} onClick={async () => {
              const target = asking;
              setAsking(null);
              if (target === 'archive') { if (await run(`/api/wealth/items/${item.id}`, 'PATCH', { archived: true })) await onArchived(); }
              else await run(`/api/wealth/items/${item.id}/valuations/${target.id}/void`, 'POST', {});
            }} className="rounded-full bg-[#c8242f] px-3 py-1.5 text-[13px] font-semibold text-white">{asking === 'archive' ? 'Archivar' : 'Retirar'}</button>
          </span>
        }>
          {asking === 'archive'
            ? 'Sale del patrimonio y de la lista. Sus valoraciones se conservan.'
            : 'La valoración deja de contar y se queda en el historial como retirada.'}
        </Notice>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
