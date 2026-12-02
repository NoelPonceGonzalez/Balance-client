/**
 * MACROFASE 04 — «Inteligencia», abierta desde Finanzas (no hay sexta pestaña en el dock ni accesos nuevos en él).
 * Carga el estado y los ajustes una vez al abrir; cada apartado trabaja con eso.
 */
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { Notice } from '@/components/finance/FormKit';
import { api, ApiError } from '@/lib/api';
import { AssistantPanel, type AiSettings, type AiStatus } from '@/components/intelligence/AssistantPanel';

export function IntelligenceSheet({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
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
    if (status) setStatus({ ...status, consent: next.consent.granted && next.consent.version === status.consentVersion });
  };

  return (
    <Modal title="Inteligencia" onClose={onClose}>
      {error && <Notice tone="error" action={<button type="button" className="font-semibold underline" onClick={() => { void load(); }}>Reintentar</button>}>{error}</Notice>}
      {!error && (!status || !settings) && <p className="px-1 py-6 text-center text-[14px] text-slate-500 dark:text-slate-400">Cargando…</p>}
      {status && settings && <AssistantPanel hidden={hidden} status={status} settings={settings} onSettings={changeSettings} />}
    </Modal>
  );
}
