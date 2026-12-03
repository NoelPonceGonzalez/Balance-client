/**
 * 5.D — Objetivos y planificación, sobre los planes de ahorro de siempre. Capacidad real, progreso (aportado frente a
 * previsto), fondo de emergencia, reservas y un simulador que no escribe nada. Las cifras vienen de `/api/planning`.
 */
import { useCallback, useEffect, useId, useState } from 'react';
import { Modal } from '@/components/Modal';
import { AmountField } from '@/components/finance/AmountField';
import { FormGroup, Notice, RowDate, VerbChips } from '@/components/finance/FormKit';
import { Line, Section, ShareBar, money, pct } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { createIntent } from '@/lib/idempotency';
import { localDay } from '@/lib/quick-entry';
import { saveErrorText } from '@/lib/save-feedback';
import { cn } from '@/lib/utils';

type State = 'no-data' | 'reached' | 'overdue' | 'on-track' | 'behind' | 'no-contribution' | 'paused';
interface Goal {
  id: string; name: string; label: string; goalType: string; status: string; priority: number | null; targetAmount: number; targetDate: string;
  accumulated: number | null; accumulatedSource: 'accounts' | 'manual' | 'none'; monthlySavings: number; contributedConfirmed: number;
  extraordinaryConfirmed: number; contributionsExpected: number; accountIds: string[]; shared: boolean;
  progress: { accumulated: number | null; remaining: number | null; pct: number | null; monthsLeft: number; requiredMonthly: number | null; onPace: boolean | null; projected: { date: string | null; months: number | null }; state: State };
}
interface Emergency { id: string; name: string; mode: 'manual' | 'months'; essentialMonthly: number | null; monthsUsed: number; target: number | null; current: number | null; coverageMonths: number | null; gap: number | null; enoughData: boolean; note: string; linkedAccounts: number }
interface Overview {
  basis: string;
  goals: Goal[];
  emergency: Emergency[];
  capacity: { historicAverage: number | null; historicMinimum: number | null; committedMonthly: number; requiredMonthly: number; fixedMonthly: number; availableCash: number | null; verdict: 'unknown' | 'comfortable' | 'tight' | 'insufficient'; note: string; history: { month: string; savings: number }[] };
  reserves: { rows: { accountId: string; name: string; balance: number | null; goals: { id: string; name: string; amount: number }[]; assigned: number; over: boolean }[]; reservedTotal: number; unassigned: number | null; shared: string[] };
  essentialCategories: string[];
}
interface Scenario { key: string; label: string; monthly: number; extra: number; targetDate: string; finishDate: string | null; finishMonths: number | null; requiredMonthly: number | null; monthsVsCurrent: number | null; simulation: boolean }

const STATE_TEXT: Record<State, string> = {
  'no-data': 'Sin saldo real: vincula una cuenta o escribe el saldo',
  reached: 'Alcanzado',
  overdue: 'Fecha pasada sin llegar',
  'on-track': 'Al ritmo previsto',
  behind: 'Por detrás del ritmo',
  'no-contribution': 'Sin aportación mensual',
  paused: 'En pausa',
};
const STATE_TONE: Record<State, string> = {
  'no-data': 'text-slate-500', reached: 'text-[#16c784]', overdue: 'text-[#ea3943]', 'on-track': 'text-[#16c784]', behind: 'text-amber-600 dark:text-amber-300', 'no-contribution': 'text-slate-500', paused: 'text-slate-500',
};
const VERDICT: Record<Overview['capacity']['verdict'], string> = {
  unknown: 'Sin datos suficientes', comfortable: 'Tu ahorro registrado cubre tus objetivos', tight: 'Justo: tu ahorro registrado apenas cubre tus objetivos', insufficient: 'Tus objetivos piden más de lo que ahorras',
};
const TYPES = [
  { id: 'savings', label: 'Ahorro' }, { id: 'emergency', label: 'Emergencia' }, { id: 'home', label: 'Vivienda' }, { id: 'vehicle', label: 'Vehículo' },
  { id: 'travel', label: 'Viaje' }, { id: 'purchase', label: 'Compra' }, { id: 'custom', label: 'Otro' },
];
const STATUSES = [{ id: 'active', label: 'Activo' }, { id: 'paused', label: 'En pausa' }, { id: 'achieved', label: 'Conseguido' }, { id: 'archived', label: 'Archivar' }];

