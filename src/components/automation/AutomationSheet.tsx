/**
 * MACROFASE 05 (A–E) — «Automatización», abierta desde Finanzas. Sugerencias (pagos que parecen fijos, subidas de
 * precio, cargos repetidos, cambios raros), suscripciones, patrones con su evidencia, reglas de categoría y ajustes.
 * Nada de aquí cambia saldos, movimientos ni previsiones por su cuenta: convertir en fijo usa «Añadir fijo» de siempre
 * (con tu confirmación) y descartar una sugerencia solo afecta a esa sugerencia.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/Modal';
import { Notice, RowSwitch } from '@/components/finance/FormKit';
import { Line, Section, money, pct } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { maskNumbers } from '@/lib/ai-stream';
import { newIdempotencyKey } from '@/lib/idempotency';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import { moneyFromText } from '@/lib/amount-input';

type Tab = 'suggestions' | 'subscriptions' | 'patterns' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'suggestions', label: 'Revisar' },
  { id: 'subscriptions', label: 'Pagos' },
  { id: 'patterns', label: 'Patrones' },
  { id: 'settings', label: 'Ajustes' },
];
const CADENCE: Record<string, string> = { weekly: 'Semanal', monthly: 'Mensual', quarterly: 'Trimestral', semiannual: 'Semestral', annual: 'Anual', variable: 'Irregular' };
const STATUS: Record<string, string> = { fixed: 'Ya es un fijo', confirmed: 'Confirmado', possible: 'Posible', unconfirmed: 'Sin confirmar', dismissed: 'Descartado' };
const LEVEL: Record<string, string> = { alta: 'Evidencia alta', media: 'Evidencia media', baja: 'Evidencia baja', insuficiente: 'Pocos datos' };
const KIND_TEXT: Record<string, string> = { recurring: 'Pagos recurrentes', anomalies: 'Cambios raros', savings: 'Ahorro posible' };
/** Semanas del fijo para cada frecuencia que no es mensual (el motor de fijos admite de 1 a 52). */
const WEEKS: Record<string, number> = { weekly: 1, quarterly: 13, semiannual: 26, annual: 52 };

interface Suggestion {
  id: string; kind: 'recurring' | 'recurring-change' | 'anomaly' | 'saving'; stage: string; priority: number; title: string; body: string;
  evidence: Record<string, unknown> | null; payload: Record<string, unknown> | null; feedback: string | null;
}
interface Overview { prefs: Prefs; state: { lastRunAt: string | null; nextRunAt: string | null; lastResult: string | null } | null; counts: Record<string, number> }
interface Prefs { enabled: boolean; kinds: string[]; frequency: 'daily' | 'weekly'; excludeCategories: string[]; excludeMerchants: string[] }
interface Series { key: string; name: string; direction: 'in' | 'out'; cadence: string; amount: number; monthly: number; annual: number; status: string; nextEstimated: string | null; lastDate: string; count: number; category: string; evidence: { level: string; limitations: string[] } }
interface Change { key: string; kind: string; title: string; detail: string; impactMonthly: number | null }
interface Recurring { series: Series[]; changes: Change[]; savings: { subscriptionsMonthly: number; subscriptionsAnnual: number; recurringMonthly?: number; recurringAnnual?: number; concentration: { category: string; monthly: number; share: number } | null; overlaps: { group: string; services: string[]; monthly: number }[]; notes: string[] } }
interface Evidence { observations: number; level: string; limitations: string[]; dataUsed: string; coverage: { completeMonths: number; unknownMoves: number } }
interface Pattern<T> { key: string; title: string; value: T; evidence: Evidence }
interface Patterns {
  spending: { habitual: Pattern<{ category: string; monthly: number; months: number }[]>; merchants: Pattern<{ name: string; count: number; total: number; average: number }[]>; weekdays: Pattern<{ day: string; share: number }[]>; trend: Pattern<{ last3: number; previous3: number; change: number | null } | null>; extraordinary: Pattern<{ date: string; category: string; amount: number; description: string }[]> };
  income: { regularity: Pattern<{ monthsWithIncome: number; months: number } | null>; variation: Pattern<{ average: number; cv: number | null; months: number } | null>; trend: Pattern<{ last3: number; previous3: number; change: number | null } | null> };
  savings: { monthly: Pattern<{ month: string; savings: number; rate: number | null }[]>; regularity: Pattern<{ positive: number; negative: string[]; months: number } | null> };
}
interface Anomaly { key: string; title: string; what: string; comparedTo: string; evidence: string[]; limitations: string[]; level: string }
interface Rule { id: string; label: string; direction: string; category: string; active: boolean; origin: string; hits: number }
interface PlanRow { _id: string; name: string; kind: string; userId?: string }

