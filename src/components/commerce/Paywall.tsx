/**
 * MACROFASE 08 (G.4) — Aviso contextual cuando el servidor contesta «no incluido en tu plan» (403 feature_locked).
 * Solo aparece al intentar usar una herramienta avanzada; nunca al consultar, corregir o exportar datos propios.
 * Con el cumplimiento comercial apagado (por defecto) no aparece nunca.
 */
import { useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { openPlans, PAYWALL_EVENT, TIER_LABEL, type LockedDetail } from '@/lib/billing';

const WHAT: Record<string, string> = {
  'reports.advanced': 'Los informes semanales, anuales y de cartera están incluidos',
  'investments.analysis': 'El análisis de rentabilidad, volatilidad y caída máxima está incluido',
  'planning.simulations': 'Las simulaciones de objetivos están incluidas',
  automation: 'La detección de suscripciones, pagos repetidos y anomalías está incluida',
  'summaries.scheduled': 'Los resúmenes periódicos están incluidos',
};

export function Paywall({ onPlans }: { onPlans: () => void }) {
  const [locked, setLocked] = useState<LockedDetail | null>(null);
  useEffect(() => {
    const show = (event: Event) => setLocked((event as CustomEvent<LockedDetail>).detail);
    window.addEventListener(PAYWALL_EVENT, show);
    return () => window.removeEventListener(PAYWALL_EVENT, show);
  }, []);
  if (!locked) return null;
  const plan = locked.upgradeTo ? TIER_LABEL[locked.upgradeTo] : 'un plan de pago';
  return (
    <Modal title="Incluido en otro plan" compact onClose={() => setLocked(null)}>
      <p className="text-[15px] font-medium leading-snug text-slate-600 dark:text-slate-300">
        {WHAT[locked.feature] || 'Esta herramienta está incluida'} en Balance {plan}.
      </p>
      <p className="mt-2 text-[13px] font-medium leading-5 text-slate-400">Todo lo demás sigue igual: tus cuentas, movimientos, avisos, planes y la exportación de tus datos no dependen del plan.</p>
      <div className="mt-5 flex gap-2">
        <button type="button" onClick={() => { setLocked(null); openPlans(); onPlans(); }} className="flex-1 rounded-full bg-slate-950 px-4 py-3 text-[15px] font-semibold text-white dark:bg-white dark:text-slate-950">
          Ver planes
        </button>
        <button type="button" onClick={() => setLocked(null)} className="flex-1 rounded-full border border-slate-200 px-4 py-3 text-[15px] font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200">
          Ahora no
        </button>
      </div>
    </Modal>
  );
}
