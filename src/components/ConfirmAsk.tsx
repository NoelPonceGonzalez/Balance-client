/**
 * MACROFASE 06.5 (H.3): confirmación propia de Balance para acciones que conviene pensar un segundo (cerrar otras
 * sesiones, quitar algo). Misma forma y movimiento que DiscardAsk. El foco empieza en la opción que no cambia nada,
 * Escape y el fondo cancelan, y mientras se ejecuta no se puede repetir.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { quickOut } from '@/lib/motion';
import { cn } from '@/lib/utils';

function still(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ConfirmAsk({ title, text, confirm, cancel = 'Cancelar', danger = false, busy = false, onConfirm, onCancel }: {
  title: string;
  text: string;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onCancel]);

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/20 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center dark:bg-black/40" onClick={() => { if (!busy) onCancel(); }}>
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-ask"
        aria-describedby="confirm-ask-text"
        className="w-full max-w-xs rounded-[24px] bg-white p-5 text-slate-900 shadow-[0_18px_50px_rgba(15,23,42,0.22)] ring-1 ring-slate-200/70 dark:bg-slate-900 dark:text-slate-100 dark:ring-white/10"
        onClick={(event) => event.stopPropagation()}
        initial={still() ? false : { opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ ...quickOut, duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <p id="confirm-ask" className="text-[17px] font-semibold tracking-tight">{title}</p>
        <p id="confirm-ask-text" className="mt-1 text-sm font-medium leading-snug text-slate-500 dark:text-slate-400">{text}</p>
        <div className="mt-5 flex flex-col gap-2">
          <button type="button" autoFocus disabled={busy} onClick={onCancel} className="rounded-full bg-slate-950 px-4 py-3 text-[15px] font-semibold text-white active:scale-[0.98] disabled:opacity-50 dark:bg-white dark:text-slate-950">
            {cancel}
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className={cn('rounded-full px-4 py-2.5 text-[15px] font-semibold active:scale-[0.98] disabled:opacity-50', danger ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200')}>
            {busy ? 'Un momento…' : confirm}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
