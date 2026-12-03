/**
 * 5.C — Finanzas personales. Hoja desde el Resumen: el mes (gastos, ingresos, ahorro, categorías, presupuestos,
 * comparación), presupuestos, fijos y suscripciones, calendario de lo previsto y categorías. Lo registrado y lo previsto
 * nunca se mezclan en una cifra. Todo lo calcula `/api/finance`; aquí solo se presenta.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { QuickEntrySheet } from '@/components/QuickEntrySheet';
import { AmountField } from '@/components/finance/AmountField';
import { FormGroup, Notice, RowSwitch, RowText, VerbChips } from '@/components/finance/FormKit';
import { CoverageNote, Line, MiniLine, Section, ShareBar, money, pct, signedMoney, tone } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { createIntent } from '@/lib/idempotency';
import { STATUS_LABEL, categoryKey, monthName, pickable, shiftMonth, type BudgetRow, type CategoryRow } from '@/lib/finance-view';
import { localDay } from '@/lib/quick-entry';
import { saveErrorText } from '@/lib/save-feedback';
import { cn } from '@/lib/utils';
import type { AccountRow } from '@/lib/types';

interface Bucket { key: string; label: string; eur: number; share: number | null; count: number; grouped: number }
interface Summary {
  month: string; from: string; to: string; complete: boolean; elapsedDays: number; days: number; income: number; expenses: number; refunds: number;
  spending: number; savings: number; savingsRate: number | null; invested: number; investmentIncome: number; financing: number;
  internal: { count: number; eur: number }; adjustments: { count: number }; byCategory: Bucket[]; incomeByCategory: Bucket[]; groupedCount: number; unknown: number;
}
interface Overview {
  summary: Summary;
  comparison: {
    basis: 'full' | 'same-days'; previous: { from: string; to: string; income: number; spending: number; savings: number };
    spendingDelta: number; incomeDelta: number; savingsDelta: number; movers: { key: string; label: string; current: number; previous: number; delta: number }[];
    largest: { description: string; category: string; eur: number; explainsIncrease: boolean } | null;
  };
  evolution: { month: string; income: number; spending: number; savings: number; complete: boolean }[];
  budgets: BudgetRow[];
  grouped: { id: string; category: string; description: string; eur: number | null; date: string; period: { kind: string; from: string; to: string } | null }[];
  coverage: { complete: boolean; missing: string[] };
  /** MACROFASE 03 (2.1): clasificados solo por su categoría; se confirman o corrigen aquí. */
  review?: { id: string; date: string; type: string; category: string; description: string; eur: number | null; kind: string }[];
}
interface FixedRow {
  planId: string; planName: string; id: string; kind: 'recurring' | 'interval'; name: string; amount: number; direction: 'in' | 'out'; rhythm: string; category: string;
  subscription: boolean; accountName: string | null; status: 'active' | 'cancelled'; next: { date: string; status: string } | null;
  monthlyEstimate: number; annualEstimate: number; confirmedLastYear: { count: number; eur: number }; pending: string[];
}
interface Fixed { note: string; fixed: FixedRow[]; subscriptions: { items: FixedRow[]; monthlyEstimate: number; annualEstimate: number } }
interface CalendarEvent { date: string; name: string; amount: number; direction: 'in' | 'out'; status: string; source: string; planId: string; planName: string; subscription?: boolean }
interface Calendar { events: CalendarEvent[]; expectedIn: number; expectedOut: number }

const TABS = [
  { id: 'month', label: 'Mes' }, { id: 'budgets', label: 'Presupuestos' }, { id: 'fixed', label: 'Fijos' },
  { id: 'calendar', label: 'Calendario' }, { id: 'categories', label: 'Categorías' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const STATUS_TONE: Record<string, string> = {
  confirmed: 'bg-[#16c784]/10 text-[#0f9d63] dark:text-[#16c784]',
  pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  expected: 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300',
  skipped: 'bg-slate-100 text-slate-400 dark:bg-white/[0.06] dark:text-slate-500',
  cancelled: 'bg-slate-100 text-slate-400 line-through dark:bg-white/[0.06] dark:text-slate-500',
};

function StatusPill({ status }: { status: string }) {
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS_TONE[status] || STATUS_TONE.expected)}>{STATUS_LABEL[status] || status}</span>;
}

