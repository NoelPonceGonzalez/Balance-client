/**
 * 5.H — Entrada rápida. Un sitio para lo que más se apunta: un gasto o un ingreso (de un día o agrupado por semana,
 * mes o fechas) y la corrección del saldo de una cuenta. No es otro libro: guarda con las mismas rutas que la hoja
 * normal (`POST /api/movements`, `PATCH /api/accounts/:id`), con su clave de idempotencia, y solo da por guardado
 * lo que el servidor confirma. Las plantillas y «Repetir» rellenan el formulario; nunca guardan nada solas.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { PlatformLogo } from '@/components/PlatformLogo';
import { SearchPick, type PickOption } from '@/components/SearchPick';
import { AmountField } from '@/components/finance/AmountField';
import { ActionBar, FormGroup, Notice, OpSummary, RowDate, RowStatic, RowSwitch, RowText, VerbChips, type SaveState, type SummaryLine } from '@/components/finance/FormKit';
import { CategoryHint } from '@/components/finance/CategoryHint';
import type { SheetAccount } from '@/components/EntrySheet';
import { api, ApiError } from '@/lib/api';
import { growFrom } from '@/lib/flip';
import { formatDay } from '@/lib/format';
import { createIntent } from '@/lib/idempotency';
import { CATEGORIES } from '@/lib/labels';
import { budgetHint, pickable, type BudgetRow, type CategoryRow } from '@/lib/finance-view';
import {
  accountingDefault,
  localDay,
  overlapLevel,
  periodFor,
  periodLabel,
  periodProblem,
  periodTag,
  QUICK_PRESETS,
  recentTemplates,
  shiftPeriod,
  templatePeriod,
  type Overlaps,
  type Period,
  type PeriodKind,
  type QuickTemplate,
} from '@/lib/quick-entry';
import { saveErrorText } from '@/lib/save-feedback';
import { verbsFor } from '@/lib/verbs';
import { cn } from '@/lib/utils';

type Mode = 'expense' | 'income' | 'balance';
type Span = 'day' | PeriodKind;

/** Monedas cuyo saldo se corrige con un ajuste del libro (mismas que el servidor: `FIAT_BALANCE`). */
const FIAT = new Set(['EUR', 'USD', 'GBP', 'CHF']);

const MODES: { id: Mode; label: string }[] = [
  { id: 'expense', label: 'Gasto' },
  { id: 'income', label: 'Ingreso' },
  { id: 'balance', label: 'Corregir saldo' },
];

const SPANS: { id: Span; label: string }[] = [
  { id: 'day', label: 'Un día' },
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mes' },
  { id: 'custom', label: 'Fechas' },
];

