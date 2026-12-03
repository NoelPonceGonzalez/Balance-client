/**
 * MACROFASE 08 (G.2) — «Tu plan» en Ajustes. Sustituye a la oferta antigua por número de movimientos: ahora el plan
 * sale del servidor (suscripción o concesión). Abre «Mi suscripción».
 */
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { SubscriptionSheet } from '@/components/commerce/SubscriptionSheet';
import { billingMe, OPEN_PLANS_EVENT, statusLine, takeOpenPlans, TIER_LABEL, type BillingMe } from '@/lib/billing';

export function PlanCard() {
  const [me, setMe] = useState<BillingMe | null>(null);
  const [open, setOpen] = useState<null | 'plan' | 'compare'>(null);

  const load = () => {
    billingMe().then(setMe).catch(() => setMe(null));
  };

  useEffect(() => {
    load();
    if (takeOpenPlans()) setOpen('compare');
    const show = () => { takeOpenPlans(); setOpen('compare'); };
    window.addEventListener(OPEN_PLANS_EVENT, show);
    return () => window.removeEventListener(OPEN_PLANS_EVENT, show);
  }, []);

  return (
    <>
      <button type="button" onClick={() => setOpen('plan')} className="flex w-full items-center gap-3 rounded-[28px] border border-slate-200/80 bg-white/70 px-4 py-4 text-left dark:border-white/10 dark:bg-white/[0.04]">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-slate-400">Tu plan</span>
          <span className="mt-0.5 block text-[20px] font-semibold tracking-tight">{me ? `Balance ${TIER_LABEL[me.access.tier]}` : 'Balance'}</span>
          {me && <span className="mt-0.5 line-clamp-2 block text-[13px] font-medium text-slate-500">{statusLine(me)}</span>}
        </span>
        <ChevronRight size={18} className="shrink-0 text-slate-300" aria-hidden />
      </button>
      {open && <SubscriptionSheet start={open} onClose={() => { setOpen(null); load(); }} />}
    </>
  );
}
