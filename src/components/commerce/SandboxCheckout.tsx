/**
 * MACROFASE 08 (F.3) — Página de pago SIMULADA. Solo existe con BILLING_MODE=sandbox. Se identifica como prueba en
 * cada parte de la pantalla: no pide tarjeta, no cobra y no se parece a una pasarela real. Al «pagar», el servidor
 * emite el evento firmado como haría el proveedor; el acceso llega por ese webhook, no por esta página.
 */
import { useEffect, useState } from 'react';
import { billingMe, checkoutSummary, priceText, sandboxResult, TIER_LABEL, type CheckoutSummary } from '@/lib/billing';

export function SandboxCheckout({ session, onDone }: { session: string; onDone: (message: string | null) => void }) {
  const [summary, setSummary] = useState<CheckoutSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<'idle' | 'waiting' | 'done'>('idle');

  useEffect(() => {
    checkoutSummary(session).then(setSummary).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ese pago no existe.'));
  }, [session]);

  const decide = async (result: 'success' | 'decline' | 'cancel') => {
    setError('');
    setBusy(true);
    try {
      await sandboxResult(session, result);
      if (result !== 'success') {
        onDone(result === 'decline' ? 'Pago de prueba rechazado. No ha cambiado nada.' : null);
        return;
      }
      // Confirmación por el servidor (webhook verificado): se comprueba el acceso, no el resultado de la redirección.
      setState('waiting');
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const me = await billingMe();
        if (summary && me.access.basis === 'subscription' && me.access.tier === summary.tier) {
          setState('done');
          onDone(`Listo: ya tienes Balance ${TIER_LABEL[summary.tier]} (prueba).`);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      setError('El servidor todavía no lo ha confirmado. Vuelve a mirar «Tu plan» en un momento.');
      setState('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido completar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] overflow-y-auto bg-[repeating-linear-gradient(135deg,#fef3c7_0_14px,#fde68a_14px_28px)] px-4 py-10 text-slate-950 dark:bg-[repeating-linear-gradient(135deg,#3a2f12_0_14px,#2a220d_14px_28px)] dark:text-white">
      <div className="mx-auto max-w-md rounded-[28px] bg-white p-6 shadow-xl ring-2 ring-amber-400 dark:bg-slate-900">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-amber-700 dark:text-amber-300">Modo de prueba · no se cobra nada</p>
        <h1 className="mt-2 text-[24px] font-semibold tracking-tight">Pago simulado</h1>
        <p className="mt-1 text-[14px] font-medium leading-snug text-slate-500 dark:text-slate-300">
          Esta pantalla sustituye a la del proveedor de pagos mientras Balance no cobra. No pide tarjeta ni guarda datos de pago.
        </p>
        {summary && (
          <div className="mt-5 rounded-[20px] bg-slate-50 px-4 py-4 dark:bg-white/[0.06]">
            <p className="text-[13px] font-medium text-slate-400">Plan</p>
            <p className="text-[18px] font-semibold">Balance {TIER_LABEL[summary.tier]} · {summary.interval === 'year' ? 'anual' : 'mensual'}</p>
            <p className="mt-2 text-[13px] font-medium text-slate-400">Importe (IVA incluido)</p>
            <p className="text-[18px] font-semibold tabular-nums">{priceText(summary.amountCents)}</p>
            {summary.trialDays > 0 && <p className="mt-2 text-[13px] font-medium text-slate-600 dark:text-slate-300">Hoy no se cobra: {summary.trialDays} días de prueba.</p>}
          </div>
        )}
        {error && <p className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
        {state === 'waiting' && <p className="mt-4 text-sm font-medium text-slate-500">Esperando la confirmación del servidor…</p>}
        <div className="mt-6 space-y-2">
          <button type="button" disabled={busy || !summary || summary.status !== 'open'} onClick={() => void decide('success')} className="w-full rounded-full bg-amber-500 px-4 py-3 text-[15px] font-semibold text-slate-950 disabled:opacity-50">
            Simular pago correcto
          </button>
          <button type="button" disabled={busy || !summary || summary.status !== 'open'} onClick={() => void decide('decline')} className="w-full rounded-full border border-slate-200 px-4 py-3 text-[15px] font-semibold text-slate-700 disabled:opacity-50 dark:border-white/15 dark:text-slate-200">
            Simular pago rechazado
          </button>
          <button type="button" disabled={busy} onClick={() => (summary?.status === 'open' ? void decide('cancel') : onDone(null))} className="w-full py-2 text-[14px] font-semibold text-slate-500">
            Volver a Balance
          </button>
        </div>
        {summary && summary.status !== 'open' && state === 'idle' && <p className="mt-3 text-center text-[13px] font-medium text-slate-400">Este pago ya no está abierto.</p>}
      </div>
    </div>
  );
}
