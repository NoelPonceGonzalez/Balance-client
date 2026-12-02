/**
 * MACROFASE 04 — «Inteligencia», abierta desde Finanzas (no hay sexta pestaña en el dock ni accesos nuevos en él).
 * Cuatro apartados: Resumen (sin IA, siempre disponible, con los ajustes), Asistente, Avisos inteligentes y Cartera.
 * Carga el estado y los ajustes una vez al abrir; cada apartado pide lo suyo al mostrarse.
 */
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { Notice } from '@/components/finance/FormKit';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/lib/api';
import { AssistantPanel, type AiSettings, type AiStatus } from '@/components/intelligence/AssistantPanel';
import { OverviewPanel } from '@/components/intelligence/OverviewPanel';
import { SmartPanel } from '@/components/intelligence/SmartPanel';
import { InvestPanel } from '@/components/intelligence/InvestPanel';

type Tab = 'overview' | 'assistant' | 'smart' | 'invest';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Resumen' },
  { id: 'assistant', label: 'Asistente' },
  { id: 'smart', label: 'Avisos' },
  { id: 'invest', label: 'Cartera' },
];

export function IntelligenceSheet({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextStatus, nextSettings] = await Promise.all([api<AiStatus>('/api/ai/status'), api<AiSettings>('/api/ai/settings')]);
      setStatus(nextStatus);
      setSettings(nextSettings);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido cargar.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const changeSettings = (next: AiSettings) => {
    setSettings(next);
    setStatus((prev) => (prev ? { ...prev, consent: next.consent.granted && next.consent.version === prev.consentVersion } : prev));
  };

  return (
    <Modal title="Inteligencia" onClose={onClose}>
      <div className="space-y-4">
        {/* Cuatro pestañas que caben en 320 px (Segmented reserva más relleno por opción). Mismo aspecto, sin muelle. */}
        <div role="tablist" aria-label="Apartado de Inteligencia" className="grid grid-cols-4 gap-0.5 rounded-full bg-slate-100/80 p-0.5 dark:bg-white/[0.08]">
          {TABS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={tab === option.id}
              onClick={() => setTab(option.id)}
              className={cn(
                'h-8 min-w-0 truncate rounded-full px-0.5 text-[12px] font-semibold tracking-tight transition-colors duration-200 min-[360px]:text-[13px] min-[360px]:tracking-normal',
                tab === option.id
                  ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_2px_8px_rgba(15,23,42,0.06)] dark:bg-white/[0.14] dark:text-white dark:shadow-none'
                  : 'text-[#55657c] dark:text-slate-400',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {error && <Notice tone="error" action={<button type="button" className="font-semibold underline" onClick={() => { void load(); }}>Reintentar</button>}>{error}</Notice>}
        {!error && (!status || !settings) && <p className="px-1 py-6 text-center text-[14px] text-slate-500 dark:text-slate-400">Cargando…</p>}
        {status && settings && tab === 'overview' && <OverviewPanel hidden={hidden} status={status} settings={settings} onSettings={changeSettings} />}
        {status && settings && tab === 'assistant' && <AssistantPanel hidden={hidden} status={status} settings={settings} onSettings={changeSettings} />}
        {status && settings && tab === 'smart' && <SmartPanel hidden={hidden} status={status} settings={settings} onSettings={changeSettings} />}
        {status && settings && tab === 'invest' && <InvestPanel hidden={hidden} settings={settings} />}
      </div>
    </Modal>
  );
}
