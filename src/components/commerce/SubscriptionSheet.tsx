/**
 * MACROFASE 08 (G.2/G.3/H.3) — «Mi suscripción». Plan actual, estado, renovación, facturas, uso de la
 * inteligencia en palabras (sin tokens ni dólares), cambiar de plan, cancelar en dos toques y reanudar. Todo lo
 * decide el servidor: aquí solo se pide y se enseña. Con los cobros apagados se ven los planes, sin botón de pago.
 */
import { useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { ConfirmAsk } from '@/components/ConfirmAsk';
import { PlansCompare } from '@/components/commerce/PlansCompare';
import { api } from '@/lib/api';
import {
  billingCatalog, billingInvoices, billingMe, cancelRenewal, changePlan, dayText, priceText, resumeRenewal, simulate, startCheckout, statusLine, TIER_LABEL,
  type BillingMe, type Catalog, type Interval, type Invoice, type Tier,
} from '@/lib/billing';
import { cn } from '@/lib/utils';

interface AiPlanView {
  plan: string;
  quota: { dayUsedPct: number; monthUsedPct: number; runsLeft: number; runsPerDay: number };
  renews?: string | null;
}

const SIMULATIONS: { kind: string; label: string }[] = [
  { kind: 'renew', label: 'Renovar' },
  { kind: 'payment_failed', label: 'Cobro fallido' },
  { kind: 'payment_recovered', label: 'Cobro recuperado' },
  { kind: 'refund', label: 'Reembolso' },
  { kind: 'dispute', label: 'Contracargo' },
  { kind: 'dispute_won', label: 'Disputa ganada' },
  { kind: 'end', label: 'Terminar' },
];

export function SubscriptionSheet({ onClose, start = 'plan' }: { onClose: () => void; start?: 'plan' | 'compare' }) {
  const [me, setMe] = useState<BillingMe | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [ai, setAi] = useState<AiPlanView | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<null | 'cancel' | { tier: Exclude<Tier, 'free'>; interval: Interval }>(null);
  const [compare, setCompare] = useState(start === 'compare');

  const load = async () => {
    const [nextMe, nextCatalog, nextInvoices] = await Promise.all([billingMe(), billingCatalog(), billingInvoices().catch(() => ({ invoices: [] }))]);
    setMe(nextMe);
    setCatalog(nextCatalog);
    setInvoices(nextInvoices.invoices || []);
    if (nextMe.access.tier === 'intelligence') setAi(await api<AiPlanView>('/api/ai/plan').catch(() => null));
    else setAi(null);
  };

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'No se ha podido cargar tu plan.'));
    if (start === 'compare') void api('/api/product/events', { method: 'POST', body: JSON.stringify({ name: 'compare_opened' }) }).catch(() => undefined);
  }, []);

  const run = async (key: string, work: () => Promise<unknown>, done?: string) => {
    setError('');
    setNote('');
    setBusy(key);
    try {
      await work();
      await load();
      if (done) setNote(done);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido completar.');
    } finally {
      setBusy(null);
    }
  };

  const sub = me?.subscription ?? null;
  const paid = me?.access.basis === 'subscription';
  const billingOn = me?.billing === 'sandbox' || me?.billing === 'live';

  const action = (tier: Tier, interval: Interval) => {
    if (!me || tier === 'free') return null;
    if (!billingOn) return null;
    // Acceso interno (el del creador): nunca se ofrece pagar.
    if (me.access.basis === 'internal') return null;
    if (paid && sub) {
      if (sub.tier === tier && sub.interval === interval) return null;
      return { label: tier === 'intelligence' && sub.tier === 'plus' ? `Pasar a ${TIER_LABEL[tier]}` : `Cambiar a ${TIER_LABEL[tier]}`, busy: busy === `change-${tier}`, onClick: () => setAsk({ tier, interval }) };
    }
    return {
      label: `Elegir ${TIER_LABEL[tier]}`,
      busy: busy === `checkout-${tier}`,
      onClick: () => void run(`checkout-${tier}`, async () => {
        const result = await startCheckout(tier, interval);
        // El checkout es una página aparte (la del proveedor; aquí, la de prueba). El acceso llega por el servidor.
        window.location.assign(result.url);
      }),
    };
  };

  return (
    <Modal title="Tu plan" onClose={onClose} busy={busy != null}>
      {error && <p className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      {!me || !catalog ? (
        <p className="py-8 text-center text-sm font-medium text-slate-400">{error ? '' : 'Cargando…'}</p>
      ) : (
        <div className="space-y-5">
          <section className="rounded-[24px] bg-slate-50 px-4 py-4 dark:bg-white/[0.05]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-slate-400">Tu plan</p>
                <p className="mt-0.5 text-[24px] font-semibold tracking-tight">Balance {TIER_LABEL[me.access.tier]}</p>
              </div>
              {sub?.test && <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">Modo de prueba</span>}
            </div>
            <p className="mt-1.5 text-[14px] font-medium leading-snug text-slate-600 dark:text-slate-300">{statusLine(me)}</p>
            {sub?.interval && paid && <p className="mt-1 text-[13px] font-medium text-slate-400">{sub.interval === 'year' ? 'Pago anual' : 'Pago mensual'}{sub.source !== 'web' ? ` · desde ${sub.source === 'apple' ? 'App Store' : 'Google Play'}` : ''}</p>}
            {note && <p className="mt-2 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">{note}</p>}
            {paid && sub && (
              <div className="mt-3 flex flex-wrap gap-2">
                {sub.cancelAtPeriodEnd ? (
                  <button type="button" onClick={() => void run('resume', resumeRenewal, 'Listo: tu suscripción se renovará.')} disabled={busy != null} className="rounded-full bg-slate-950 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">
                    Seguir con la suscripción
                  </button>
                ) : (
                  <button type="button" onClick={() => setAsk('cancel')} disabled={busy != null} className="rounded-full border border-slate-200 px-4 py-2 text-[14px] font-semibold text-slate-700 disabled:opacity-50 dark:border-white/15 dark:text-slate-200">
                    Cancelar la renovación
                  </button>
                )}
              </div>
            )}
          </section>

          {ai && (
            <section>
              <h3 className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Inteligencia este mes</h3>
              <div className="mt-1.5 rounded-[20px] bg-slate-50 px-4 py-3.5 dark:bg-white/[0.05]">
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                  <div className="h-full rounded-full bg-slate-950 dark:bg-white" style={{ width: `${Math.min(100, Math.max(0, ai.quota.monthUsedPct))}%` }} />
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 dark:text-slate-300">
                  Has usado el {Math.round(ai.quota.monthUsedPct)} % de lo incluido este mes. Hoy te quedan {ai.quota.runsLeft} consultas.
                </p>
                <p className="mt-1 text-[12px] font-medium text-slate-400">Si llegas al límite, las funciones sin inteligencia siguen igual. No hay cargos extra.</p>
              </div>
            </section>
          )}

          {!compare ? (
            <button type="button" onClick={() => { setCompare(true); void api('/api/product/events', { method: 'POST', body: JSON.stringify({ name: 'compare_opened' }) }).catch(() => undefined); }} className="w-full rounded-[20px] bg-slate-950 px-4 py-3.5 text-[15px] font-semibold text-white dark:bg-white dark:text-slate-950">
              {me.access.tier === 'intelligence' ? 'Ver los planes' : 'Comparar planes'}
            </button>
          ) : (
            <section>
              <h3 className="mb-2 px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Planes</h3>
              <PlansCompare catalog={catalog} current={me.access.tier} action={action} />
              {!billingOn && <p className="mt-3 px-1 text-[13px] font-medium leading-5 text-slate-500">Las suscripciones todavía no están abiertas. Mientras tanto, Balance sigue completo y sin coste.</p>}
            </section>
          )}

          {invoices.length > 0 && (
            <section>
              <h3 className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Facturas</h3>
              <div className="mt-1.5 divide-y divide-slate-100 overflow-hidden rounded-[20px] bg-slate-50 dark:divide-white/5 dark:bg-white/[0.05]">
                {invoices.map((invoice) => (
                  <div key={invoice.number} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold">{invoice.kind === 'refund' ? 'Reembolso' : 'Cobro'} · {dayText(invoice.at)}</p>
                      <p className="truncate text-[12px] font-medium text-slate-400">{invoice.test ? 'Prueba: no es una factura real' : invoice.number}</p>
                    </div>
                    <p className={cn('shrink-0 text-[14px] font-semibold tabular-nums', invoice.kind === 'refund' && 'text-emerald-700 dark:text-emerald-300')}>
                      {invoice.kind === 'refund' ? '+' : ''}{priceText(invoice.amountCents)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {sub?.test && paid && (
            <section>
              <h3 className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Simulador (solo pruebas)</h3>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {SIMULATIONS.map((item) => (
                  <button key={item.kind} type="button" disabled={busy != null} onClick={() => void run(`sim-${item.kind}`, () => simulate(item.kind), `Simulado: ${item.label.toLowerCase()}.`)} className="rounded-full border border-dashed border-amber-400/70 px-3 py-1.5 text-[13px] font-semibold text-amber-800 disabled:opacity-50 dark:text-amber-200">
                    {item.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <p className="px-1 text-[12px] font-medium leading-5 text-slate-400">
            Al dejar un plan de pago no pierdes nada: tus datos, tus informes ya generados y la exportación siguen ahí. Solo dejan de funcionar las herramientas avanzadas.
          </p>
        </div>
      )}

      {ask === 'cancel' && sub && (
        <ConfirmAsk
          title="¿Cancelar la renovación?"
          text={`Sigues con ${TIER_LABEL[sub.tier]} hasta el ${dayText(sub.periodEnd)}. Después pasas a Free sin perder ningún dato. Puedes volver cuando quieras.`}
          confirm="Cancelar la renovación"
          cancel="Mantener"
          busy={busy === 'cancel'}
          onCancel={() => setAsk(null)}
          onConfirm={() => void run('cancel', cancelRenewal, 'Cancelada. No se te cobrará más.').finally(() => setAsk(null))}
        />
      )}
      {ask && ask !== 'cancel' && sub && (
        <ConfirmAsk
          title={`¿Cambiar a ${TIER_LABEL[ask.tier]}?`}
          text={ask.tier === 'plus' && sub.tier === 'intelligence'
            ? `Sigues con Intelligence hasta el ${dayText(sub.periodEnd)}; desde entonces, Plus.`
            : `El cambio es inmediato. ${ask.interval === 'year' ? 'Pago anual' : 'Pago mensual'}.`}
          confirm="Cambiar"
          busy={busy === `change-${ask.tier}`}
          onCancel={() => setAsk(null)}
          onConfirm={() => { const target = ask; void run(`change-${target.tier}`, () => changePlan(target.tier, target.interval), 'Plan cambiado.').finally(() => setAsk(null)); }}
        />
      )}
    </Modal>
  );
}
