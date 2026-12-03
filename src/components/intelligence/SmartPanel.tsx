/**
 * MACROFASE 04 (F) — Avisos inteligentes: apagados hasta que el usuario los activa. Aquí se eligen categorías,
 * máximo diario, horas de silencio, resumen y redacción con IA; se ve qué saldría ahora y los últimos enviados.
 * No cambia los avisos de siempre (precios, pagos, compartidos), que siguen igual en la campana.
 */
import { useCallback, useEffect, useState } from 'react';
import { Notice, RowSwitch } from '@/components/finance/FormKit';
import { Section } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { maskNumbers } from '@/lib/ai-stream';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AiSettings, AiStatus } from '@/components/intelligence/AssistantPanel';

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'budgets', label: 'Presupuestos' },
  { id: 'goals', label: 'Objetivos' },
  { id: 'liquidity', label: 'Liquidez' },
  { id: 'upcoming', label: 'Pagos próximos' },
  { id: 'savings', label: 'Ahorro' },
  { id: 'income', label: 'Dividendos' },
  { id: 'concentration', label: 'Concentración' },
  { id: 'anomalies', label: 'Cambios raros' },
  { id: 'recurring', label: 'Suscripciones' },
  { id: 'summaries', label: 'Resúmenes' },
];

const REASON: Record<string, string> = {
  disabled: 'avisos apagados', category_off: 'categoría desactivada', duplicate: 'ya avisado', cooldown: 'espera entre avisos', daily_limit: 'máximo diario', quiet_hours: 'horas de silencio',
};

interface Preview { enabled: boolean; candidates: { category: string; priority: number; title: string; body: string }[]; wouldSend: string[]; deferred: string[]; skipped: { title: string; reason: string }[] }
interface SmartRow { category: string; title: string; body: string; enriched: boolean; at: string }

export function SmartPanel({ hidden, status, settings, onSettings }: { hidden: boolean; status: AiStatus; settings: AiSettings; onSettings: (next: AiSettings) => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [recent, setRecent] = useState<SmartRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const smart = settings.smart;
  const show = (text: string) => (hidden ? maskNumbers(text) : text);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextPreview, nextRecent] = await Promise.all([api<Preview>('/api/ai/smart/preview'), api<{ events: SmartRow[] }>('/api/ai/smart')]);
      setPreview(nextPreview);
      setRecent(nextRecent.events);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido cargar.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async (patch: Partial<AiSettings['smart']>) => {
    setSaving(true);
    setError(null);
    try {
      onSettings(await api<AiSettings>('/api/ai/settings', { method: 'PATCH', body: JSON.stringify({ smart: patch }) }));
      void load();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido guardar.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCategory = (id: string) => {
    const next = smart.categories.includes(id) ? smart.categories.filter((item) => item !== id) : [...smart.categories, id];
    void save({ categories: next });
  };

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-[22px] bg-slate-50 dark:bg-white/[0.05]">
        <RowSwitch id="smart-on" label="Avisos inteligentes" checked={smart.enabled} disabled={saving} onChange={(next) => { void save({ enabled: next }); }} note="Apagados hasta que los actives. Avisan de hechos de tus datos (un presupuesto superado, un objetivo a la mitad…), sin recomendaciones. Los avisos de siempre no cambian." />
      </div>
      {error && <Notice tone="error">{error}</Notice>}

      <Section title="Qué avisar">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((row) => {
            const on = smart.categories.includes(row.id);
            return (
              <button key={row.id} type="button" disabled={saving} aria-pressed={on} onClick={() => toggleCategory(row.id)} className={cn('rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 ring-inset', on ? 'bg-slate-950 text-white ring-slate-950 dark:bg-white dark:text-slate-950' : 'ring-slate-200 text-slate-600 dark:ring-white/15 dark:text-slate-300')}>
                {row.label}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Cuándo">
        <div className="overflow-hidden rounded-[22px] bg-slate-50 dark:bg-white/[0.05]">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <label htmlFor="smart-max" className="text-[15px] font-medium">Máximo al día</label>
            <select id="smart-max" value={smart.maxPerDay} disabled={saving} onChange={(event) => { void save({ maxPerDay: Number(event.target.value) }); }} className="rounded-full bg-white px-3 py-1.5 text-[14px] font-semibold ring-1 ring-inset ring-slate-200 dark:bg-white/[0.08] dark:ring-white/15">
              {[1, 2, 3, 5].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <div className="px-4 py-3">
            <span className="text-[15px] font-medium">Horas de silencio</span>
            <span className="mt-2 flex flex-wrap items-center gap-2 text-[14px]">
              <label htmlFor="smart-from" className="sr-only">Desde</label>
              <input id="smart-from" type="time" value={smart.quietFrom} disabled={saving} onChange={(event) => { if (event.target.value) void save({ quietFrom: event.target.value }); }} className="min-w-0 rounded-full bg-white px-2.5 py-1 font-semibold ring-1 ring-inset ring-slate-200 dark:bg-white/[0.08] dark:ring-white/15" />
              <span aria-hidden>a</span>
              <label htmlFor="smart-to" className="sr-only">Hasta</label>
              <input id="smart-to" type="time" value={smart.quietTo} disabled={saving} onChange={(event) => { if (event.target.value) void save({ quietTo: event.target.value }); }} className="min-w-0 rounded-full bg-white px-2.5 py-1 font-semibold ring-1 ring-inset ring-slate-200 dark:bg-white/[0.08] dark:ring-white/15" />
            </span>
          </div>
          <RowSwitch id="smart-digest" label="Juntar las novedades en un solo aviso" checked={smart.digest} disabled={saving} onChange={(next) => { void save({ digest: next }); }} />
          <RowSwitch
            id="smart-enrich"
            label="Redactar los avisos con IA"
            checked={smart.enrich}
            disabled={saving || status.mode !== 'live'}
            onChange={(next) => { void save({ enrich: next }); }}
            note={status.mode === 'live' ? 'Solo cambia la redacción, con las mismas cifras. Si la IA falla o tarda, sale el texto normal.' : 'Disponible cuando haya un proveedor de IA conectado.'}
          />
        </div>
      </Section>

      {preview && (
        <Section title="Ahora mismo">
          {preview.candidates.length === 0 ? (
            <p className="px-1 text-[14px] text-slate-500 dark:text-slate-400">No hay nada que avisar con tus datos de hoy.</p>
          ) : (
            <ul className="space-y-2">
              {preview.candidates.map((row) => {
                const skipped = preview.skipped.find((item) => item.title === row.title);
                const deferred = preview.deferred.includes(row.title);
                return (
                  <li key={row.title} className="rounded-[18px] bg-slate-50 px-3.5 py-2.5 dark:bg-white/[0.05]">
                    <p className="text-[14px] font-semibold">{show(row.title)}</p>
                    <p className="text-[13px] text-slate-600 dark:text-slate-300">{show(row.body)}</p>
                    <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      {!smart.enabled ? 'Saldría si los activas' : skipped ? `No sale: ${REASON[skipped.reason] || skipped.reason}` : deferred ? 'Espera al fin del silencio' : 'Saldrá en la próxima pasada'}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}

      {recent && recent.length > 0 && (
        <Section title="Últimos avisos">
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
            {recent.map((row, index) => (
              <li key={`${row.title}-${index}`} className="py-2.5">
                <p className="text-[14px] font-semibold">{show(row.title)}</p>
                <p className="text-[13px] text-slate-600 dark:text-slate-300">{show(row.body)}</p>
                <p className="text-[11px] text-slate-400">{formatDay(row.at)}{row.enriched ? ' · redactado con IA' : ''}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
