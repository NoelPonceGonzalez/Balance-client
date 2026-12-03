/**
 * Hoja para apuntar o editar un movimiento (Bloque F.2). Cada operación se compone a su manera con las piezas de
 * `components/finance`: compra y venta con su pieza, cantidad y precio calculado; transferencia como ruta de un
 * sitio a otro; ingresos y gastos con su concepto; el saldo con el ajuste que se apunta. Lo que se envía al
 * servidor (tipos, campos, orden de las validaciones y sus mensajes) es exactamente el de antes.
 */
import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { PlatformLogo } from '@/components/PlatformLogo';
import { SearchPick, type PickOption } from '@/components/SearchPick';
import { AmountField } from '@/components/finance/AmountField';
import { ActionBar, FormGroup, Notice, OpSummary, RowDate, RowStatic, RowSwitch, RowText, TransferRoute, VerbChips, type SaveState, type SummaryLine } from '@/components/finance/FormKit';
import { CategoryHint } from '@/components/finance/CategoryHint';
import { PieceLogo } from '@/components/finance/PieceLogo';
import { growFrom, playFlip } from '@/lib/flip';
import { api, ApiError } from '@/lib/api';
import { createIntent } from '@/lib/idempotency';
import { formatDay, formatNumber } from '@/lib/format';
import { CATEGORIES } from '@/lib/labels';
import { FormProblem, saveErrorText } from '@/lib/save-feedback';
import { adjustmentDirection, outTypeFor, verbNeedsPiece, verbsFor, type VerbId } from '@/lib/verbs';
import { cn } from '@/lib/utils';

export interface SheetAccount {
  id: string;
  name: string;
  kind: string;
  tracking: string;
  currency: string;
  balance: number;
  pricedOn?: string | null;
  /** Nombre para el logo de la plataforma (si no, el del sitio). */
  platform?: string;
}

export interface SheetPiece {
  id: string;
  accountId: string;
  name: string;
  symbol?: string | null;
  image?: string | null;
  assetClass?: string | null;
  /** Lo que Balance tiene apuntado de esta pieza (para orientar, no para validar). */
  held?: number | null;
  /** El mismo dato en texto («127,5 participaciones», «0,0947 BTC»). */
  heldLabel?: string | null;
}

interface Props {
  accounts: SheetAccount[];
  pieces: SheetPiece[];
  accountId: string;
  verb: VerbId;
  allowed?: VerbId[];
  editing?: string | null;
  initial?: {
    amount: string;
    date: string;
    description: string;
    category: string;
    fee: string;
    counterAccountId: string;
    holdingId: string;
    otherHoldingId: string;
    quantity: string;
    otherQuantity: string;
    applyToBalances?: boolean;
    /** Tipo y sentido guardados del movimiento que se edita (B020): una comisión sigue siendo comisión y un ajuste conserva su sentido. */
    type?: string;
    direction?: string;
    /** 5.B.6: retención guardada de un dividendo (texto canónico o vacío). */
    withholding?: string;
  };
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  /** Borra el movimiento que se edita. La hoja pide confirmación antes y enseña el error si lo hay. */
  onDelete?: () => Promise<void>;
  /** Movimiento que se edita, tal como se ve en su fila: sus piezas vuelan desde la fila hasta aquí. */
  identity?: { logo: string; title: string; caption: string; amount: string; tone?: string };
  /** Botón que abrió la hoja: la hoja crece desde él. */
  origin?: DOMRect | null;
  /**
   * B021 (Bloque F.3): render de calentamiento, invisible e inerte, sin `Modal` ni efectos globales. Solo lo usa
   * `SheetWarmup` una vez por sesión cuando el navegador está libre, para que la primera apertura real no pague
   * la compilación del código ni los primeros estilos. Nunca guarda nada.
   */
  warmup?: boolean;
}

const today = () => new Date().toISOString().slice(0, 10);

function emptyExtra() {
  return { description: '', category: '', fee: '', date: today(), counterAccountId: '', holdingId: '', otherHoldingId: '', quantity: '', otherQuantity: '', withholding: '' };
}

/** Cómo se llama lo que se apunta (título de la hoja y confirmaciones). */
const NOUN: Record<VerbId, string> = {
  in: 'entrada', out: 'salida', pass: 'transferencia', balance: 'ajuste de saldo', deposit: 'aportación', withdraw: 'retirada',
  buy: 'compra', sell: 'venta', dividend: 'dividendo', swap: 'cambio', add: 'entrada en la pieza', remove: 'salida de la pieza',
};