export function FinanceSheet({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('month');
  const [month, setMonth] = useState(localDay().slice(0, 7));
  const [overview, setOverview] = useState<Overview | null>(null);
  const [fixed, setFixed] = useState<Fixed | null>(null);
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [error, setError] = useState('');
  const [quick, setQuick] = useState<{ accounts: AccountRow[] } | null>(null);
  const seq = useRef(0);
  const today = localDay();

  const loadMonth = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const next = await api<Overview>(`/api/finance/overview?month=${month}`);
      if (mine === seq.current) { setOverview(next); setError(''); }
    } catch (err) {
      if (mine === seq.current) setError(saveErrorText(err));
    }
  }, [month]);
  const loadFixed = useCallback(async () => { try { setFixed(await api<Fixed>('/api/finance/fixed')); } catch (err) { setError(saveErrorText(err)); } }, []);
  const loadCalendar = useCallback(async () => {
    const to = new Date(Date.parse(`${today}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);
    try { setCalendar(await api<Calendar>(`/api/finance/calendar?from=${today}&to=${to}`)); } catch (err) { setError(saveErrorText(err)); }
  }, [today]);
  const loadCategories = useCallback(async () => { try { setCategories((await api<{ categories: CategoryRow[] }>('/api/finance/categories')).categories); } catch { /* opcional */ } }, []);

  useEffect(() => { void loadMonth(); }, [loadMonth]);
  useEffect(() => {
    if (tab === 'fixed' && !fixed) void loadFixed();
    if (tab === 'calendar' && !calendar) void loadCalendar();
    if ((tab === 'categories' || tab === 'budgets') && !categories.length) void loadCategories();
  }, [tab]);

  const openQuick = async () => {
    try {
      const data = await api<{ accounts: AccountRow[] }>('/api/accounts');
      setQuick({ accounts: data.accounts });
    } catch (err) {
      setError(saveErrorText(err));
    }
  };

  const s = overview?.summary;
  return (
    <Modal title="Finanzas personales" onClose={onClose} wide>
      <div className="space-y-5">
        <VerbChips id="finance-tab" label="Apartado" value={tab} options={TABS.map((item) => ({ id: item.id, label: item.label }))} onChange={setTab} />
        {error && <Notice tone="error">{error}</Notice>}

        {tab === 'month' && (
          <>
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Mes anterior" onClick={() => setMonth(shiftMonth(month, -1))} className="grid h-10 w-10 place-items-center rounded-full active:bg-slate-100 dark:active:bg-white/10"><ChevronLeft size={18} /></button>
              <p aria-live="polite" className="flex-1 text-center text-[15px] font-semibold">{monthName(month)}{s && !s.complete ? ` · en curso (día ${s.elapsedDays} de ${s.days})` : ''}</p>
              <button type="button" aria-label="Mes siguiente" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))} className="grid h-10 w-10 place-items-center rounded-full disabled:opacity-30 active:bg-slate-100 dark:active:bg-white/10"><ChevronRight size={18} /></button>
            </div>
            {!s && !error && <p role="status" className="py-8 text-center text-[14px] text-slate-400">Calculando el mes…</p>}
            {s && overview && (
              <>
                <div className="space-y-1 px-1">
                  <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Gastado</p>
                  <p className="text-[34px] font-semibold leading-none tracking-tight tabular-nums">{money(s.spending, hidden)}</p>
                  <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
                    Ingresos {money(s.income, hidden)} · ahorro <span className={tone(s.savings)}>{signedMoney(s.savings, hidden)}</span>
                    {s.savingsRate != null ? ` (${pct(s.savingsRate)})` : s.income <= 0 ? ' · sin ingresos registrados, sin tasa de ahorro' : ''}
                  </p>
                </div>
                <button type="button" onClick={() => { void openQuick(); }} className="h-10 w-full rounded-full text-[14px] font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Entrada rápida</button>
                <CoverageNote coverage={overview.coverage} />
                {overview.review && overview.review.length > 0 && <ReviewList rows={overview.review} hidden={hidden} onChanged={loadMonth} />}

                {overview.budgets.length > 0 && (
                  <Section title="Presupuestos">
                    <ul className="space-y-2.5">
                      {overview.budgets.map((row) => (
                        <li key={row.id} className="space-y-1 px-1">
                          <div className="flex items-baseline justify-between gap-3 text-[14px]">
                            <span className="truncate font-medium">{row.category}</span>
                            <span className={cn('shrink-0 tabular-nums', row.over ? 'font-semibold text-[#ea3943]' : 'text-slate-500 dark:text-slate-400')}>
                              {money(row.spent, hidden)} de {money(row.amount, hidden)}
                            </span>
                          </div>
                          <ShareBar share={row.used} className={row.over ? '[&>span]:bg-[#ea3943]' : undefined} />
                          {/* M06.5.B (4): el exceso va debajo, como en «Presupuestos»; en la línea de arriba cortaba el nombre. */}
                          {row.over && <p className="text-[12px] font-semibold text-[#ea3943]">Excedido en {money(row.overBy, hidden)}</p>}
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}

                <Section title="Gastos por categoría" aside={`sobre ${money(s.spending, hidden)}`}>
                  <ul className="space-y-2.5">
                    {s.byCategory.length === 0 && <li className="px-1 text-[14px] text-slate-400">Sin gastos registrados este mes.</li>}
                    {s.byCategory.map((row) => (
                      <li key={row.key} className="space-y-1 px-1">
                        <div className="flex items-baseline justify-between gap-3 text-[14px]">
                          <span className="truncate font-medium">{row.label}{row.grouped > 0 ? <span className="ml-1.5 text-[12px] font-medium text-slate-400">· {row.grouped} agrupado{row.grouped === 1 ? '' : 's'}</span> : null}</span>
                          <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{money(row.eur, hidden)} · {pct(row.share)}</span>
                        </div>
                        <ShareBar share={row.share} />
                      </li>
                    ))}
                  </ul>
                  {s.refunds > 0 && <p className="px-1 text-[12px] text-slate-400">Incluye {money(s.refunds, hidden)} de devoluciones restadas de su categoría.</p>}
                </Section>

                {s.incomeByCategory.length > 0 && (
                  <Section title="Ingresos">
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                      {s.incomeByCategory.map((row) => <Line key={row.key} label={row.label} detail={`${row.count} apunte${row.count === 1 ? '' : 's'}`} value={money(row.eur, hidden)} />)}
                    </div>
                  </Section>
                )}

                <Section title="No es gasto ni ingreso">
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                    <Line label="Puesto en inversiones" detail="Traspasos a cuentas de inversión y aportaciones, menos lo que vuelve" value={signedMoney(s.invested, hidden)} />
                    <Line label="Rendimiento de inversiones" detail="Dividendos, intereses y recompensas: resultado de invertir, no salario" value={money(s.investmentIncome, hidden)} />
                    <Line label="Amortización de deudas" detail="Principal pagado: baja la deuda, no es consumo" value={money(s.financing, hidden)} />
                    <Line label="Traspasos entre tus cuentas" detail={`${s.internal.count} movimiento${s.internal.count === 1 ? '' : 's'}`} value={money(s.internal.eur, hidden)} />
                    <Line label="Correcciones de saldo" detail="Ajustes con traza; no cuentan como gasto ni ingreso" value={String(s.adjustments.count)} />
                  </div>
                </Section>

                <Section title="Frente al mes anterior" aside={overview.comparison.basis === 'same-days' ? `a misma fecha (hasta el ${formatDay(overview.comparison.previous.to)})` : 'meses completos'}>
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                    <Line label="Gasto" detail={`Antes ${money(overview.comparison.previous.spending, hidden)}`} value={signedMoney(overview.comparison.spendingDelta, hidden)} valueClass={tone(-overview.comparison.spendingDelta)} />
                    <Line label="Ingresos" detail={`Antes ${money(overview.comparison.previous.income, hidden)}`} value={signedMoney(overview.comparison.incomeDelta, hidden)} valueClass={tone(overview.comparison.incomeDelta)} />
                    <Line label="Ahorro" detail={`Antes ${signedMoney(overview.comparison.previous.savings, hidden)}`} value={signedMoney(overview.comparison.savingsDelta, hidden)} valueClass={tone(overview.comparison.savingsDelta)} />
                  </div>
                  {overview.comparison.movers.length > 0 && (
                    <p className="px-1 text-[13px] text-slate-500 dark:text-slate-400">
                      Lo que más cambia: {overview.comparison.movers.slice(0, 3).map((row) => `${row.label} ${signedMoney(row.delta, hidden)}`).join(' · ')}
                    </p>
                  )}
                  {overview.comparison.largest?.explainsIncrease && (
                    <p className="px-1 text-[13px] text-slate-500 dark:text-slate-400">
                      Un solo gasto explica buena parte de la subida: {overview.comparison.largest.description} ({money(overview.comparison.largest.eur, hidden)}).
                    </p>
                  )}
                </Section>

                <Section title="Ahorro de los últimos 12 meses">
                  <MiniLine points={overview.evolution.map((row) => ({ value: row.savings, complete: row.complete }))} />
                  <p className="px-1 text-[12px] text-slate-400">Ingresos menos gastos de cada mes. El tramo punteado es el mes en curso. Depende de lo que hayas registrado.</p>
                </Section>
              </>
            )}
          </>
        )}

        {tab === 'budgets' && <BudgetsPanel month={month} categories={categories} hidden={hidden} onChanged={loadMonth} />}
        {tab === 'fixed' && <FixedPanel data={fixed} categories={categories} hidden={hidden} onChanged={async () => { await loadFixed(); setCalendar(null); }} />}
        {tab === 'calendar' && (
          calendar ? (
            <div className="space-y-4">
              <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                <Line label="Previsto que salga (60 días)" detail="Fijos, suscripciones y gastos planeados sin confirmar" value={money(calendar.expectedOut, hidden)} />
                <Line label="Previsto que entre" value={money(calendar.expectedIn, hidden)} />
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                {calendar.events.length === 0 && <li className="py-3 text-[14px] text-slate-400">Nada previsto en los próximos 60 días. Los fijos y gastos planeados de tus planes aparecen aquí.</li>}
                {calendar.events.map((row, index) => (
                  <li key={`${row.planId}-${row.name}-${row.date}-${index}`}>
                    <button type="button" onClick={() => { window.dispatchEvent(new CustomEvent('pat-plan', { detail: row.planId })); onClose(); }} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-2.5 text-left active:bg-slate-50 dark:active:bg-white/[0.04]">
                      <span className="w-12 shrink-0 text-[13px] font-semibold tabular-nums text-slate-500">{formatDay(row.date)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{row.name}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-slate-500 dark:text-slate-400"><StatusPill status={row.status} /> {row.planName}{row.subscription ? ' · suscripción' : ''}</span>
                      </span>
                      <span className={cn('shrink-0 text-[15px] font-semibold tabular-nums', row.direction === 'in' && 'text-[#16c784]')}>{row.direction === 'in' ? '+' : '−'}{money(row.amount, hidden)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="px-1 text-[12px] text-slate-400">Lo previsto no cambia ningún saldo. Toca un pago para ir a su plan.</p>
            </div>
          ) : <p role="status" className="py-8 text-center text-[14px] text-slate-400">Cargando el calendario…</p>
        )}
        {tab === 'categories' && <CategoriesPanel categories={categories} onChanged={loadCategories} />}
      </div>
      {quick && (
        <QuickEntrySheet
          accounts={quick.accounts.filter((account) => !account.archived).map((account) => ({ id: String(account._id), name: account.name, kind: account.kind, tracking: account.tracking, currency: account.currency, balance: account.balance, pricedOn: account.balanceUpdatedAt || null, platform: account.platform || account.name }))}
          recent={[]}
          onClose={() => setQuick(null)}
          onSaved={loadMonth}
        />
      )}
    </Modal>
  );
}

const KIND_TEXT: Record<string, string> = { debt_principal: 'principal de deuda', refund: 'devolución' };

/** Movimientos que solo la categoría clasifica (convención antigua): confirmar o dejar como ordinario. Sin tocar importes. */
function ReviewList({ rows, hidden, onChanged }: { rows: NonNullable<Overview['review']>; hidden: boolean; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [intent] = useState(() => createIntent('finance'));
  const decide = async (id: string, flowKind: string) => {
    if (busy) return;
    setBusy(id);
    setError('');
    const body = { flowKind };
    try {
      await api(`/api/movements/${id}/flow`, { method: 'PATCH', body: JSON.stringify(body), idempotencyKey: intent.keyFor([id, body]) });
      intent.settle();
      await onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    } finally {
      setBusy('');
    }
  };
  return (
    <Section title="Para revisar" aside={`${rows.length}`}>
      <p className="px-1 text-[13px] text-slate-500 dark:text-slate-400">Estos movimientos se clasifican solo por el nombre de su categoría. Confírmalo para que deje de depender del nombre.</p>
      <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
        {rows.map((row) => (
          <li key={row.id} className="space-y-2 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{row.description || row.category}</span>
                <span className="block text-[13px] text-slate-500 dark:text-slate-400">{formatDay(row.date)} · {row.category} · se trata como {KIND_TEXT[row.kind] || row.kind}</span>
              </span>
              <span className="shrink-0 text-[15px] font-semibold tabular-nums">{money(row.eur, hidden)}</span>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={Boolean(busy)} onClick={() => { void decide(row.id, row.kind); }} className="h-9 flex-1 rounded-full bg-slate-950 text-[13px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Sí, es {KIND_TEXT[row.kind] || row.kind}</button>
              <button type="button" disabled={Boolean(busy)} onClick={() => { void decide(row.id, row.type === 'income' ? 'income' : 'expense'); }} className="h-9 flex-1 rounded-full text-[13px] font-semibold ring-1 ring-inset ring-slate-200 disabled:opacity-50 dark:ring-white/15">{row.type === 'income' ? 'Es un ingreso normal' : 'Es un gasto normal'}</button>
            </div>
          </li>
        ))}
      </ul>
      {error && <Notice tone="error">{error}</Notice>}
    </Section>
  );
}

function BudgetsPanel({ month, categories, hidden, onChanged }: { month: string; categories: CategoryRow[]; hidden: boolean; onChanged: () => Promise<void> }) {
  const ids = useId();
  const [rows, setRows] = useState<BudgetRow[] | null>(null);
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [editing, setEditing] = useState<{ id: string; amount: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [intent] = useState(() => createIntent('finance'));
  const load = useCallback(async () => {
    try { setRows((await api<{ budgets: BudgetRow[] }>(`/api/finance/budgets?month=${month}`)).budgets); } catch (err) { setError(saveErrorText(err)); }
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const send = async (path: string, method: string, body: Record<string, unknown>) => {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      await api(path, { method, body: JSON.stringify(body), idempotencyKey: intent.keyFor([path, body]) });
      intent.settle();
      await Promise.all([load(), onChanged()]);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="px-1 text-[13px] text-slate-500 dark:text-slate-400">Presupuestos de {monthName(month)}. Son una referencia: no apartan ni mueven dinero. Una categoría incluye sus subcategorías.</p>
      <ul className="space-y-3">
        {rows?.length === 0 && <li className="px-1 text-[14px] text-slate-400">Todavía no hay presupuestos.</li>}
        {rows?.map((row) => (
          <li key={row.id} className="space-y-1.5 px-1">
            <div className="flex items-baseline justify-between gap-3 text-[14px]">
              <span className="truncate font-semibold">{row.category}</span>
              <span className={cn('shrink-0 tabular-nums', row.over ? 'font-semibold text-[#ea3943]' : 'text-slate-500 dark:text-slate-400')}>{money(row.spent, hidden)} de {money(row.amount, hidden)}</span>
            </div>
            <ShareBar share={row.used} className={row.over ? '[&>span]:bg-[#ea3943]' : undefined} />
            {/* M06.5.B (4): el porcentaje baja a esta línea; arriba cortaba el nombre de la categoría. */}
            <p className={cn('text-[12px]', row.over ? 'font-semibold text-[#ea3943]' : 'text-slate-500 dark:text-slate-400')}>{row.over ? `Excedido en ${money(row.overBy, hidden)}` : `Quedan ${money(row.remaining, hidden)}`} · {pct(row.used)}</p>
            {editing?.id === row.id ? (
              <div className="space-y-2">
                <AmountField id={`${ids}-edit`} size="row" label="Nuevo importe" value={editing.amount} unit="€" decimals={2} onChange={(raw: string) => setEditing({ id: row.id, amount: raw })} />
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditing(null)} className="h-9 flex-1 rounded-full text-[13px] font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Cancelar</button>
                  <button type="button" disabled={busy || !(Number(editing.amount) > 0)} onClick={async () => { if (await send(`/api/finance/budgets/${row.id}`, 'PATCH', { amount: Number(editing.amount), fromMonth: month })) setEditing(null); }} className="h-9 flex-1 rounded-full bg-slate-950 text-[13px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Desde {monthName(month, false).toLowerCase()}</button>
                </div>
              </div>
            ) : (
              <div className="flex gap-3">
                <button type="button" onClick={() => setEditing({ id: row.id, amount: String(row.amount) })} className="tap-wide text-[13px] font-semibold text-slate-600 dark:text-slate-300">Cambiar importe</button>
                <button type="button" disabled={busy} onClick={() => { void send(`/api/finance/budgets/${row.id}`, 'PATCH', { archived: true }); }} className="tap-wide text-[13px] font-semibold text-[#c8242f] dark:text-[#ff6b6b]">Quitar</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Section title="Nuevo presupuesto">
        <FormGroup footer={`Desde ${monthName(month).toLowerCase()} en adelante. Los meses anteriores no cambian.`}>
          <RowText id={`${ids}-cat`} label="Categoría" list={`${ids}-cats`} value={category} onChange={setCategory} />
        </FormGroup>
        <datalist id={`${ids}-cats`}>{pickable(categories, 'expense').map((name) => <option key={name} value={name} />)}</datalist>
        <AmountField id={`${ids}-amount`} label="Al mes" value={amount} unit="€" decimals={2} onChange={setAmount} />
        <button type="button" disabled={busy || !category.trim() || !(Number(amount) > 0)} onClick={async () => { if (await send('/api/finance/budgets', 'POST', { category: category.trim(), amount: Number(amount), from: month })) { setCategory(''); setAmount(''); } }} className="h-11 w-full rounded-full bg-slate-950 text-[15px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Crear presupuesto</button>
      </Section>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

function FixedPanel({ data, categories, hidden, onChanged }: { data: Fixed | null; categories: CategoryRow[]; hidden: boolean; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [intent] = useState(() => createIntent('finance'));
  if (!data) return <p role="status" className="py-8 text-center text-[14px] text-slate-400">Cargando los fijos…</p>;
  const act = async (row: FixedRow, body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    const payload = { planId: row.planId, kind: row.kind, itemId: row.id, ...body };
    try {
      await api('/api/finance/fixed/state', { method: 'POST', body: JSON.stringify(payload), idempotencyKey: intent.keyFor(payload) });
      intent.settle();
      await onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    } finally {
      setBusy(false);
    }
  };
  const expenseCats = pickable(categories, 'expense');
  return (
    <div className="space-y-5">
      <Section title="Suscripciones" aside="estimación">
        <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
          <Line label="Al mes" detail={`${data.subscriptions.items.filter((row) => row.status === 'active').length} activas`} value={money(data.subscriptions.monthlyEstimate, hidden)} />
          <Line label="Al año" value={money(data.subscriptions.annualEstimate, hidden)} />
        </div>
        {data.subscriptions.items.length === 0 && <p className="px-1 text-[13px] text-slate-400">Marca un fijo como suscripción para verlo aquí.</p>}
      </Section>
      <Section title="Fijos de tus planes" aside={`${data.fixed.length}`}>
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
          {data.fixed.length === 0 && <li className="py-3 text-[14px] text-slate-400">No hay fijos en tus planes. Se añaden desde Planes.</li>}
          {data.fixed.map((row) => {
            const key = `${row.planId}:${row.id}`;
            const expanded = open === key;
            return (
              <li key={key}>
                <Line
                  label={row.name}
                  muted={row.status === 'cancelled'}
                  detail={`${row.planName} · ${row.rhythm}${row.next ? ` · próximo ${formatDay(row.next.date)}` : ''}${row.subscription ? ' · suscripción' : ''}${row.status === 'cancelled' ? ' · cancelado en Balance' : ''}`}
                  value={`${row.direction === 'in' ? '+' : '−'}${money(row.amount, hidden)}`}
                  onClick={() => setOpen(expanded ? null : key)}
                />
                {expanded && (
                  <div className="mb-3 space-y-2 rounded-2xl bg-slate-50/80 px-3 py-3 text-[13px] dark:bg-white/[0.04]">
                    <p>Equivale a {money(row.monthlyEstimate, hidden)} al mes · {money(row.annualEstimate, hidden)} al año (estimación).</p>
                    <p>Confirmados en 12 meses: {row.confirmedLastYear.count} ({money(row.confirmedLastYear.eur, hidden)} con el importe previsto){row.pending.length ? ` · ${row.pending.length} pendientes de confirmar` : ''}.</p>
                    {row.accountName && <p>Cuenta prevista: {row.accountName}</p>}
                    <FormGroup>
                      <RowSwitch id={`sub-${key}`} label="Es una suscripción" checked={row.subscription} disabled={busy} onChange={(next) => { void act(row, { action: 'tag', subscription: next }); }} />
                    </FormGroup>
                    <div className="flex flex-wrap gap-1.5">
                      {expenseCats.slice(0, 12).map((name) => (
                        <button key={name} type="button" disabled={busy} aria-pressed={categoryKey(name) === categoryKey(row.category)} onClick={() => { void act(row, { action: 'tag', category: categoryKey(name) === categoryKey(row.category) ? '' : name }); }} className={cn('rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ring-inset', categoryKey(name) === categoryKey(row.category) ? 'bg-slate-950 text-white ring-slate-950 dark:bg-white dark:text-slate-950' : 'ring-slate-200 dark:ring-white/15')}>{name}</button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {row.next && row.status === 'active' && <button type="button" disabled={busy} onClick={() => { void act(row, { action: 'skip', date: row.next?.date }); }} className="rounded-full px-3 py-1.5 font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Omitir el del {formatDay(row.next.date)}</button>}
                      {row.status === 'active'
                        ? <button type="button" disabled={busy} onClick={() => { void act(row, { action: 'cancel' }); }} className="rounded-full px-3 py-1.5 font-semibold text-[#c8242f] dark:text-[#ff6b6b]">Cancelar en Balance</button>
                        : <button type="button" disabled={busy} onClick={() => { void act(row, { action: 'reactivate' }); }} className="rounded-full px-3 py-1.5 font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">Reactivar</button>}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="px-1 text-[12px] text-slate-400">{data.note} Omitir o cancelar aquí no cambia los avisos ni la previsión del plan: para dejar de recibir el aviso, quita el fijo del plan.</p>
      </Section>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

function CategoriesPanel({ categories, onChanged }: { categories: CategoryRow[]; onChanged: () => Promise<void> }) {
  const ids = useId();
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [intent] = useState(() => createIntent('finance'));
  const roots = categories.filter((item) => !item.parent);
  const save = async (body: Record<string, unknown>) => {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      await api('/api/finance/categories', { method: 'POST', body: JSON.stringify(body), idempotencyKey: intent.keyFor(body) });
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
  return (
    <div className="space-y-5">
      <p className="px-1 text-[13px] text-slate-500 dark:text-slate-400">Archivar una categoría la quita de las sugerencias; sus movimientos se quedan como estaban. Nada se reclasifica solo. «Esencial» (con sus subcategorías) es lo que usa el fondo de emergencia.</p>
      <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
        {roots.map((root) => (
          <li key={root.name} className="py-2">
            <div className="flex items-center justify-between gap-3">
              <span className={cn('text-[15px] font-semibold', root.archived && 'text-slate-400 line-through')}>{root.name}{root.essential ? <span className="ml-1.5 text-[12px] font-medium text-slate-400">· esencial</span> : null}</span>
              <span className="flex shrink-0 gap-3">
                {root.kind !== 'income' && <button type="button" disabled={busy} aria-pressed={Boolean(root.essential)} onClick={() => { void save({ name: root.name, essential: !root.essential }); }} className="text-[13px] font-semibold text-slate-500">{root.essential ? 'No esencial' : 'Esencial'}</button>}
                <button type="button" disabled={busy} onClick={() => { void save({ name: root.name, archived: !root.archived }); }} className="text-[13px] font-semibold text-slate-500">{root.archived ? 'Recuperar' : 'Archivar'}</button>
              </span>
            </div>
            {categories.filter((item) => item.parent && categoryKey(item.parent) === categoryKey(root.name)).map((child) => (
              <div key={child.name} className="flex items-center justify-between gap-3 py-1 pl-4">
                <span className={cn('text-[14px] text-slate-600 dark:text-slate-300', child.archived && 'text-slate-400 line-through')}>{child.name}</span>
                <button type="button" disabled={busy} onClick={() => { void save({ name: child.name, archived: !child.archived }); }} className="text-[12px] font-semibold text-slate-500">{child.archived ? 'Recuperar' : 'Archivar'}</button>
              </div>
            ))}
          </li>
        ))}
      </ul>
      <Section title="Nueva categoría">
        <VerbChips id={`${ids}-kind`} label="Tipo" value={kind} options={[{ id: 'expense', label: 'Gasto' }, { id: 'income', label: 'Ingreso' }]} onChange={setKind} />
        <FormGroup>
          <RowText id={`${ids}-name`} label="Nombre" value={name} onChange={setName} maxLength={80} />
          <RowText id={`${ids}-parent`} label="Dentro de" placeholder="Ninguna" list={`${ids}-roots`} value={parent} onChange={setParent} />
        </FormGroup>
        <datalist id={`${ids}-roots`}>{roots.filter((item) => !item.archived).map((item) => <option key={item.name} value={item.name} />)}</datalist>
        <button type="button" disabled={busy || !name.trim()} onClick={async () => { if (await save({ name: name.trim(), parent: parent.trim() || null, kind })) { setName(''); setParent(''); } }} className="h-11 w-full rounded-full bg-slate-950 text-[15px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Crear categoría</button>
      </Section>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