export function PlanningSheet({ hidden = false, onClose }: { hidden?: boolean; onClose: () => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData(await api<Overview>('/api/planning')); setError(''); } catch (err) { setError(saveErrorText(err)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const cap = data?.capacity;
  return (
    <Modal title="Objetivos" onClose={onClose} wide>
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <p role="status" className="py-8 text-center text-[14px] text-slate-400">Calculando tus objetivos…</p>}
      {data && cap && (
        <div className="space-y-6">
          <Section title="Capacidad real" aside="ahorro registrado">
            <p className="px-1 text-[15px] font-semibold">{VERDICT[cap.verdict]}</p>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              <Line label="Ahorro medio al mes" detail={cap.history.length ? `${cap.history.length} meses completos · el peor, ${money(cap.historicMinimum, hidden)}` : 'Sin meses completos registrados'} value={money(cap.historicAverage, hidden)} />
              <Line label="Comprometido en objetivos" detail="Suma de las aportaciones mensuales" value={money(cap.committedMonthly, hidden)} />
              <Line label="Necesario para llegar a tiempo" value={money(cap.requiredMonthly, hidden)} />
              <Line label="Fijos previstos al mes" detail="Estimación de los fijos de tus planes" value={money(cap.fixedMonthly, hidden)} />
              <Line label="Efectivo disponible" detail="Sin contar inversiones ni bienes" value={money(cap.availableCash, hidden)} />
            </div>
            <p className="px-1 text-[12px] text-slate-400">{cap.note}</p>
          </Section>

          <Section title="Objetivos" aside={`${data.goals.length}`}>
            {data.goals.length === 0 && <p className="px-1 text-[14px] text-slate-400">Crea un plan de ahorro en Planes y aparecerá aquí con su progreso real.</p>}
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              {data.goals.map((goal) => (
                <li key={goal.id} className="py-2">
                  <button type="button" onClick={() => setOpen(open === goal.id ? null : goal.id)} className="w-full space-y-1.5 text-left">
                    {/* M06.5.B (4): el nombre, entero en su línea; los importes bajan junto al estado (antes lo cortaban). */}
                    <span className="block truncate text-[15px] font-semibold">{goal.name}<span className="ml-1.5 text-[12px] font-medium text-slate-400">· {goal.label}{goal.shared ? ' · compartido' : ''}</span></span>
                    <ShareBar share={goal.progress.pct} />
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className={cn('text-[12px] font-semibold', STATE_TONE[goal.progress.state])}>{STATE_TEXT[goal.progress.state]}{goal.progress.pct != null ? ` · ${pct(goal.progress.pct)}` : ''}</span>
                      <span className="text-[13px] tabular-nums text-slate-500 dark:text-slate-400">{money(goal.progress.accumulated, hidden)} de {money(goal.targetAmount, hidden)}</span>
                    </span>
                  </button>
                  {open === goal.id && <GoalDetail goal={goal} hidden={hidden} onChanged={load} />}
                </li>
              ))}
            </ul>
            <p className="px-1 text-[12px] text-slate-400">{data.basis}</p>
          </Section>

          {data.emergency.map((fund) => (
            <Section key={fund.id} title={fund.name.trim().toLowerCase() === 'fondo de emergencia' ? 'Fondo de emergencia' : `Fondo de emergencia · ${fund.name}`}>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                <Line label="Fondo actual" detail={fund.linkedAccounts ? 'Saldo de las cuentas vinculadas' : 'Saldo escrito en el plan'} value={money(fund.current, hidden)} />
                <Line label="Objetivo" detail={fund.mode === 'months' ? 'Meses de gasto esencial' : 'Importe escrito'} value={money(fund.target, hidden)} />
                <Line label="Gasto esencial al mes" detail={fund.essentialMonthly != null ? `Media de ${fund.monthsUsed} meses` : 'Sin datos suficientes'} value={money(fund.essentialMonthly, hidden)} />
                <Line label="Meses cubiertos" value={fund.coverageMonths == null ? '—' : String(fund.coverageMonths).replace('.', ',')} />
                <Line label="Falta" value={money(fund.gap, hidden)} />
              </div>
              <p className="px-1 text-[12px] text-slate-400">{fund.note} Esenciales: {data.essentialCategories.join(', ') || 'ninguna'} (se cambian en Este mes → Categorías).</p>
            </Section>
          ))}

          {data.reserves.rows.length > 0 && (
            <Section title="Reservas" aside="informativo">
              <ul className="space-y-3">
                {data.reserves.rows.map((row) => (
                  <li key={row.accountId} className="space-y-1 px-1">
                    <div className="flex items-baseline justify-between gap-3 text-[14px]">
                      <span className="truncate font-semibold">{row.name}</span>
                      <span className={cn('shrink-0 tabular-nums', row.over ? 'font-semibold text-[#ea3943]' : 'text-slate-500 dark:text-slate-400')}>{money(row.assigned, hidden)} de {money(row.balance, hidden)}</span>
                    </div>
                    <p className="text-[12px] text-slate-500 dark:text-slate-400">{row.goals.map((goal) => `${goal.name} ${money(goal.amount, hidden)}`).join(' · ')}{row.over ? ' · los objetivos piden más de lo que hay en la cuenta' : ''}</p>
                  </li>
                ))}
              </ul>
              <p className="px-1 text-[12px] text-slate-400">Reservar dinero para un objetivo no lo mueve ni cambia tu patrimonio: solo dice para qué es.</p>
            </Section>
          )}
        </div>
      )}
    </Modal>
  );
}

function GoalDetail({ goal, hidden, onChanged }: { goal: Goal; hidden: boolean; onChanged: () => Promise<void> }) {
  const ids = useId();
  const today = localDay();
  const [delta, setDelta] = useState('100');
  const [extra, setExtra] = useState('');
  const [newDate, setNewDate] = useState('');
  const [rate, setRate] = useState('');
  const [rows, setRows] = useState<Scenario[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [intent] = useState(() => createIntent('planning'));

  const runSimulation = async () => {
    if (goal.progress.remaining == null) { setError('Sin saldo real no se puede simular lo que falta.'); return; }
    setBusy(true);
    setError('');
    try {
      const body = { remaining: goal.progress.remaining, today, monthly: goal.monthlySavings, targetDate: goal.targetDate, deltaMonthly: Number(delta) || 100, extra: Number(extra) || 0, newDate: newDate || null, annualReturn: rate.trim() === '' ? null : Number(rate) / 100 };
      setRows((await api<{ scenarios: Scenario[] }>('/api/planning/simulate', { method: 'POST', body: JSON.stringify(body) })).scenarios);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const update = async (fields: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/planning/goals/${goal.id}`, { method: 'PATCH', body: JSON.stringify(fields), idempotencyKey: intent.keyFor([goal.id, fields]) });
      intent.settle();
      await onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 space-y-4 rounded-2xl bg-slate-50/80 px-3 py-3 dark:bg-white/[0.04]">
      <div className="divide-y divide-slate-100 text-[14px] dark:divide-white/[0.08]">
        <Line label="Acumulado" detail={goal.accumulatedSource === 'accounts' ? 'Saldo real de las cuentas vinculadas' : goal.accumulatedSource === 'manual' ? 'Saldo real escrito' : 'Sin dato real'} value={money(goal.progress.accumulated, hidden)} />
        <Line label="Aportado (confirmado)" detail={goal.extraordinaryConfirmed > 0 ? `Incluye ${money(goal.extraordinaryConfirmed, hidden)} extraordinarios` : 'Ahorros marcados como hechos'} value={money(goal.contributedConfirmed + goal.extraordinaryConfirmed, hidden)} />
        <Line label="Previsto hasta la fecha" detail="Aún no aportado" value={money(goal.contributionsExpected, hidden)} />
        <Line label="Falta" value={money(goal.progress.remaining, hidden)} />
        <Line label="Necesario al mes" detail={`Para el ${formatDay(goal.targetDate)} (${goal.progress.monthsLeft} meses)`} value={goal.progress.requiredMonthly == null ? 'Fecha imposible' : money(goal.progress.requiredMonthly, hidden)} />
        <Line label="Ritmo actual" detail={goal.progress.projected.date ? `Llegarías el ${formatDay(goal.progress.projected.date)}` : 'Con esta aportación no llegaría'} value={money(goal.monthlySavings, hidden)} />
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-semibold text-slate-500 dark:text-slate-400">Simular (no cambia nada)</p>
        <FormGroup>
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <label htmlFor={`${ids}-delta`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">± al mes</label>
            <AmountField id={`${ids}-delta`} size="row" label="Variación mensual" value={delta} unit="€" decimals={2} onChange={setDelta} className="flex-1" />
          </div>
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <label htmlFor={`${ids}-extra`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">Extra hoy</label>
            <AmountField id={`${ids}-extra`} size="row" label="Aportación extraordinaria" value={extra} unit="€" decimals={2} onChange={setExtra} className="flex-1" />
          </div>
          <RowDate id={`${ids}-date`} label="Otra fecha" value={newDate} onChange={setNewDate} />
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <label htmlFor={`${ids}-rate`} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">Rentabilidad hipotética</label>
            <AmountField id={`${ids}-rate`} size="row" label="Rentabilidad anual hipotética" placeholder="Ninguna" value={rate} unit="% anual" decimals={2} onChange={setRate} className="flex-1" />
          </div>
        </FormGroup>
        <button type="button" disabled={busy} onClick={() => { void runSimulation(); }} className="h-10 w-full rounded-full bg-slate-950 text-[14px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Ver escenarios</button>
        {rows && (
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
            {rows.map((row) => (
              <li key={row.key} className="py-2 text-[13px]">
                <p className="font-semibold">{row.label}{row.simulation ? ' · simulación' : ''}</p>
                <p className="text-slate-500 dark:text-slate-400">
                  {row.finishDate ? `Llegas el ${formatDay(row.finishDate)}` : 'No llegas'}
                  {row.monthsVsCurrent != null && row.monthsVsCurrent !== 0 ? ` (${row.monthsVsCurrent > 0 ? '+' : ''}${row.monthsVsCurrent} meses)` : ''}
                  {` · para el ${formatDay(row.targetDate)} hacen falta ${row.requiredMonthly == null ? '— (fecha imposible)' : `${money(row.requiredMonthly, hidden)} al mes`}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-semibold text-slate-500 dark:text-slate-400">Tipo y estado</p>
        <VerbChips id={`${ids}-type`} label="Tipo" value={goal.goalType} disabled={busy} options={TYPES} onChange={(next) => { void update({ goalType: next }); }} />
        <VerbChips id={`${ids}-status`} label="Estado" value={goal.status} disabled={busy} options={STATUSES} onChange={(next) => { void update({ goalStatus: next }); }} />
        {goal.goalType === 'emergency' && (
          <VerbChips id={`${ids}-months`} label="Meses de gasto esencial" value={'m'} disabled={busy} options={[{ id: 'm', label: 'Meses:' }, { id: '3', label: '3' }, { id: '6', label: '6' }, { id: '9', label: '9' }, { id: '12', label: '12' }]} onChange={(next) => { if (next !== 'm') void update({ emergencyMonths: Number(next) }); }} />
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