const MONEY = new Map<string, Intl.NumberFormat>();
function money(value: number, currency: string): string {
  const code = (currency || 'EUR').toUpperCase();
  let format = MONEY.get(code);
  if (!format) {
    try {
      format = new Intl.NumberFormat('es-ES', { style: 'currency', currency: code, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
      format = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    MONEY.set(code, format);
  }
  return format.format(value);
}
const signed = (value: number, currency: string) => `${value > 0.004 ? '+' : value < -0.004 ? '−' : ''}${money(Math.abs(value), currency)}`;

interface Props {
  accounts: SheetAccount[];
  /** «Repetir»: últimos agrupados del usuario (ver `recentTemplates`). */
  recent: QuickTemplate[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  origin?: DOMRect | null;
}

export function QuickEntrySheet({ accounts, recent, onClose, onSaved, origin }: Props) {
  const ids = useId();
  const today = localDay();
  const flowAccounts = useMemo(
    () => accounts.filter((item) => (item.currency || 'EUR').toUpperCase() === 'EUR' && verbsFor(item.kind, item.tracking).some((verb) => verb.id === 'in')),
    [accounts],
  );
  const balanceAccounts = useMemo(
    () => accounts.filter((item) => item.tracking === 'balance' && FIAT.has((item.currency || 'EUR').toUpperCase()) && verbsFor(item.kind, item.tracking).some((verb) => verb.id === 'balance')),
    [accounts],
  );
  const [mode, setMode] = useState<Mode>('expense');
  // MACROFASE 03 (2.1): significado financiero explícito (la categoría ya no lo decide).
  const [meaning, setMeaning] = useState<'' | 'debt_principal' | 'debt_interest' | 'refund'>('');
  const [accountId, setAccountId] = useState(flowAccounts[0]?.id || '');
  const [balanceId, setBalanceId] = useState(balanceAccounts[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [real, setReal] = useState('');
  const [span, setSpan] = useState<Span>('day');
  const [period, setPeriod] = useState<Period | null>(null);
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [choice, setChoice] = useState<boolean | null>(null);
  const [overlaps, setOverlaps] = useState<Overlaps | null>(null);
  const [overlapAsk, setOverlapAsk] = useState(false);
  const [duplicate, setDuplicate] = useState('');
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [state, setState] = useState<SaveState>('idle');
  const [suggest, setSuggest] = useState(false);
  const [picked, setPicked] = useState('');
  // Una clave por guardado (B018); otra intención para la corrección de saldo, que va por otra ruta.
  const [intent] = useState(() => createIntent('movement'));
  const [balanceIntent] = useState(() => createIntent('account'));
  const sending = useRef(false);
  const closeRef = useRef<(() => void) | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const overlapSeq = useRef(0);
  // 5.C.10: «Repetir» con los agrupados de cualquier mes (consulta acotada) y categorías y presupuestos del usuario.
  const [remote, setRemote] = useState<QuickTemplate[] | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [budgets, setBudgets] = useState<{ month: string; rows: BudgetRow[] } | null>(null);
  const snap = JSON.stringify([mode, accountId, balanceId, amount, real, span, period, date, category, description, choice]);
  const startSnap = useRef(snap);
  const dirty = snap !== startSnap.current && state !== 'saved';
  const busy = state !== 'idle';

  const flowing = mode !== 'balance';
  const site = flowAccounts.find((item) => item.id === accountId) || flowAccounts[0];
  const target = balanceAccounts.find((item) => item.id === balanceId) || balanceAccounts[0];
  const grouped = flowing && span !== 'day' && period != null;
  const shownProblem = grouped && period ? periodProblem(period, date) : null;
  const pricedDay = (site?.pricedOn || '').slice(0, 10);
  const alreadyInside = Boolean(pricedDay && date <= pricedDay);
  const apply = choice != null ? choice : !alreadyInside;
  const level = grouped ? overlapLevel(overlaps) : 'none';
  const noun = mode === 'income' ? 'ingreso' : 'gasto';

  const reset = () => { setProblem(''); setError(''); setDuplicate(''); setOverlapAsk(false); };

  // Aviso de solape (solo lectura). Responde al último cambio; uno anterior nunca pisa al nuevo.
  useEffect(() => {
    setOverlaps(null);
    setOverlapAsk(false);
    if (!grouped || !site || !period || periodProblem(period, date)) return;
    const seq = ++overlapSeq.current;
    const wait = window.setTimeout(() => {
      const query = new URLSearchParams({ accountId: site.id, type: mode, category: category.trim(), from: period.from, to: period.to });
      api<Overlaps>(`/api/movements/overlap?${query}`)
        .then((data) => { if (seq === overlapSeq.current) setOverlaps(data); })
        .catch(() => { /* Sin aviso no se bloquea nada: el duplicado exacto lo sigue parando el servidor. */ });
    }, 300);
    return () => window.clearTimeout(wait);
  }, [grouped, site?.id, mode, category, period?.from, period?.to, period?.kind]);

  useEffect(() => {
    let alive = true;
    api<{ movements: Parameters<typeof recentTemplates>[0] }>('/api/finance/quick-recent')
      .then((data) => { if (alive) setRemote(recentTemplates(data.movements, 6)); })
      .catch(() => { /* Sin conexión: se quedan los del mes visible. */ });
    api<{ categories: CategoryRow[] }>('/api/finance/categories')
      .then((data) => { if (alive) setCategories(data.categories); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const budgetMonth = date.slice(0, 7);
  useEffect(() => {
    if (mode !== 'expense' || !/^\d{4}-\d{2}$/.test(budgetMonth)) return;
    let alive = true;
    api<{ month: string; budgets: BudgetRow[] }>(`/api/finance/budgets?month=${budgetMonth}`)
      .then((data) => { if (alive) setBudgets({ month: data.month, rows: data.budgets }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [mode, budgetMonth]);

  const chooseSpan = (next: Span) => {
    reset();
    setSpan(next);
    if (next === 'day') {
      setPeriod(null);
      setDate(today);
      return;
    }
    const fresh = next === 'custom' ? { kind: 'custom' as const, from: period?.from || today, to: period?.to || today } : periodFor(next, today);
    setPeriod(fresh);
    setDate(accountingDefault(fresh, today));
  };

  const movePeriod = (steps: number) => {
    if (!period) return;
    reset();
    const next = shiftPeriod(period, steps);
    setPeriod(next);
    setDate(accountingDefault(next, today));
  };

  const applyTemplate = (template: QuickTemplate) => {
    reset();
    setPicked(template.id);
    setMode(template.type);
    setCategory(template.category);
    setDescription(template.description);
    if (template.amount) setAmount(template.amount);
    if (template.accountId && flowAccounts.some((item) => item.id === template.accountId)) setAccountId(template.accountId);
    const next = templatePeriod(template, today);
    setSpan(template.period || 'day');
    setPeriod(next);
    setDate(next ? accountingDefault(next, today) : today);
    window.requestAnimationFrame(() => amountRef.current?.focus({ preventScroll: true }));
  };

  const finish = () => {
    setState('saved');
    void Promise.resolve().then(onSaved).catch(() => {});
  };

  const close = () => (closeRef.current ? closeRef.current() : onClose());

  const saveFlow = async (confirmDuplicate: boolean, overlapOk: boolean) => {
    if (!site) return;
    const value = Number(amount);
    if (!(value > 0)) {
      setProblem('Escribe un importe mayor que cero.');
      amountRef.current?.focus({ preventScroll: false });
      return;
    }
    if (grouped && period) {
      const wrong = periodProblem(period, date);
      if (wrong) { setProblem(wrong); return; }
      if (level !== 'none' && !overlapOk) { setOverlapAsk(true); return; }
    }
    const body: Record<string, unknown> = {
      type: mode,
      ...(meaning ? { flowKind: meaning } : {}),
      date,
      amount: value,
      currency: 'EUR',
      category: category.trim(),
      description: description.trim(),
      accountId: site.id,
      applyToBalances: apply,
      ...(grouped && period ? { period } : {}),
    };
    setState('saving');
    try {
      await api('/api/movements', { method: 'POST', body: JSON.stringify({ ...body, confirmDuplicate }), idempotencyKey: intent.keyFor(['quick', body]) });
      intent.settle();
      finish();
      window.requestAnimationFrame(close);
    } catch (err) {
      setState('idle');
      if (err instanceof ApiError && err.code === 'duplicate') setDuplicate(err.message || 'Ya hay un movimiento igual.');
      else setError(saveErrorText(err));
    }
  };

  const saveBalance = async () => {
    if (!target) return;
    if (real.trim() === '' || !Number.isFinite(Number(real))) {
      setProblem('Escribe el saldo que ves en la cuenta.');
      return;
    }
    const value = Number(real);
    setState('saving');
    try {
      const result = await api<{ account?: { balance?: number } }>(`/api/accounts/${target.id}`, { method: 'PATCH', body: JSON.stringify({ balance: value }), idempotencyKey: balanceIntent.keyFor([target.id, value]) });
      balanceIntent.settle();
      const confirmed = typeof result?.account?.balance === 'number' ? result.account.balance : value;
      setDone(`Hecho. ${target.name} queda en ${money(confirmed, target.currency)}.`);
      finish();
      window.setTimeout(close, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 400 : 900);
    } catch (err) {
      setState('idle');
      setError(saveErrorText(err));
    }
  };

  const save = async (confirmDuplicate = false, overlapOk = false) => {
    if (sending.current || state === 'saved') return;
    sending.current = true;
    reset();
    try {
      // El solape solo se salta con «Apuntar igualmente» (o al confirmar un duplicado avisado), nunca repitiendo «Apuntar».
      if (flowing) await saveFlow(confirmDuplicate, overlapOk);
      else await saveBalance();
    } finally {
      sending.current = false;
    }
  };

  const logoOf = (account: SheetAccount) => <PlatformLogo name={account.platform || account.name} size={28} />;
  const accountOption = (item: SheetAccount): PickOption => ({ id: item.id, label: item.name, hint: money(item.balance, item.currency), logo: logoOf(item) });
  const templates = [...(remote ?? recent).filter((item) => item.type === mode), ...QUICK_PRESETS.filter((item) => item.type === mode)];
  const categoryOptions = categories.length && flowing ? pickable(categories, mode as 'expense' | 'income') : CATEGORIES;
  const hint = mode === 'expense' && budgets && budgets.month === date.slice(0, 7) ? budgetHint(category, budgets.rows, categories, Number(amount)) : null;

  const balanceLines: SummaryLine[] = [];
  let balanceNote = '';
  if (!flowing && target && real.trim() !== '' && Number.isFinite(Number(real))) {
    const value = Number(real);
    const delta = Math.round((value - target.balance) * 100) / 100;
    balanceLines.push({ label: 'Registrado en Balance', value: money(target.balance, target.currency) });
    balanceLines.push({ label: 'Saldo real', value: money(value, target.currency) });
    balanceLines.push({ label: 'Diferencia', value: Math.abs(delta) < 0.005 ? 'Ninguna' : signed(delta, target.currency), tone: delta > 0.004 ? 'tone-up' : delta < -0.004 ? 'tone-down' : undefined, tag: 'calculado' });
    balanceNote = Math.abs(delta) < 0.005
      ? 'No se apunta nada: el saldo queda confirmado con fecha de hoy.'
      : `Se apunta un ajuste de ${signed(delta, target.currency)} en ${target.name}. No cuenta como ingreso ni como gasto, y se puede deshacer borrando el ajuste.`;
  }

  const flowSummary: SummaryLine[] = [];
  if (flowing && Number(amount) > 0 && site) {
    flowSummary.push({ label: mode === 'income' ? 'Entra en' : 'Sale de', value: site.name });
    flowSummary.push({ label: 'Importe', value: signed(mode === 'income' ? Number(amount) : -Number(amount), 'EUR'), tone: mode === 'income' ? 'tone-up' : 'tone-down' });
    flowSummary.push({ label: 'Fecha contable', value: formatDay(date) });
    if (grouped && period) flowSummary.push({ label: 'Resume', value: periodLabel(period, today) });
  }

  const noAccounts = flowing ? flowAccounts.length === 0 : balanceAccounts.length === 0;

  const content = (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <VerbChips id={`quick-${ids}`} label="Qué apuntas" value={mode} disabled={busy} options={MODES} onChange={(next) => { reset(); setMode(next); setPicked(''); setMeaning(''); }} />

      {noAccounts ? (
        <Notice tone="info">
          {flowing
            ? 'La entrada rápida apunta en cuentas de dinero en euros. Crea una o usa «Nuevo» para otras operaciones.'
            : 'No hay cuentas de saldo en EUR, USD, GBP o CHF que se puedan corregir con un ajuste.'}
        </Notice>
      ) : (
        <fieldset
          disabled={busy}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4"
          onFocusCapture={(event) => { if (!suggest && (event.target as HTMLElement).hasAttribute?.('list')) setSuggest(true); }}
        >
          {flowing && templates.length > 0 && (
            <div role="group" aria-label="Plantillas" data-no-squish className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 pb-0.5">
              {templates.map((template) => {
                const on = picked === template.id;
                const repeat = template.id.startsWith('repetir:');
                return (
                  <button
                    key={template.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => applyTemplate(template)}
                    className={cn(
                      'h-9 shrink-0 rounded-full px-3 text-[13px] font-semibold ring-1 ring-inset transition-colors duration-150 motion-reduce:transition-none',
                      on ? 'bg-slate-950 text-white ring-slate-950 dark:bg-white dark:text-slate-950 dark:ring-white' : 'text-slate-600 ring-slate-200 dark:text-slate-300 dark:ring-white/15',
                    )}
                  >
                    {repeat ? `Repetir · ${template.label}${template.amount ? ` · ${money(Number(template.amount), 'EUR')}` : ''}` : template.label}
                  </button>
                );
              })}
            </div>
          )}

          {flowing && site && (
            <>
              <div className={cn('rounded-[22px] px-1', problem && Number(amount) <= 0 && 'ring-2 ring-[#c8242f]/40 ring-offset-4 ring-offset-white dark:ring-[#ff6b6b]/40 dark:ring-offset-slate-900')}>
                <AmountField
                  ref={amountRef}
                  id={`${ids}-amount`}
                  label={grouped ? `Total del ${noun}` : 'Importe'}
                  value={amount}
                  unit="€"
                  decimals={2}
                  invalid={Boolean(problem) && !(Number(amount) > 0)}
                  hint={`Saldo en ${site.name}: ${money(site.balance, site.currency)}`}
                  onChange={(raw) => { setAmount(raw); setProblem(''); setDuplicate(''); }}
                />
              </div>
              <FormGroup>
                {flowAccounts.length > 1
                  ? <SearchPick row label="Cuenta" value={site.id} disabled={busy} options={flowAccounts.map(accountOption)} onChange={(id) => { reset(); setAccountId(id); }} />
                  : <RowStatic label="Cuenta" value={site.name} hint={money(site.balance, site.currency)} logo={logoOf(site)} />}
                <RowText id={`${ids}-category`} label="Categoría" placeholder="Opcional" list={`${ids}-categories`} value={category} onChange={(next) => { reset(); setCategory(next); }} />
                {hint && (
                  <p className={cn('px-4 pb-2 text-[13px] font-medium', hint.after < 0 ? 'text-[#c8242f] dark:text-[#ff6b6b]' : 'text-slate-500 dark:text-slate-400')}>
                    Presupuesto de {hint.budget.category}: quedan {money(hint.budget.remaining, 'EUR')} de {money(hint.budget.amount, 'EUR')}{Number(amount) > 0 ? ` · con este, ${hint.after < 0 ? `te pasarías ${money(-hint.after, 'EUR')}` : `quedarían ${money(hint.after, 'EUR')}`}` : ''}
                  </p>
                )}
                <RowText id={`${ids}-note`} label="Nota" placeholder="Opcional" maxLength={500} value={description} onChange={(next) => { setDuplicate(''); setDescription(next); }} />
                {/* MACROFASE 05: categoría sugerida (discreta; nunca cambia el tipo ni se aplica sola). */}
                <CategoryHint description={description} category={category} direction={mode === 'income' ? 'in' : 'out'} kind={meaning || null} amount={Number(amount) > 0 ? Number(amount) : null} onApply={(next) => { reset(); setCategory(next); }} />
              </FormGroup>

              <VerbChips
                id={`meaning-${ids}`}
                label="Qué es"
                value={meaning || ('ordinary' as const)}
                disabled={busy}
                options={mode === 'income'
                  ? [{ id: 'ordinary' as const, label: 'Ingreso normal' }, { id: 'refund' as const, label: 'Devolución' }]
                  : [{ id: 'ordinary' as const, label: 'Gasto normal' }, { id: 'debt_principal' as const, label: 'Principal de deuda' }, { id: 'debt_interest' as const, label: 'Interés de deuda' }]}
                onChange={(next) => setMeaning(next === 'ordinary' ? '' : next)}
              />
              {meaning === 'debt_principal' && <p className="-mt-2 px-1 text-[12px] text-slate-500 dark:text-slate-400">Baja la deuda: no cuenta como gasto del mes. Actualiza la deuda pendiente en Patrimonio neto.</p>}
              {meaning === 'refund' && <p className="-mt-2 px-1 text-[12px] text-slate-500 dark:text-slate-400">Resta del gasto de la categoría que elijas; no cuenta como ingreso.</p>}
              <FormGroup
                title="Periodo"
                footer={grouped ? 'La fecha contable es la que cuenta en saldos, resúmenes, filtros e informes. El periodo solo dice qué resume este importe: no se reparte por días.' : undefined}
              >
                <div className="px-4 py-3">
                  <VerbChips id={`span-${ids}`} label="Periodo" value={span} disabled={busy} options={SPANS} onChange={chooseSpan} />
                </div>
                {period && span !== 'custom' && (
                  <div className="flex min-h-[52px] items-center gap-2 px-2 py-1">
                    <button type="button" aria-label="Periodo anterior" onClick={() => movePeriod(-1)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-600 active:bg-slate-100 dark:text-slate-300 dark:active:bg-white/10"><ChevronLeft size={18} /></button>
                    <p aria-live="polite" className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold">{periodLabel(period, today)}</p>
                    <button type="button" aria-label="Periodo siguiente" onClick={() => movePeriod(1)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-600 active:bg-slate-100 dark:text-slate-300 dark:active:bg-white/10"><ChevronRight size={18} /></button>
                  </div>
                )}
                {period && span === 'custom' && (
                  <>
                    <RowDate id={`${ids}-from`} label="Desde" value={period.from} onChange={(next) => { reset(); setPeriod({ ...period, from: next }); if (date < next) setDate(next); }} />
                    <RowDate id={`${ids}-to`} label="Hasta" value={period.to} onChange={(next) => { reset(); setPeriod({ ...period, to: next }); }} />
                  </>
                )}
                <RowDate id={`${ids}-date`} label={grouped ? 'Fecha contable' : 'Fecha'} value={date} onChange={(next) => { reset(); setDate(next); }} />
                <RowSwitch
                  id={`${ids}-apply`}
                  label="Cambiar el saldo"
                  checked={apply}
                  onChange={(next) => setChoice(next)}
                  note={<>{pricedDay ? `El saldo de ${site.name} es del ${formatDay(pricedDay)}. ` : ''}{apply ? 'Se apunta y cambia el saldo.' : 'Se apunta sin volver a cambiar el saldo (ya lo incluye).'}</>}
                />
              </FormGroup>
              {shownProblem && <p role="alert" className="-mt-2 px-1 text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{shownProblem}</p>}

              {level === 'grouped' && overlaps && (
                <Notice tone="warn">
                  <p className="font-semibold">{overlaps.grouped.length === 1 ? `Ya hay un ${noun} agrupado` : `Ya hay ${overlaps.grouped.length} ${noun}s agrupados`} de {category.trim() || 'sin categoría'} en {site.name} que cubre{overlaps.grouped.length === 1 ? '' : 'n'} parte de estas fechas.</p>
                  <ul className="mt-1 space-y-0.5">
                    {overlaps.grouped.slice(0, 3).map((row) => (
                      <li key={row.id} className="tabular-nums">{row.description || 'Sin nota'} · {money(row.amount, row.currency)}{row.period ? ` · ${periodTag(row.period)}` : ''}</li>
                    ))}
                  </ul>
                  <p className="mt-1">Si es el mismo, contaría dos veces. Si es otro, puedes apuntarlo igualmente.</p>
                </Notice>
              )}
              {level === 'singles' && overlaps && (
                <Notice tone={overlapAsk ? 'warn' : 'info'}>
                  En estas fechas ya hay {overlaps.single.count} {overlaps.single.count === 1 ? `${noun} suelto` : `${noun}s sueltos`} de {category.trim() || 'sin categoría'} en {site.name} ({money(overlaps.single.total, 'EUR')}). Si este total los incluye, contarían dos veces.
                </Notice>
              )}
              <OpSummary lines={flowSummary} />
            </>
          )}

          {!flowing && target && (
            <>
              <FormGroup>
                {balanceAccounts.length > 1
                  ? <SearchPick row label="Cuenta" value={target.id} disabled={busy} options={balanceAccounts.map(accountOption)} onChange={(id) => { reset(); setBalanceId(id); setReal(''); }} />
                  : <RowStatic label="Cuenta" value={target.name} logo={logoOf(target)} />}
                <RowStatic label="Registrado en Balance" value={money(target.balance, target.currency)} />
              </FormGroup>
              <div className="rounded-[22px] px-1">
                <AmountField
                  id={`${ids}-real`}
                  label="Saldo real"
                  value={real}
                  unit={(target.currency || 'EUR').toUpperCase() === 'EUR' ? '€' : target.currency}
                  decimals={2}
                  hint="El que ves ahora en la app del banco"
                  onChange={(raw) => { setReal(raw); setProblem(''); }}
                />
              </div>
              <OpSummary title="Resultado" lines={balanceLines} note={balanceNote || undefined} />
            </>
          )}
          {suggest && <datalist id={`${ids}-categories`}>{categoryOptions.map((item) => <option key={item} value={item} />)}</datalist>}
        </fieldset>
      )}

      {problem && !shownProblem && <Notice tone="error">{problem}</Notice>}
      {duplicate && (
        <Notice tone="warn">
          <p className="font-semibold">{duplicate}</p>
          <p className="mt-0.5">Si acabas de guardarlo y falló la conexión, seguramente ya está apuntado: revisa la lista antes de guardarlo otra vez.</p>
        </Notice>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {done && <Notice tone="info"><span role="status">{done}</span></Notice>}

      {!noAccounts && (
        <ActionBar
          state={state}
          label={flowing ? 'Apuntar' : 'Corregir saldo'}
          primaryDisabled={Boolean(shownProblem)}
          onPrimary={() => { void save(false); }}
          extra={
            duplicate
              ? <button type="button" onClick={() => { void save(true, true); }} disabled={busy} className="h-11 rounded-full px-4 text-[15px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 disabled:opacity-50 dark:text-slate-200 dark:ring-white/20">Guardar igualmente</button>
              : overlapAsk
                ? <button type="button" onClick={() => { void save(false, true); }} disabled={busy} className="h-11 rounded-full px-4 text-[15px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 disabled:opacity-50 dark:text-slate-200 dark:ring-white/20">Apuntar igualmente</button>
                : undefined
          }
        />
      )}
    </div>
  );

  return (
    <Modal
      title="Entrada rápida"
      onClose={onClose}
      dirty={dirty}
      busy={busy}
      onShown={origin ? (panel) => growFrom(panel, origin) : undefined}
      closeRef={closeRef}
    >
      {content}
    </Modal>
  );
}