const MONEY = new Map<string, Intl.NumberFormat>();
function money(value: number, currency: string, digits = 2): string {
  const code = (currency || 'EUR').toUpperCase();
  const key = `${code}:${digits}`;
  let format = MONEY.get(key);
  if (!format) {
    try {
      format = new Intl.NumberFormat('es-ES', { style: 'currency', currency: code, minimumFractionDigits: 2, maximumFractionDigits: digits });
    } catch {
      format = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: digits });
    }
    MONEY.set(key, format);
  }
  return format.format(value);
}
const unitMoney = (value: number, currency: string) => money(value, currency, Math.abs(value) >= 1 ? 2 : Math.abs(value) >= 0.01 ? 4 : 6);
const signed = (value: number, currency: string) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${money(Math.abs(value), currency)}`;

/** Campo al que apunta cada mensaje de validación (para marcarlo); los mensajes son los de siempre. */
type Spot = 'amount' | 'counter' | 'quantity' | 'piece' | 'other';

export function EntrySheet({ accounts, pieces, accountId, verb, allowed, editing, initial, onClose, onSaved, onDelete, identity, origin, warmup = false }: Props) {
  const ids = useId();
  const [siteId, setSiteId] = useState(accountId);
  const [chosen, setChosen] = useState<VerbId>(verb);
  const [amount, setAmount] = useState(initial?.amount || '');
  const [more, setMore] = useState(Boolean(editing));
  const [extra, setExtra] = useState({ ...emptyExtra(), ...initial, date: initial?.date || today() });
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<{ text: string; spot?: Spot } | null>(null);
  const [duplicate, setDuplicate] = useState('');
  const [state, setState] = useState<SaveState>('idle');
  const [asking, setAsking] = useState(false);
  const [partial, setPartial] = useState('');
  const [choice, setChoice] = useState<boolean | null>(editing && initial?.applyToBalances != null ? initial.applyToBalances : null);
  // B021: las sugerencias de categoría (`datalist`, 11 nodos ocultos) se montan al enfocar un campo que las usa.
  const [suggest, setSuggest] = useState(false);
  // Bloque D: cambios sin guardar (se pregunta antes de cerrar) y un solo envío a la vez.
  const snap = JSON.stringify([siteId, chosen, amount, extra, choice]);
  const startSnap = useRef(snap);
  const dirty = snap !== startSnap.current && state !== 'saved' && !partial;
  const sending = useRef(false);
  // B018: una clave por guardado; se repite si se vuelve a guardar lo mismo sin confirmación del servidor.
  const [intent] = useState(() => createIntent('movement'));
  const closeRef = useRef<(() => void) | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const quantityRef = useRef<HTMLInputElement>(null);
  const site = accounts.find((item) => item.id === siteId) || accounts[0];
  const allVerbs = site ? verbsFor(site.kind, site.tracking) : [];
  const narrowed = allowed?.length ? allVerbs.filter((item) => allowed.includes(item.id)) : allVerbs;
  const verbs = narrowed.length ? narrowed : allVerbs;
  const active = verbs.some((item) => item.id === chosen) ? chosen : verbs[0]?.id || 'out';
  const mine = useMemo(() => pieces.filter((item) => item.accountId === site?.id), [pieces, site?.id]);
  const verbKey = verbs.map((item) => `${item.id}:${item.label}`).join('|');
  const verbOptions = useMemo(() => verbs.map((item) => ({ id: item.id, label: item.label })), [verbKey]);
  const chooseVerb = useCallback((next: VerbId) => { setChosen(next); setProblem(null); setDuplicate(''); }, []);
  const needsPiece = verbNeedsPiece(active);
  const balanceVerb = active === 'balance' && !editing;
  const moveDay = (extra.date || today()).slice(0, 10);
  const pricedDay = (site?.pricedOn || '').slice(0, 10);
  const alreadyInside = Boolean(pricedDay && moveDay <= pricedDay);
  const eur = (site?.currency || 'EUR').toUpperCase() === 'EUR';
  const coinPass = active === 'pass' && Boolean(extra.holdingId);
  const apply = coinPass || (eur && (active === 'balance' || (choice != null ? choice : !alreadyInside)));
  const busy = state !== 'idle';

  const post = async (body: Record<string, unknown>, confirmDuplicate: boolean) => {
    const payload = { ...body, confirmDuplicate };
    const idempotencyKey = intent.keyFor([editing || 'new', body]);
    if (editing) await api(`/api/movements/${editing}`, { method: 'PATCH', body: JSON.stringify(payload), idempotencyKey });
    else await api('/api/movements', { method: 'POST', body: JSON.stringify(payload), idempotencyKey });
  };

  const save = async (confirmDuplicate = false) => {
    if (sending.current || partial) return;
    sending.current = true;
    try {
      await send(confirmDuplicate);
    } finally {
      sending.current = false;
    }
  };

  // Guardado confirmado por el servidor: el visto acompaña a la hoja mientras se va; la lista se refresca a la vez.
  const finished = () => {
    intent.settle();
    setState('saved');
    void Promise.resolve().then(onSaved).catch(() => {});
    window.requestAnimationFrame(() => (closeRef.current ? closeRef.current() : onClose()));
  };

  const send = async (confirmDuplicate = false) => {
    if (!site) return;
    setError('');
    setProblem(null);
    setState('saving');
    const value = Number(amount);
    const quantity = extra.quantity === '' ? null : Number(extra.quantity);
    const fee = extra.fee === '' ? null : Number(extra.fee);
    const base = {
      date: extra.date || today(),
      currency: site.currency || 'EUR',
      category: extra.category,
      description: extra.description,
      accountId: site.id,
      fee,
      applyToBalances: apply,
    };
    try {
      if (!(value > 0) && active !== 'add' && active !== 'remove') throw new FormProblem('Escribe el importe.', 'amount');
      if (active === 'pass' && !extra.counterAccountId) throw new FormProblem('Elige el otro sitio.', 'counter');
      if (coinPass && !(Number(extra.quantity) > 0)) throw new FormProblem('Escribe la cantidad.', 'quantity');
      if (needsPiece && !extra.holdingId) throw new FormProblem('Elige la pieza.', 'piece');
      if ((active === 'buy' || active === 'sell' || active === 'swap') && !(Number(extra.quantity) > 0)) throw new FormProblem('Escribe la cantidad.', 'quantity');
      if (active === 'swap' && (!extra.otherHoldingId || !(Number(extra.otherQuantity) > 0))) throw new FormProblem('Elige la otra pieza y su cantidad.', 'other');
      if (active === 'in') await post({ ...base, type: 'income', amount: value }, confirmDuplicate);
      else if (active === 'out') await post({ ...base, type: outTypeFor(Boolean(editing), initial?.type), amount: value }, confirmDuplicate);
      else if (active === 'pass' && extra.holdingId) {
        const piece = pieces.find((item) => item.id === extra.holdingId);
        const dest = pieces.find((item) => item.accountId === extra.counterAccountId && item.name.trim().toLowerCase() === (piece?.name || '').trim().toLowerCase());
        if (!dest) throw new FormProblem('Esa moneda tiene que estar ya en el otro sitio.', 'counter');
        await post({
          ...base,
          type: 'transfer',
          amount: value,
          counterAccountId: extra.counterAccountId,
          holdingId: extra.holdingId,
          counterHoldingId: dest.id,
          quantity,
          description: extra.description || piece?.name || '',
          applyToBalances: true,
        }, confirmDuplicate);
      } else if (active === 'pass') await post({ ...base, type: 'transfer', amount: value, counterAccountId: extra.counterAccountId }, confirmDuplicate);
      else if (active === 'deposit') await post({ ...base, type: 'deposit', amount: value }, confirmDuplicate);
      else if (active === 'withdraw') await post({ ...base, type: 'withdrawal', amount: value }, confirmDuplicate);
      else if (active === 'dividend') {
        // 5.B.6: la retención es informativa (el importe es lo cobrado). Vacía al editar = se quita.
        const withholding = extra.withholding === '' ? (editing ? null : undefined) : Number(extra.withholding);
        await post({ ...base, type: 'reward', amount: value, category: extra.category || 'Dividendo', ...(withholding !== undefined ? { withholding } : {}) }, confirmDuplicate);
      }
      else if (active === 'buy') await post({ ...base, type: 'buy', amount: value, holdingId: extra.holdingId, quantity }, confirmDuplicate);
      else if (active === 'sell') await post({ ...base, type: 'sell', amount: value, holdingId: extra.holdingId, quantity }, confirmDuplicate);
      else if (active === 'add' || active === 'remove') {
        const count = Number(extra.quantity || amount);
        if (!(count > 0)) throw new FormProblem('Escribe la cantidad.', 'amount');
        await post({ ...base, type: 'adjustment', amount: count, quantity: count, holdingId: extra.holdingId, direction: active === 'add' ? 'in' : 'out', description: extra.description || (active === 'add' ? 'Añadir' : 'Sacar') }, confirmDuplicate);
      } else if (active === 'balance') {
        const target = value;
        const delta = editing ? target : target - site.balance;
        if (Math.abs(delta) < 0.005) throw new FormProblem('El saldo ya es ese.', 'amount');
        // Al editar, el importe es el del ajuste y el sentido es el que tenía (antes salía siempre «entra»).
        const direction = adjustmentDirection(Boolean(editing), initial?.direction, delta);
        await post({ ...base, type: 'adjustment', amount: Math.abs(delta), direction, description: extra.description || 'Este es el saldo' }, confirmDuplicate);
      } else if (active === 'swap') {
        // B020: venta y compra en una sola operación del servidor; o se guardan las dos o ninguna.
        const sell = { ...base, type: 'sell', amount: value, holdingId: extra.holdingId, quantity, description: extra.description || 'Cambio' };
        const buy = { ...base, type: 'buy', amount: value, holdingId: extra.otherHoldingId, quantity: Number(extra.otherQuantity), description: extra.description || 'Cambio' };
        await api('/api/movements/swap', {
          method: 'POST',
          body: JSON.stringify({ sell: { ...sell, confirmDuplicate }, buy: { ...buy, confirmDuplicate: true } }),
          idempotencyKey: intent.keyFor(['swap', sell, buy]),
        });
      }
      finished();
    } catch (err) {
      setState('idle');
      if (err instanceof ApiError && err.code === 'duplicate') setDuplicate(err.message || 'Ya hay un movimiento igual.');
      else if (err instanceof FormProblem) {
        setProblem({ text: err.message, spot: err.field as Spot | undefined });
        if (err.field === 'amount') amountRef.current?.focus({ preventScroll: false });
        else if (err.field === 'quantity') quantityRef.current?.focus({ preventScroll: false });
      } else setError(saveErrorText(err));
    }
  };

  const remove = async () => {
    if (!onDelete || sending.current) return;
    sending.current = true;
    setError('');
    setState('saving');
    try {
      await onDelete();
      setState('saved');
      window.requestAnimationFrame(() => (closeRef.current ? closeRef.current() : onClose()));
    } catch (err) {
      setState('idle');
      setError(err instanceof Error ? err.message : 'No se ha podido eliminar.');
    } finally {
      sending.current = false;
    }
  };

  if (!site) return null;
  const currency = (site.currency || 'EUR').toUpperCase();
  const noun = NOUN[active];
  const title = editing ? `Editar ${noun}` : `Apuntar ${noun}`;
  const amountLabel = balanceVerb ? 'El saldo es'
    : active === 'add' || active === 'remove' ? 'Cantidad'
      : coinPass ? 'Valor en euros'
        : active === 'buy' ? 'Importe pagado'
          : active === 'sell' ? 'Importe recibido'
            : active === 'dividend' ? 'Importe cobrado'
              : active === 'swap' ? 'Valor del cambio'
                : 'Importe';
  const unit = active === 'add' || active === 'remove' ? '' : eur || coinPass ? '€' : currency;
  const piece = mine.find((item) => item.id === extra.holdingId) || pieces.find((item) => item.id === extra.holdingId);
  const otherPiece = mine.find((item) => item.id === extra.otherHoldingId);
  const destination = accounts.find((item) => item.id === extra.counterAccountId);
  const value = Number(amount);
  const qty = Number(extra.quantity);
  const cashVerbs = allVerbs.some((item) => item.id === 'balance');
  const hasCash = cashVerbs || site.kind === 'broker' || site.kind === 'exchange' || site.kind === 'wallet';
  const logoOf = (account: SheetAccount, size = 28) => <PlatformLogo name={account.platform || account.name} size={size} />;
  const pieceOption = (item: SheetPiece): PickOption => ({ id: item.id, label: item.name, hint: item.heldLabel || undefined, logo: <PieceLogo name={item.name} symbol={item.symbol} image={item.image} assetClass={item.assetClass} size={28} /> });
  const accountOption = (item: SheetAccount): PickOption => ({ id: item.id, label: item.name, hint: item.tracking === 'positions' && item.kind !== 'broker' ? undefined : money(item.balance, item.currency), logo: logoOf(item) });
  const spot = problem?.spot;
  const clearSpot = (which: Spot) => { if (spot === which) setProblem(null); };
  const setExtraField = (key: keyof typeof extra, next: string, which?: Spot) => {
    setExtra((current) => ({ ...current, [key]: next }));
    if (which) clearSpot(which);
  };

  const pickSite = (id: string) => {
    setSiteId(id);
    const next = accounts.find((item) => item.id === id);
    const nextVerbs = verbsFor(next?.kind || '', next?.tracking || '');
    // Se mantiene la operación si el otro sitio también la tiene (antes siempre volvía a la primera).
    setChosen(nextVerbs.some((item) => item.id === active) ? active : nextVerbs[0]?.id || 'out');
  };

  const amountHint = (() => {
    if (balanceVerb) return `Balance tiene ahora ${money(site.balance, currency)}`;
    if ((active === 'sell' || active === 'remove') && piece?.heldLabel) return `Tienes ${piece.heldLabel}`;
    if ((active === 'buy' || active === 'out' || active === 'withdraw' || (active === 'pass' && !coinPass)) && hasCash) return `${cashVerbs ? 'Saldo' : 'Efectivo'} en ${site.name}: ${money(site.balance, currency)}`;
    return undefined;
  })();

  const summary: SummaryLine[] = [];
  let summaryNote: string | undefined;
  if ((active === 'buy' || active === 'sell') && piece) {
    const buying = active === 'buy';
    if (value > 0) summary.push({ label: buying ? 'Pagas' : 'Recibes', value: money(value, currency) });
    if (qty > 0) summary.push({ label: buying ? 'Recibes' : 'Vendes', value: `${formatNumber(qty, 8)} ${piece.symbol || piece.name}` });
    if (value > 0 && qty > 0) summary.push({ label: 'Precio por unidad', value: unitMoney(value / qty, currency), tag: 'calculado' });
    if (piece.held != null && qty > 0 && apply) {
      const rest = buying ? piece.held + qty : piece.held - qty;
      summary.push({ label: buying ? 'Tendrás' : 'Te quedarán', value: `${formatNumber(Math.max(0, rest), 8)} ${piece.symbol || piece.name}`, tag: 'estimado' });
    }
    summaryNote = buying
      ? `Balance solo lo apunta: no compra nada en ${site.name}. El precio por unidad sale de lo que escribes.`
      : `Balance solo lo apunta: no vende nada en ${site.name}. La ganancia para la renta se calcula en el informe (método FIFO).`;
  } else if (active === 'pass' && destination) {
    if (coinPass && piece && qty > 0) summary.push({ label: `Sale de ${site.name}`, value: `${formatNumber(qty, 8)} ${piece.symbol || piece.name}` });
    else if (value > 0) {
      summary.push({ label: `Sale de ${site.name}`, value: signed(-value, currency), tone: 'tone-down' });
      summary.push({ label: `Entra en ${destination.name}`, value: signed(value, currency), tone: 'tone-up' });
    }
    if (coinPass) summaryNote = 'Pasa la moneda con su coste. El efectivo se queda y no tributa.';
  } else if (balanceVerb && value > 0) {
    const delta = value - site.balance;
    summary.push({ label: 'Ajuste que se apunta', value: Math.abs(delta) < 0.005 ? 'Ninguno' : signed(delta, currency), tone: delta > 0.004 ? 'tone-up' : delta < -0.004 ? 'tone-down' : undefined, tag: 'calculado' });
  } else if (active === 'swap' && piece && otherPiece && qty > 0 && Number(extra.otherQuantity) > 0) {
    summary.push({ label: 'Sale', value: `${formatNumber(qty, 8)} ${piece.symbol || piece.name}` });
    summary.push({ label: 'Entra', value: `${formatNumber(Number(extra.otherQuantity), 8)} ${otherPiece.symbol || otherPiece.name}` });
    if (value > 0) summary.push({ label: 'Valor apuntado', value: money(value, currency) });
    summaryNote = 'Se guardan dos apuntes: una venta y una compra con el mismo valor.';
  }
  const overselling = active === 'sell' && piece?.held != null && qty > piece.held + 1e-12;

  const pieceRow = (label: string, which: 'holdingId' | 'otherHoldingId', options: SheetPiece[], emptyLabel = 'Elige') => (
    <SearchPick row label={label} empty={emptyLabel} value={extra[which]} disabled={busy} options={options.map(pieceOption)} onChange={(id) => setExtraField(which, id, which === 'holdingId' ? 'piece' : 'other')} />
  );
  const quantityRow = (label: string, which: 'quantity' | 'otherQuantity', unitText?: string | null) => (
    <div className={cn('flex min-h-[52px] items-center gap-3 px-4 py-2', (which === 'quantity' ? spot === 'quantity' : spot === 'other') && 'bg-rose-50/70 dark:bg-rose-500/10')}>
      <label htmlFor={`${ids}-${which}`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">{label}</label>
      <AmountField
        ref={which === 'quantity' ? quantityRef : undefined}
        id={`${ids}-${which}`}
        size="row"
        label={label}
        decimals={8}
        value={extra[which]}
        unit={unitText || undefined}
        disabled={busy}
        invalid={which === 'quantity' ? spot === 'quantity' : spot === 'other'}
        onChange={(raw) => setExtraField(which, raw, which === 'quantity' ? 'quantity' : 'other')}
        className="flex-1"
      />
    </div>
  );
  const siteRow = accounts.length > 1 && !editing
    ? <SearchPick row label={active === 'pass' ? 'Desde' : 'Sitio'} value={site.id} disabled={busy} options={accounts.map(accountOption)} onChange={pickSite} />
    : <RowStatic label={active === 'pass' ? 'Desde' : 'Sitio'} value={site.name} hint={hasCash ? money(site.balance, currency) : undefined} logo={logoOf(site)} />;
  const showApply = eur && active !== 'balance' && !coinPass;
  const showFeeInline = active === 'buy' || active === 'sell' || active === 'swap';
  const showConcept = active === 'in' || active === 'out';

  const content = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {identity && (
          <div className="-mt-1 flex items-center gap-3 rounded-[22px] bg-slate-100/80 px-3 py-3 dark:bg-white/[0.06]">
            <span data-flip-to="logo" className="shrink-0"><PlatformLogo name={identity.logo} size={40} /></span>
            <span className="min-w-0 flex-1">
              <span data-flip-to="name" className="block truncate text-[16px] font-semibold">{identity.title}</span>
              <span className="mt-0.5 block truncate text-[13px] font-medium text-slate-600 dark:text-slate-400">Guardado · {identity.caption}</span>
            </span>
            <span data-flip-to="value" className={cn('shrink-0 text-right text-[16px] font-semibold tabular-nums', identity.tone)}>{identity.amount}</span>
          </div>
        )}
        {!asking && <VerbChips id={`entry-${ids}`} label="Operación" value={active} disabled={busy} options={verbOptions} onChange={chooseVerb} />}

        {asking ? (
          <Notice tone="warn">
            <p className="font-semibold">¿Eliminar esta {noun}?</p>
            <p className="mt-0.5">{initial?.applyToBalances === false
                ? `Se borra de la lista. No había cambiado el saldo${initial.holdingId ? ' ni la pieza' : ''}.`
                : `Se borra y se deshace lo que cambió en el saldo${initial?.holdingId ? ' y en la pieza' : ''}.`} No se puede deshacer.</p>
          </Notice>
        ) : (
          <fieldset disabled={busy} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" onFocusCapture={(event) => { if (!suggest && (event.target as HTMLElement).hasAttribute?.('list')) setSuggest(true); }}>
            {active === 'pass' ? (
              <TransferRoute
                from={siteRow}
                to={<SearchPick row label="Hacia" empty="Elige" value={extra.counterAccountId} disabled={busy} options={accounts.filter((item) => item.id !== site.id).map(accountOption)} onChange={(id) => setExtraField('counterAccountId', id, 'counter')} />}
              />
            ) : (needsPiece || accounts.length > 1) && !editing ? (
              <FormGroup>
                {accounts.length > 1 && siteRow}
                {needsPiece && active !== 'swap' && pieceRow(active === 'sell' || active === 'remove' ? 'Pieza' : active === 'buy' ? 'Qué compras' : 'Pieza', 'holdingId', mine)}
              </FormGroup>
            ) : needsPiece && active !== 'swap' ? (
              <FormGroup>{pieceRow('Pieza', 'holdingId', mine)}</FormGroup>
            ) : null}
            {active === 'pass' && mine.length > 0 && (
              <FormGroup footer={coinPass ? undefined : 'Sin moneda, pasa dinero en euros.'}>
                {pieceRow('Moneda', 'holdingId', mine, 'Solo euros')}
                {coinPass && quantityRow('Cantidad', 'quantity', piece?.symbol)}
              </FormGroup>
            )}
            {spot === 'counter' && problem && <p role="alert" className="-mt-2 px-1 text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem.text}</p>}
            {spot === 'piece' && problem && <p role="alert" className="-mt-2 px-1 text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem.text}</p>}

            {active === 'swap' && (
              <FormGroup title="Sale">
                {pieceRow('Pieza', 'holdingId', mine)}
                {quantityRow('Cantidad', 'quantity', piece?.symbol)}
              </FormGroup>
            )}
            {active === 'swap' && (
              <FormGroup title="Entra">
                {pieceRow('Pieza', 'otherHoldingId', mine.filter((item) => item.id !== extra.holdingId))}
                {quantityRow('Cantidad', 'otherQuantity', otherPiece?.symbol)}
              </FormGroup>
            )}

            <div className={cn('rounded-[22px] px-1', spot === 'amount' && 'ring-2 ring-[#c8242f]/40 ring-offset-4 ring-offset-white dark:ring-[#ff6b6b]/40 dark:ring-offset-slate-900')}>
              <AmountField
                ref={amountRef}
                id={`${ids}-amount`}
                label={amountLabel}
                value={amount}
                unit={unit}
                decimals={active === 'add' || active === 'remove' ? 8 : 2}
                invalid={spot === 'amount'}
                hint={spot === 'amount' && problem ? <span role="alert" className="font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem.text}</span> : amountHint}
                onChange={(raw) => { setAmount(raw); clearSpot('amount'); }}
              />
            </div>

            {(active === 'buy' || active === 'sell') && (
              <FormGroup>
                {quantityRow('Cantidad', 'quantity', piece?.symbol)}
                {value > 0 && qty > 0 && <RowStatic label="Precio por unidad" value={unitMoney(value / qty, currency)} hint="calculado" />}
                {showFeeInline && feeRow()}
              </FormGroup>
            )}
            {overselling && piece?.heldLabel && <Notice tone="warn">Vendes más de lo que Balance tiene apuntado ({piece.heldLabel}). Revisa la cantidad antes de guardar.</Notice>}
            {spot === 'quantity' && problem && active !== 'pass' && <p role="alert" className="-mt-2 px-1 text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem.text}</p>}
            {spot === 'other' && problem && <p role="alert" className="-mt-2 px-1 text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem.text}</p>}
            {active === 'swap' && <FormGroup>{feeRow()}</FormGroup>}

            <FormGroup>
              {showConcept && <RowText id={`${ids}-concept`} label="Concepto" placeholder="Opcional" value={extra.description} onChange={(next) => setExtraField('description', next)} />}
              {showConcept && <RowText id={`${ids}-category`} label="Categoría" placeholder="Opcional" list={`${ids}-categories`} value={extra.category} onChange={(next) => setExtraField('category', next)} />}
              {/* MACROFASE 05: categoría sugerida (discreta; nunca cambia el tipo ni se aplica sola). */}
              {showConcept && <CategoryHint description={extra.description} category={extra.category} direction={active === 'in' ? 'in' : 'out'} onApply={(next) => setExtraField('category', next)} />}
              <RowDate id={`${ids}-date`} label="Fecha" value={extra.date} onChange={(next) => setExtraField('date', next)} />
              {showApply && (
                <RowSwitch
                  id={`${ids}-apply`}
                  label={needsPiece ? 'Cambiar saldo y pieza' : 'Cambiar el saldo'}
                  checked={apply}
                  onChange={(next) => setChoice(next)}
                  note={<>{pricedDay ? `El efectivo es del ${formatDay(pricedDay)}. ` : ''}{apply ? 'Se guarda para la renta y también cambia el saldo.' : 'Se guarda para la renta y no vuelve a cambiar el saldo ni la pieza.'}</>}
                />
              )}
            </FormGroup>

            <OpSummary lines={summary} note={summaryNote} />

            <div>
              <button type="button" aria-expanded={more} onClick={() => setMore((open) => !open)} className="flex items-center gap-1 px-1 text-[14px] font-semibold text-slate-600 dark:text-slate-300">
                {more ? 'Menos detalles' : 'Más detalles'}
                <ChevronDown size={15} className={cn('transition-transform duration-200 motion-reduce:transition-none', more && 'rotate-180')} aria-hidden />
              </button>
              {more && (
                <FormGroup className="mt-2">
                  {!showConcept && <RowText id={`${ids}-description`} label="Descripción" placeholder="Opcional" value={extra.description} onChange={(next) => setExtraField('description', next)} />}
                  {!showConcept && <RowText id={`${ids}-category2`} label="Categoría" placeholder={active === 'dividend' ? 'Dividendo' : 'Opcional'} list={`${ids}-categories`} value={extra.category} onChange={(next) => setExtraField('category', next)} />}
                  {!showFeeInline && feeRow()}
                  {active === 'dividend' && (
                    <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
                      <label htmlFor={`${ids}-withholding`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">
                        Retención
                        <span className="block text-[12px] font-medium text-slate-500 dark:text-slate-400">El importe es lo cobrado</span>
                      </label>
                      <AmountField id={`${ids}-withholding`} size="row" label="Retención" placeholder="0" decimals={2} unit={eur ? '€' : currency} value={extra.withholding} disabled={busy} onChange={(raw) => setExtraField('withholding', raw)} className="flex-1" />
                    </div>
                  )}
                </FormGroup>
              )}
              {suggest && <datalist id={`${ids}-categories`}>{CATEGORIES.map((item) => <option key={item} value={item} />)}</datalist>}
            </div>
          </fieldset>
        )}

        {problem && !spot && <Notice tone="error">{problem.text}</Notice>}
        {duplicate && !asking && (
          <Notice tone="warn">
            <p className="font-semibold">{duplicate}</p>
            <p className="mt-0.5">Si acabas de guardarlo y falló la conexión, seguramente ya está apuntado: revisa la lista antes de guardarlo otra vez.</p>
          </Notice>
        )}
        {partial && <Notice tone="error">{partial}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}

        {asking ? (
          <ActionBar
            state={state}
            tone="danger"
            label={`Eliminar ${noun}`}
            onPrimary={() => { void remove(); }}
            start={<button type="button" disabled={busy} onClick={() => { setAsking(false); setError(''); }} className="rounded-full px-2 py-2 text-[15px] font-semibold text-slate-700 disabled:opacity-50 dark:text-slate-200">Cancelar</button>}
          />
        ) : (
          <ActionBar
            state={partial ? 'idle' : state}
            label={partial ? 'Cerrar' : editing ? 'Guardar cambios' : 'Guardar'}
            onPrimary={() => { if (partial) { if (closeRef.current) closeRef.current(); else onClose(); } else void save(false); }}
            start={onDelete && !partial ? <button type="button" onClick={() => { setAsking(true); setError(''); setDuplicate(''); }} disabled={busy} className="rounded-full px-2 py-2 text-[15px] font-semibold text-[#c8242f] disabled:opacity-50 dark:text-[#ff6b6b]">Eliminar</button> : undefined}
            extra={duplicate && !partial ? <button type="button" onClick={() => { void save(true); }} disabled={busy} className="h-11 rounded-full px-4 text-[15px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 disabled:opacity-50 dark:text-slate-200 dark:ring-white/20">Guardar igualmente</button> : undefined}
          />
        )}
      </div>
  );

  if (warmup) {
    return (
      <div aria-hidden inert className="pointer-events-none fixed left-0 top-0 -z-10 w-[min(100vw,36rem)] p-5" style={{ visibility: 'hidden', contain: 'layout style paint' }}>
        {content}
      </div>
    );
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      dirty={dirty}
      busy={busy}
      entrance={identity ? 'fade' : 'sheet'}
      onShown={identity ? (panel) => playFlip(panel) : origin ? (panel) => growFrom(panel, origin) : undefined}
      closeRef={closeRef}
    >
      {content}
    </Modal>
  );

  function feeRow() {
    return (
      <div key="fee" className="flex min-h-[52px] items-center gap-3 px-4 py-2">
        <label htmlFor={`${ids}-fee`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">
          Comisión
          <span className="block text-[12px] font-medium text-slate-500 dark:text-slate-400">No se resta otra vez</span>
        </label>
        <AmountField id={`${ids}-fee`} size="row" label="Comisión" placeholder="0" decimals={2} unit={eur ? '€' : currency} value={extra.fee} disabled={busy} onChange={(raw) => setExtraField('fee', raw)} className="flex-1" />
      </div>
    );
  }
}