function message(problem: unknown, fallback: string) {
  return problem instanceof ApiError ? problem.message : fallback;
}

function EvidenceNote({ evidence }: { evidence: Evidence }) {
  return (
    <details className="px-1 text-[12px] font-medium leading-snug text-slate-500 dark:text-slate-400">
      <summary className="cursor-pointer select-none">{LEVEL[evidence.level] || evidence.level} · {evidence.coverage.completeMonths} meses</summary>
      <p className="mt-1">{evidence.dataUsed}</p>
      {evidence.limitations.map((item) => <p key={item}>{item}</p>)}
    </details>
  );
}

/** Convertir en fijo con la ruta de siempre («Añadir fijo»): el usuario revisa y confirma; luego se apunta la decisión. */
function ToFixed({ suggestion, onDone, onCancel }: { suggestion: Suggestion; onDone: () => void; onCancel: () => void }) {
  const payload = (suggestion.payload || {}) as { name?: string; amount?: number; cadence?: string; dayOfMonth?: number; lastDate?: string; nextEstimated?: string | null };
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [planId, setPlanId] = useState('');
  const [name, setName] = useState(String(payload.name || '').slice(0, 80));
  const [amount, setAmount] = useState(String(payload.amount ?? ''));
  const monthly = !payload.cadence || payload.cadence === 'monthly' || payload.cadence === 'variable';
  const [day, setDay] = useState(String(payload.dayOfMonth || 1));
  const [weeks, setWeeks] = useState(String(WEEKS[payload.cadence || ''] || 4));
  const [start, setStart] = useState(payload.nextEstimated || payload.lastDate || new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useMemo(() => newIdempotencyKey(), []);

  useEffect(() => {
    api<{ plans: { plan: PlanRow }[] }>('/api/plans')
      .then((out) => {
        const own = out.plans.map((row) => row.plan).filter((plan) => plan.kind !== 'gastos');
        setPlans(own);
        if (own[0]) setPlanId(own[0]._id);
      })
      .catch(() => setPlans([]));
  }, []);

  const submit = async () => {
    setError(null);
    const value = moneyFromText(amount);
    if (!name.trim()) { setError('Escribe qué es.'); return; }
    if (!(value > 0)) { setError('El importe tiene que ser mayor que cero.'); return; }
    if (!planId) { setError('Elige dónde guardarlo.'); return; }
    setBusy(true);
    try {
      const body = monthly
        ? { name: name.trim(), amount: value, direction: 'out', rhythm: 'month', dayOfMonth: Number(day) || 1 }
        : { name: name.trim(), amount: value, direction: 'out', rhythm: 'weeks', everyWeeks: Number(weeks) || 4, startDate: start };
      await api(`/api/plans/${planId}/fixed`, { method: 'POST', body: JSON.stringify(body), idempotencyKey: key });
      await api(`/api/ai/auto/suggestions/${suggestion.id}/confirm`, { method: 'POST', body: JSON.stringify({ action: 'to-fixed' }) });
      onDone();
    } catch (problem) {
      setError(message(problem, 'No se ha podido guardar el fijo.'));
    } finally {
      setBusy(false);
    }
  };

  const field = 'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] font-medium dark:border-white/10 dark:bg-white/[0.06]';
  return (
    <div className="space-y-2 rounded-2xl bg-white p-3 dark:bg-white/[0.04]">
      <p className="text-[13px] font-semibold">Nuevo fijo (revisa antes de guardar)</p>
      {plans && !plans.length && <Notice tone="warn">No tienes ningún plan donde guardar fijos. Crea uno en Planes.</Notice>}
      {plans && plans.length > 0 && (
        <label className="block text-[12px] font-semibold text-slate-500">Dónde guardarlo
          <select className={cn(field, 'mt-1')} value={planId} onChange={(event) => setPlanId(event.target.value)}>
            {plans.map((plan) => <option key={plan._id} value={plan._id}>{plan.name}</option>)}
          </select>
        </label>
      )}
      <label className="block text-[12px] font-semibold text-slate-500">Nombre<input className={cn(field, 'mt-1')} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></label>
      <label className="block text-[12px] font-semibold text-slate-500">Importe (€)<input inputMode="decimal" className={cn(field, 'mt-1')} value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      {monthly ? (
        <label className="flex items-center gap-2 text-[12px] font-semibold text-slate-500">Día del mes<input inputMode="numeric" className={cn(field, 'w-20')} value={day} onChange={(event) => setDay(event.target.value)} /></label>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[12px] font-semibold text-slate-500">Cada (semanas)<input inputMode="numeric" className={field} value={weeks} onChange={(event) => setWeeks(event.target.value)} /></label>
          <label className="text-[12px] font-semibold text-slate-500">Desde<input type="date" className={field} value={start} onChange={(event) => setStart(event.target.value)} /></label>
        </div>
      )}
      <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Se guarda como cualquier fijo (lo podrás editar o quitar). No cambia movimientos ya registrados.</p>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="h-9 flex-1 rounded-full bg-slate-100 text-[14px] font-semibold dark:bg-white/[0.08]">Cancelar</button>
        <button type="button" disabled={busy || !plans?.length} onClick={() => { void submit(); }} className="h-9 flex-1 rounded-full bg-slate-950 text-[14px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">{busy ? 'Guardando…' : 'Guardar fijo'}</button>
      </div>
    </div>
  );
}

function SuggestionCard({ row, hidden, onChanged }: { row: Suggestion; hidden: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [simulation, setSimulation] = useState<{ monthly: number; annual: number; note: string } | null>(null);
  const [feedback, setFeedback] = useState(row.feedback);
  const show = (text: string) => (hidden ? maskNumbers(text) : text);
  const act = async (path: string, body: unknown = {}, refresh = true) => {
    setBusy(true);
    setError(null);
    try {
      const out = await api<Record<string, unknown>>(`/api/ai/auto/suggestions/${row.id}/${path}`, { method: 'POST', body: JSON.stringify(body) });
      if (refresh) onChanged();
      return out;
    } catch (problem) {
      setError(message(problem, 'No se ha podido hacer.'));
      return null;
    } finally {
      setBusy(false);
    }
  };
  const items = ((row.evidence?.items as string[] | undefined) || []).slice(0, 6);
  const limitations = (row.evidence?.limitations as string[] | undefined) || [];
  const chip = 'h-8 rounded-full px-3 text-[13px] font-semibold disabled:opacity-50';
  return (
    <li className="space-y-2 rounded-[22px] bg-slate-50 px-4 py-3 dark:bg-white/[0.05]">
      <p className="text-[15px] font-semibold leading-snug">{row.title}</p>
      <p className="text-[14px] font-medium leading-snug text-slate-600 dark:text-slate-300">{show(row.body)}</p>
      {(items.length > 0 || limitations.length > 0) && (
        <details className="text-[12px] font-medium leading-snug text-slate-500 dark:text-slate-400">
          <summary className="cursor-pointer select-none">Por qué lo vemos</summary>
          <ul className="mt-1 space-y-0.5">{items.map((item) => <li key={item}>{show(item)}</li>)}</ul>
          {limitations.map((item) => <p key={item} className="mt-1">{item}</p>)}
        </details>
      )}
      {simulation && <Notice>Si dejaras de tenerlo: {money(simulation.monthly, hidden)} al mes, {money(simulation.annual, hidden)} al año. {simulation.note}</Notice>}
      {fixing && <ToFixed suggestion={row} onCancel={() => setFixing(false)} onDone={() => { setFixing(false); onChanged(); }} />}
      {error && <Notice tone="error">{error}</Notice>}
      {!fixing && (
        <div className="flex flex-wrap gap-2">
          {row.kind === 'recurring' && <button type="button" disabled={busy} onClick={() => setFixing(true)} className={cn(chip, 'bg-slate-950 text-white dark:bg-white dark:text-slate-950')}>Convertir en fijo</button>}
          {row.kind === 'recurring' && row.payload?.subscriptionLike === true && <button type="button" disabled={busy} onClick={() => { void act('confirm', { action: 'subscription' }); }} className={cn(chip, 'bg-white dark:bg-white/[0.08]')}>Es una suscripción</button>}
          {row.kind === 'saving' && !simulation && <button type="button" disabled={busy} onClick={() => { void act('simulate', {}, false).then((out) => { if (out) setSimulation(out as unknown as { monthly: number; annual: number; note: string }); }); }} className={cn(chip, 'bg-white dark:bg-white/[0.08]')}>Simular</button>}
          {(row.kind === 'anomaly' || row.kind === 'recurring-change' || row.kind === 'saving') && <button type="button" disabled={busy} onClick={() => { void act('confirm', { action: 'acknowledge' }); }} className={cn(chip, 'bg-white dark:bg-white/[0.08]')}>Entendido</button>}
          <button type="button" disabled={busy} onClick={() => { void act('dismiss'); }} className={cn(chip, 'text-slate-600 dark:text-slate-300')}>No me interesa</button>
          <span className="ml-auto flex items-center gap-1 text-[12px] font-medium text-slate-500">
            ¿Útil?
            {(['useful', 'not_useful'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={feedback === value} disabled={busy} onClick={() => { void act('feedback', { useful: value === 'useful' }, false).then((out) => { if (out) setFeedback(value); }); }} className={cn('h-7 rounded-full px-2 text-[12px] font-semibold', feedback === value ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950' : 'bg-white dark:bg-white/[0.08]')}>
                {value === 'useful' ? 'Sí' : 'No'}
              </button>
            ))}
          </span>
        </div>
      )}
    </li>
  );
}

export function AutomationSheet({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('suggestions');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [recurring, setRecurring] = useState<Recurring | null>(null);
  const [patterns, setPatterns] = useState<Patterns | null>(null);
  const [anomalies, setAnomalies] = useState<{ anomalies: Anomaly[]; note: string } | null>(null);
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ruleText, setRuleText] = useState('');
  const [ruleCategory, setRuleCategory] = useState('');
  const [excludeCats, setExcludeCats] = useState('');
  const [excludeShops, setExcludeShops] = useState('');
  const show = (text: string) => (hidden ? maskNumbers(text) : text);

  const loadOverview = useCallback(async () => {
    try {
      const [next, list] = await Promise.all([api<Overview>('/api/ai/auto/overview'), api<{ suggestions: Suggestion[] }>('/api/ai/auto/suggestions')]);
      setOverview(next);
      setSuggestions(list.suggestions);
      setExcludeCats(next.prefs.excludeCategories.join(', '));
      setExcludeShops(next.prefs.excludeMerchants.join(', '));
    } catch (problem) {
      setError(message(problem, 'No se ha podido cargar.'));
    }
  }, []);

  useEffect(() => { void loadOverview(); }, [loadOverview]);
  useEffect(() => {
    if (tab === 'subscriptions' && !recurring) api<Recurring>('/api/ai/auto/recurring').then(setRecurring).catch((problem) => setError(message(problem, 'No se ha podido cargar.')));
    if (tab === 'patterns' && !patterns) {
      api<Patterns>('/api/ai/auto/patterns').then(setPatterns).catch((problem) => setError(message(problem, 'No se ha podido cargar.')));
      api<{ anomalies: Anomaly[]; note: string }>('/api/ai/auto/anomalies').then(setAnomalies).catch(() => setAnomalies({ anomalies: [], note: '' }));
    }
    if (tab === 'settings' && !rules) api<{ rules: Rule[] }>('/api/ai/auto/rules').then((out) => setRules(out.rules)).catch(() => setRules([]));
  }, [tab, recurring, patterns, rules]);

  const savePrefs = async (patch: Partial<Prefs>) => {
    setBusy(true);
    setError(null);
    try {
      const settings = await api<{ automation: Prefs }>('/api/ai/settings', { method: 'PATCH', body: JSON.stringify({ automation: patch }) });
      setOverview((prev) => (prev ? { ...prev, prefs: settings.automation } : prev));
    } catch (problem) {
      setError(message(problem, 'No se ha podido guardar.'));
    } finally {
      setBusy(false);
    }
  };

  const runNow = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/api/ai/auto/run', { method: 'POST', body: '{}' });
      await loadOverview();
    } catch (problem) {
      setError(message(problem, 'No se ha podido evaluar.'));
    } finally {
      setBusy(false);
    }
  };

  const addRule = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await api<{ rule: Rule }>('/api/ai/auto/rules', { method: 'POST', body: JSON.stringify({ description: ruleText, category: ruleCategory, direction: 'out' }) });
      setRules((prev) => [out.rule, ...(prev || []).filter((row) => row.id !== out.rule.id)]);
      setRuleText('');
      setRuleCategory('');
    } catch (problem) {
      setError(message(problem, 'No se ha podido crear la regla.'));
    } finally {
      setBusy(false);
    }
  };

  const ruleAction = async (rule: Rule, action: 'toggle' | 'delete') => {
    setBusy(true);
    try {
      if (action === 'delete') {
        await api(`/api/ai/auto/rules/${rule.id}`, { method: 'DELETE' });
        setRules((prev) => (prev || []).filter((row) => row.id !== rule.id));
      } else {
        const out = await api<{ rule: Rule }>(`/api/ai/auto/rules/${rule.id}`, { method: 'PATCH', body: JSON.stringify({ active: !rule.active }) });
        setRules((prev) => (prev || []).map((row) => (row.id === rule.id ? out.rule : row)));
      }
    } catch (problem) {
      setError(message(problem, 'No se ha podido cambiar la regla.'));
    } finally {
      setBusy(false);
    }
  };

  const prefs = overview?.prefs;
  const list = (text: string) => text.split(',').map((item) => item.trim()).filter(Boolean).slice(0, 50);

  return (
    <Modal title="Automatización" onClose={onClose}>
      <div className="space-y-4">
        <div role="tablist" aria-label="Apartado de Automatización" className="grid grid-cols-4 gap-0.5 rounded-full bg-slate-100/80 p-0.5 dark:bg-white/[0.08]">
          {TABS.map((option) => (
            <button key={option.id} type="button" role="tab" aria-selected={tab === option.id} onClick={() => setTab(option.id)} className={cn('h-8 min-w-0 truncate rounded-full px-0.5 text-[12px] font-semibold min-[360px]:text-[13px]', tab === option.id ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_2px_8px_rgba(15,23,42,0.06)] dark:bg-white/[0.14] dark:text-white dark:shadow-none' : 'text-[#55657c] dark:text-slate-400')}>
              {option.label}
            </button>
          ))}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {!overview && !error && <p className="px-1 py-6 text-center text-[14px] text-slate-500">Cargando…</p>}

        {overview && tab === 'suggestions' && (
          <div className="space-y-4">
            {!prefs?.enabled && (
              <Notice action={<button type="button" disabled={busy} className="font-semibold underline" onClick={() => { void savePrefs({ enabled: true }).then(runNow); }}>Activar</button>}>
                La automatización está apagada. Al activarla, Balance revisa tus movimientos {prefs?.frequency === 'daily' ? 'cada día' : 'cada semana'} y te propone cosas; nunca cambia nada sin que lo confirmes.
              </Notice>
            )}
            {prefs?.enabled && (
              <div className="flex items-center justify-between gap-3 px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">
                <span>{overview.state?.lastRunAt ? `Revisado ${formatDay(overview.state.lastRunAt)}` : 'Aún sin revisar'}</span>
                <button type="button" disabled={busy} onClick={() => { void runNow(); }} className="font-semibold text-slate-700 underline-offset-2 hover:underline disabled:opacity-50 dark:text-slate-200">{busy ? 'Revisando…' : 'Revisar ahora'}</button>
              </div>
            )}
            {suggestions && !suggestions.length && <p className="px-1 py-4 text-center text-[14px] font-medium text-slate-500 dark:text-slate-400">No hay sugerencias ahora mismo.</p>}
            {suggestions && suggestions.length > 0 && (
              <ul className="space-y-3">{suggestions.map((row) => <SuggestionCard key={row.id} row={row} hidden={hidden} onChanged={() => { void loadOverview(); setRecurring(null); }} />)}</ul>
            )}
            <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">Descartar una sugerencia no cambia nada más. Un cambio raro no es un error ni un fraude: es algo distinto de tu historial.</p>
          </div>
        )}

        {overview && tab === 'subscriptions' && (
          <div className="space-y-5">
            {!recurring && <p className="px-1 py-6 text-center text-[14px] text-slate-500">Cargando…</p>}
            {recurring && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[22px] bg-slate-50 px-4 py-3 dark:bg-white/[0.05]"><p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Suscripciones al mes</p><p className="text-[20px] font-bold tabular-nums">{money(recurring.savings.subscriptionsMonthly, hidden)}</p></div>
                  <div className="rounded-[22px] bg-slate-50 px-4 py-3 dark:bg-white/[0.05]"><p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Al año</p><p className="text-[20px] font-bold tabular-nums">{money(recurring.savings.subscriptionsAnnual, hidden)}</p></div>
                </div>
                <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">Estimación: tus fijos marcados como suscripción y los pagos repetidos de servicios (vídeo, música, nube, gimnasio) o de la categoría Suscripciones.</p>
                {recurring.savings.recurringMonthly != null && (
                  <div className="rounded-[22px] bg-slate-50 px-4 dark:bg-white/[0.05]">
                    <Line label="Todo lo repetido" detail="Con alquiler y compras habituales" value={`${money(recurring.savings.recurringMonthly, hidden)}/mes`} />
                  </div>
                )}
                {recurring.changes.length > 0 && (
                  <Section title="Cambios">
                    <ul className="space-y-2">{recurring.changes.map((row) => <li key={row.key} className="rounded-2xl bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-900 dark:bg-amber-400/10 dark:text-amber-100"><strong className="block">{row.title}</strong>{show(row.detail)}</li>)}</ul>
                  </Section>
                )}
                <Section title="Pagos repetidos" aside={`${recurring.series.filter((row) => row.direction === 'out' && row.status !== 'dismissed').length}`}>
                  <div className="divide-y divide-slate-100 rounded-[22px] bg-slate-50 px-4 dark:divide-white/[0.08] dark:bg-white/[0.05]">
                    {recurring.series.filter((row) => row.direction === 'out' && row.status !== 'dismissed').map((row) => (
                      <Line key={row.key} label={row.name} detail={`${CADENCE[row.cadence] || row.cadence} · ${STATUS[row.status] || row.status}${row.nextEstimated ? ` · próximo hacia ${formatDay(row.nextEstimated)}` : ''}`} value={`${money(row.monthly, hidden)}/mes`} />
                    ))}
                    {!recurring.series.some((row) => row.direction === 'out' && row.status !== 'dismissed') && <p className="py-3 text-[14px] text-slate-500">No se han detectado pagos repetidos.</p>}
                  </div>
                </Section>
                {recurring.savings.overlaps.length > 0 && (
                  <Section title="Servicios parecidos">
                    <ul className="space-y-1 px-1 text-[13px] font-medium text-slate-600 dark:text-slate-300">{recurring.savings.overlaps.map((row) => <li key={row.group}>{row.group}: {row.services.join(', ')} ({money(row.monthly, hidden)}/mes)</li>)}</ul>
                  </Section>
                )}
                {recurring.savings.notes.map((note) => <p key={note} className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">{note}</p>)}
              </>
            )}
          </div>
        )}

        {overview && tab === 'patterns' && (
          <div className="space-y-5">
            {!patterns && <p className="px-1 py-6 text-center text-[14px] text-slate-500">Cargando…</p>}
            {patterns && (
              <>
                <Section title="Gasto habitual al mes">
                  <div className="divide-y divide-slate-100 rounded-[22px] bg-slate-50 px-4 dark:divide-white/[0.08] dark:bg-white/[0.05]">
                    {patterns.spending.habitual.value.slice(0, 8).map((row) => <Line key={row.category} label={row.category} detail={`${row.months} meses con gasto`} value={money(row.monthly, hidden)} />)}
                    {!patterns.spending.habitual.value.length && <p className="py-3 text-[14px] text-slate-500">Aún no hay meses suficientes.</p>}
                  </div>
                  <EvidenceNote evidence={patterns.spending.habitual.evidence} />
                </Section>
                {patterns.spending.trend.value && (
                  <Section title="Tendencia del gasto">
                    <div className="rounded-[22px] bg-slate-50 px-4 dark:bg-white/[0.05]">
                      <Line label="Últimos 3 meses (media)" value={money(patterns.spending.trend.value.last3, hidden)} />
                      <Line label="Tres anteriores (media)" value={money(patterns.spending.trend.value.previous3, hidden)} detail={patterns.spending.trend.value.change != null ? `Cambio ${pct(patterns.spending.trend.value.change, true)}` : undefined} />
                    </div>
                    <EvidenceNote evidence={patterns.spending.trend.evidence} />
                  </Section>
                )}
                {patterns.spending.merchants.value.length > 0 && (
                  <Section title="Comercios más frecuentes">
                    <div className="divide-y divide-slate-100 rounded-[22px] bg-slate-50 px-4 dark:divide-white/[0.08] dark:bg-white/[0.05]">
                      {patterns.spending.merchants.value.slice(0, 6).map((row) => <Line key={row.name} label={row.name} detail={`${row.count} compras · media ${money(row.average, hidden)}`} value={money(row.total, hidden)} />)}
                    </div>
                  </Section>
                )}
                {patterns.savings.regularity.value && (
                  <Section title="Ahorro">
                    <div className="rounded-[22px] bg-slate-50 px-4 dark:bg-white/[0.05]">
                      <Line label="Meses con ahorro positivo" value={`${patterns.savings.regularity.value.positive} de ${patterns.savings.regularity.value.months}`} />
                    </div>
                    <EvidenceNote evidence={patterns.savings.regularity.evidence} />
                  </Section>
                )}
                {patterns.income.regularity.value && (
                  <Section title="Ingresos">
                    <div className="rounded-[22px] bg-slate-50 px-4 dark:bg-white/[0.05]">
                      <Line label="Meses con ingresos" value={`${patterns.income.regularity.value.monthsWithIncome} de ${patterns.income.regularity.value.months}`} />
                      {patterns.income.variation.value && <Line label="Media mensual" value={money(patterns.income.variation.value.average, hidden)} />}
                    </div>
                    <EvidenceNote evidence={patterns.income.regularity.evidence} />
                  </Section>
                )}
                <Section title="Cambios raros">
                  {!anomalies && <p className="px-1 text-[14px] text-slate-500">Cargando…</p>}
                  {anomalies && !anomalies.anomalies.length && <p className="px-1 text-[14px] font-medium text-slate-500 dark:text-slate-400">Nada fuera de lo habitual.</p>}
                  {anomalies && anomalies.anomalies.length > 0 && (
                    <ul className="space-y-2">{anomalies.anomalies.map((row) => (
                      <li key={row.key} className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-white/[0.05]">
                        <p className="text-[14px] font-semibold">{row.title}</p>
                        <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300">{show(row.what)}</p>
                        <p className="mt-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">{show(row.comparedTo)}</p>
                      </li>
                    ))}</ul>
                  )}
                  {anomalies?.note && <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">{anomalies.note}</p>}
                </Section>
              </>
            )}
          </div>
        )}

        {overview && tab === 'settings' && prefs && (
          <div className="space-y-5">
            <div className="overflow-hidden rounded-[22px] bg-slate-50 dark:bg-white/[0.05]">
              <RowSwitch id="auto-on" label="Automatización" checked={prefs.enabled} disabled={busy} onChange={(next) => { void savePrefs({ enabled: next }); }} note="Revisa tus movimientos y propone; nunca cambia saldos, movimientos, presupuestos ni objetivos por su cuenta." />
              <RowSwitch id="auto-daily" label="Revisar cada día" checked={prefs.frequency === 'daily'} disabled={busy || !prefs.enabled} onChange={(next) => { void savePrefs({ frequency: next ? 'daily' : 'weekly' }); }} note="Si no, una vez a la semana. Solo cuando hay cambios en tus datos." />
            </div>
            <Section title="Qué buscar">
              <div className="flex flex-wrap gap-2">
                {Object.entries(KIND_TEXT).map(([id, label]) => {
                  const on = prefs.kinds.includes(id);
                  return <button key={id} type="button" aria-pressed={on} disabled={busy} onClick={() => { void savePrefs({ kinds: on ? prefs.kinds.filter((item) => item !== id) : [...prefs.kinds, id] }); }} className={cn('h-8 rounded-full px-3 text-[13px] font-semibold', on ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300')}>{label}</button>;
                })}
              </div>
            </Section>
            <Section title="Excluir">
              <div className="space-y-2">
                <label className="block text-[12px] font-semibold text-slate-500">Categorías (separadas por comas)<input className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] font-medium dark:border-white/10 dark:bg-white/[0.06]" value={excludeCats} onChange={(event) => setExcludeCats(event.target.value)} onBlur={() => { if (list(excludeCats).join(',') !== prefs.excludeCategories.join(',')) void savePrefs({ excludeCategories: list(excludeCats) }); }} /></label>
                <label className="block text-[12px] font-semibold text-slate-500">Comercios (separados por comas)<input className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] font-medium dark:border-white/10 dark:bg-white/[0.06]" value={excludeShops} onChange={(event) => setExcludeShops(event.target.value)} onBlur={() => { if (list(excludeShops).join(',') !== prefs.excludeMerchants.join(',')) void savePrefs({ excludeMerchants: list(excludeShops) }); }} /></label>
              </div>
            </Section>
            <Section title="Reglas de categoría" aside={rules ? String(rules.length) : undefined}>
              <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">Solo cambian la categoría que se sugiere en lo que apuntes a partir de ahora. Lo ya guardado no se reclasifica.</p>
              <div className="grid grid-cols-2 gap-2">
                <input aria-label="Comercio" placeholder="Comercio" className="h-10 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-[14px] font-medium dark:border-white/10 dark:bg-white/[0.06]" value={ruleText} maxLength={80} onChange={(event) => setRuleText(event.target.value)} />
                <input aria-label="Categoría" placeholder="Categoría" className="h-10 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-[14px] font-medium dark:border-white/10 dark:bg-white/[0.06]" value={ruleCategory} maxLength={80} onChange={(event) => setRuleCategory(event.target.value)} />
                <button type="button" disabled={busy || !ruleText.trim() || !ruleCategory.trim()} onClick={() => { void addRule(); }} className="col-span-2 h-10 rounded-full bg-slate-950 px-4 text-[14px] font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-slate-950">Añadir regla</button>
              </div>
              <div className="divide-y divide-slate-100 rounded-[22px] bg-slate-50 px-4 dark:divide-white/[0.08] dark:bg-white/[0.05]">
                {!rules && <p className="py-3 text-[14px] text-slate-500">Cargando…</p>}
                {rules && !rules.length && <p className="py-3 text-[14px] text-slate-500">Sin reglas. Se crean también al corregir una categoría sugerida.</p>}
                {rules?.map((rule) => (
                  <div key={rule.id} className="flex items-center gap-2 py-2.5">
                    <span className={cn('min-w-0 flex-1', !rule.active && 'opacity-50')}>
                      <span className="block truncate text-[14px] font-semibold">{rule.label} → {rule.category}</span>
                      <span className="block text-[12px] font-medium text-slate-500">{rule.origin === 'correction' ? 'Por una corrección tuya' : 'Manual'}{rule.hits ? ` · usada ${rule.hits} veces` : ''}</span>
                    </span>
                    <button type="button" disabled={busy} onClick={() => { void ruleAction(rule, 'toggle'); }} className="h-7 rounded-full bg-white px-2.5 text-[12px] font-semibold dark:bg-white/[0.08]">{rule.active ? 'Pausar' : 'Activar'}</button>
                    <button type="button" disabled={busy} onClick={() => { void ruleAction(rule, 'delete'); }} className="h-7 rounded-full px-2 text-[12px] font-semibold text-[#c0262d] dark:text-rose-300">Borrar</button>
                  </div>
                ))}
              </div>
            </Section>
          </div>
        )}
      </div>
    </Modal>
  );
}
