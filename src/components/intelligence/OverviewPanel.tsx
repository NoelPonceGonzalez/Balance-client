/**
 * MACROFASE 04 (F) — «Resumen» de Inteligencia: lo que Balance sabe de tus datos sin IA (mismas herramientas que usa
 * el asistente, sin modelo) y los ajustes de inteligencia: permiso, compartidos, retención, descubrimiento y uso.
 */
import { useCallback, useEffect, useState } from 'react';
import { Notice, RowSwitch } from '@/components/finance/FormKit';
import { Section } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { maskNumbers, QUALITY_TEXT } from '@/lib/ai-stream';
import { amountFormat, formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import { factLabels, humanTitle } from '@/lib/overview-text';
import type { AiSettings, AiStatus } from '@/components/intelligence/AssistantPanel';

interface Fact { label: string; value: number | string | null; unit: 'EUR' | '%' | 'count' | 'months' | 'days' | 'date' | 'text' }
interface ToolResult { tool: string; title: string; asOf: string; quality: 'complete' | 'partial' | 'estimated' | 'unknown'; basis: 'confirmed' | 'forecast' | 'mixed'; unknowns: string[]; facts: Fact[]; note?: string }
interface Usage { calls: number; demoCalls: number; quota?: { dayUsedPct: number; monthUsedPct: number; runsLeft: number; runsPerDay: number }; renews?: { day: string; month: string }; remaining: { runs: number } }
/** MACROFASE 05 (J): tu plan, sin precios ni costes internos. */
interface PlanView { planLabel: string; status: 'active' | 'suspended'; until: string | null; capabilities: { key: string; label: string }[]; quota: { dayUsedPct: number; monthUsedPct: number; runsLeft: number; runsPerDay: number }; renews: { day: string; month: string }; unavailable: { feature: string; label: string; reason: string }[] }

const NUM = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const EUR = amountFormat({ style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });

export function factText(fact: Fact, hidden: boolean): string {
  if (fact.value == null) return 'sin dato';
  if (typeof fact.value === 'string') return fact.value;
  const text = fact.unit === 'EUR' ? EUR.format(fact.value) : fact.unit === '%' ? `${NUM.format(fact.value)} %` : fact.unit === 'months' ? `${NUM.format(fact.value)} meses` : NUM.format(fact.value);
  return hidden && (fact.unit === 'EUR' || fact.unit === '%') ? maskNumbers(text) : text;
}

const MODE_TEXT: Record<AiStatus['mode'], string> = {
  off: 'Inteligencia desactivada en este servidor',
  'not-configured': 'Sin proveedor de IA configurado',
  demo: 'Modo demostración (sin modelo real ni coste)',
  live: 'Conectada a un proveedor de IA',
};

export function OverviewPanel({ hidden, status, settings, onSettings }: { hidden: boolean; status: AiStatus; settings: AiSettings; onSettings: (next: AiSettings) => void }) {
  const [results, setResults] = useState<ToolResult[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api<{ results: ToolResult[] }>('/api/ai/context');
      setResults(data.results);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido cargar.');
    }
    try {
      setUsage(await api<Usage>('/api/ai/usage'));
    } catch {
      setUsage(null);
    }
    try {
      setPlan(await api<PlanView>('/api/ai/plan'));
    } catch {
      setPlan(null);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      onSettings(await api<AiSettings>('/api/ai/settings', { method: 'PATCH', body: JSON.stringify(patch) }));
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido guardar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <Notice>Resumen calculado por Balance con tus datos, sin inteligencia artificial. Funciona aunque la IA esté apagada.</Notice>
      {error && <Notice tone="error" action={<button type="button" className="font-semibold underline" onClick={() => { void load(); }}>Reintentar</button>}>{error}</Notice>}
      {!results && !error && <p className="px-1 py-4 text-center text-[14px] text-slate-500 dark:text-slate-400">Cargando…</p>}
      {results && (
        <div className="space-y-3">
          {results.filter((row) => row.tool !== 'overview').map((row) => (
            <section key={row.tool} className="rounded-[22px] bg-slate-50 px-4 py-3 dark:bg-white/[0.05]">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[15px] font-semibold">{humanTitle(row.title)}</h3>
                <span className={cn('shrink-0 text-[12px] font-medium', row.quality === 'complete' ? 'text-slate-500 dark:text-slate-400' : 'text-amber-700 dark:text-amber-300')}>
                  {QUALITY_TEXT[row.quality]}{row.basis === 'forecast' ? ' · previsto' : ''}
                </span>
              </div>
              <dl className="mt-1.5 divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                {row.facts.slice(0, 6).map((fact, index) => (
                  <div key={`${fact.label}-${index}`} className="flex items-baseline justify-between gap-3 py-1.5">
                    <dt className="min-w-0 text-[14px] text-slate-600 dark:text-slate-300">{factLabels(row.facts.slice(0, 6))[index]}</dt>
                    <dd className="shrink-0 text-right text-[14px] font-semibold tabular-nums">{factText(fact, hidden)}</dd>
                  </div>
                ))}
              </dl>
              {row.unknowns.length > 0 && <p className="mt-1 text-[12px] text-amber-800 dark:text-amber-200">Falta: {row.unknowns.slice(0, 2).join('; ')}</p>}
              <p className="mt-1 text-[11px] text-slate-400">Datos a {formatDay(row.asOf)}</p>
            </section>
          ))}
        </div>
      )}

      <Section title="Ajustes de inteligencia">
        <div className="space-y-1 rounded-[22px] bg-slate-50 px-4 py-3 text-[13px] leading-snug text-slate-600 dark:bg-white/[0.05] dark:text-slate-300">
          <p><strong className="text-slate-900 dark:text-white">{MODE_TEXT[status.mode]}.</strong> Plan: {plan?.planLabel ?? (status.plan === 'basic' ? 'básico' : status.plan)}{plan?.status === 'suspended' ? ' (en pausa)' : ''}{plan?.until ? `, hasta el ${formatDay(plan.until)}` : ''}.</p>
          {usage && status.mode === 'live' && (
            <p>Últimos 30 días: {usage.calls} consultas. Hoy has usado el {usage.quota?.dayUsedPct ?? 0} % de tu cupo diario y el {usage.quota?.monthUsedPct ?? 0} % del mensual; te quedan {usage.remaining.runs} consultas hoy.{usage.renews ? ` El cupo diario se renueva el ${new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(usage.renews.day))}.` : ''}</p>
          )}
          {plan && plan.capabilities.length > 0 && <p>Incluye: {plan.capabilities.map((row) => row.label).join(' · ')}.</p>}
          {plan && plan.unavailable.length > 0 && (
            <details>
              <summary className="cursor-pointer font-semibold">No disponible ({plan.unavailable.length})</summary>
              <ul className="mt-1 space-y-0.5">{plan.unavailable.map((row) => <li key={row.feature}>{row.label}: {row.reason}</li>)}</ul>
            </details>
          )}
          {usage && status.mode === 'demo' && <p>Consultas de demostración (sin coste): {usage.demoCalls}.</p>}
        </div>
        <div className="mt-2 overflow-hidden rounded-[22px] bg-slate-50 dark:bg-white/[0.05]">
          <RowSwitch id="ai-consent" label="Usar mis datos con el proveedor de IA" checked={settings.consent.granted} disabled={saving} onChange={(next) => { void save({ consent: next }); }} note={settings.consent.needsRenewal ? 'Hay un proveedor de IA nuevo al que no diste permiso: hasta que lo renueves (apaga y enciende), tus datos no se le envían.' : `Resúmenes de cifras, sin contraseñas, números de cuenta ni documentos. Solo en modo real.${settings.consent.providers?.length ? ` Proveedores: ${settings.consent.providers.join(', ')}.` : ''}`} />
          <RowSwitch id="ai-shared-2" label="Incluir mi parte de los gastos compartidos" checked={settings.includeShared} disabled={saving} onChange={(next) => { void save({ includeShared: next }); }} />
          <RowSwitch id="ai-discovery" label="Permitir el descubrimiento de tipos de activo" checked={settings.discovery.granted} disabled={saving} onChange={(next) => { void save({ discovery: next }); }} note="Educación general sobre tipos de activo que no tienes. Nunca recomendaciones." />
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <label htmlFor="ai-retention" className="text-[15px] font-medium text-slate-800 dark:text-slate-100">Guardar conversaciones</label>
            <select id="ai-retention" value={settings.retentionDays} disabled={saving} onChange={(event) => { void save({ retentionDays: Number(event.target.value) }); }} className="rounded-full bg-white px-3 py-1.5 text-[14px] font-semibold ring-1 ring-inset ring-slate-200 dark:bg-white/[0.08] dark:ring-white/15">
              <option value={0}>No guardar</option>
              <option value={7}>7 días</option>
              <option value={30}>30 días</option>
              <option value={90}>90 días</option>
              <option value={365}>1 año</option>
            </select>
          </div>
        </div>
      </Section>
    </div>
  );
}
