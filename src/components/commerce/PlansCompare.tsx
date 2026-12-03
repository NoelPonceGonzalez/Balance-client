/**
 * MACROFASE 08 (G.1) — Comparador de planes. Tarjetas apiladas en el móvil (sin tablas anchas), mensual o anual,
 * precio final con IVA y la marca «precio provisional» mientras el catálogo lo sea. La tabla completa se despliega
 * por grupos. El botón de cada plan lo decide quien lo usa (SubscriptionSheet): aquí no se cobra nada.
 */
import { useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { Segmented } from '@/components/Segmented';
import { accessText, featureGroups, highlights, priceText, STATUS_NOTE, TIER_LABEL, TIER_ORDER, yearlyDeal, type Catalog, type Interval, type Tier } from '@/lib/billing';
import { cn } from '@/lib/utils';

export function PlansCompare({
  catalog,
  current,
  action,
}: {
  catalog: Catalog;
  current: Tier;
  /** Botón de cada plan (o null): lo pinta quien conoce la suscripción. */
  action: (tier: Tier, interval: Interval) => { label: string; onClick: () => void; busy?: boolean; disabled?: boolean } | null;
}) {
  const [interval, setInterval] = useState<Interval>('year');
  const [table, setTable] = useState(false);
  const plans = TIER_ORDER.map((tier) => catalog.plans.find((plan) => plan.tier === tier)).filter((plan): plan is NonNullable<typeof plan> => Boolean(plan));

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <Segmented
          id="plans-interval"
          label="Periodicidad"
          options={[{ id: 'month' as const, label: 'Mensual' }, { id: 'year' as const, label: 'Anual' }]}
          value={interval}
          onChange={setInterval}
        />
        {catalog.provisional && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">Precios provisionales</span>}
      </div>

      <div className="mt-4 space-y-3">
        {plans.map((plan) => {
          const on = plan.tier === current;
          const price = plan.tier === 'free' ? plan.prices.month : plan.prices[interval];
          const deal = interval === 'year' ? yearlyDeal(plan) : null;
          const button = action(plan.tier, interval);
          const gains = highlights(catalog, plan.tier, plan.tier === 'free' ? 6 : 5);
          return (
            <article
              key={plan.tier}
              className={cn('rounded-[24px] px-4 py-4 ring-1', on ? 'bg-slate-950 text-white ring-slate-950 dark:bg-white dark:text-slate-950 dark:ring-white' : 'bg-white text-slate-900 ring-slate-200/80 dark:bg-white/[0.06] dark:text-white dark:ring-white/10')}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  {on && <p className={cn('text-[12px] font-medium', 'text-white/60 dark:text-slate-500')}>Tu plan</p>}
                  <h3 className="text-[20px] font-semibold tracking-tight">{TIER_LABEL[plan.tier]}</h3>
                  <p className={cn('mt-0.5 text-[13px] font-medium leading-snug', on ? 'text-white/70 dark:text-slate-600' : 'text-slate-500 dark:text-slate-300')}>{plan.tagline}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[20px] font-semibold tabular-nums leading-none">{price ? priceText(price.amountCents) : '—'}</p>
                  <p className={cn('mt-1 text-[12px] font-medium', on ? 'text-white/60 dark:text-slate-500' : 'text-slate-400')}>
                    {plan.tier === 'free' ? 'para siempre' : interval === 'year' ? 'al año' : 'al mes'}
                  </p>
                  {deal && <p className={cn('text-[12px] font-medium', on ? 'text-white/60 dark:text-slate-500' : 'text-slate-400')}>{deal.perMonth} al mes</p>}
                </div>
              </div>
              {deal && <p className={cn('mt-2 text-[12px] font-semibold', on ? 'text-emerald-300 dark:text-emerald-700' : 'text-emerald-700 dark:text-emerald-300')}>Ahorras {deal.saving} frente a pagar cada mes</p>}
              <ul className="mt-3 space-y-1.5">
                {plan.tier !== 'free' && <li className={cn('text-[13px] font-semibold', on ? 'text-white/80 dark:text-slate-700' : 'text-slate-600 dark:text-slate-200')}>Todo lo de {plan.tier === 'plus' ? 'Free' : 'Plus'}, y además:</li>}
                {gains.map((line) => (
                  <li key={line} className="flex items-start gap-2 text-[14px] font-medium leading-snug">
                    <Check size={15} className={cn('mt-0.5 shrink-0', on ? 'text-white/70 dark:text-slate-500' : 'text-slate-400')} aria-hidden />
                    <span className="min-w-0">{line}</span>
                  </li>
                ))}
              </ul>
              {plan.trialDays > 0 && !on && <p className={cn('mt-3 text-[12px] font-medium', on ? 'text-white/60' : 'text-slate-400')}>{plan.trialDays} días de prueba la primera vez. Cancelas cuando quieras.</p>}
              {button && (
                <button
                  type="button"
                  onClick={button.onClick}
                  disabled={button.disabled || button.busy}
                  className={cn(
                    'mt-4 w-full rounded-full px-4 py-3 text-[15px] font-semibold disabled:opacity-50',
                    on ? 'bg-white/15 text-white dark:bg-slate-900/10 dark:text-slate-950' : 'bg-slate-950 text-white dark:bg-white dark:text-slate-950',
                  )}
                >
                  {button.busy ? 'Un momento…' : button.label}
                </button>
              )}
            </article>
          );
        })}
      </div>

      <button type="button" onClick={() => setTable((value) => !value)} className="mt-4 w-full rounded-full py-2.5 text-sm font-semibold text-slate-600 active:bg-slate-100 dark:text-slate-300 dark:active:bg-white/10">
        {table ? 'Ocultar la comparación completa' : 'Ver la comparación completa'}
      </button>
      {table && (
        <div className="mt-2 space-y-4">
          {featureGroups(catalog).map(({ group, rows }) => (
            <section key={group}>
              <h4 className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">{group}</h4>
              <div className="mt-1.5 divide-y divide-slate-100 overflow-hidden rounded-[20px] bg-slate-50 dark:divide-white/5 dark:bg-white/[0.04]">
                {rows.map((row) => (
                  <div key={row.key} className="px-3.5 py-3">
                    <p className="text-[14px] font-semibold leading-snug">{row.label}</p>
                    {(STATUS_NOTE[row.status] || row.note) && (
                      <p className="mt-0.5 text-[12px] font-medium leading-snug text-slate-400">{[STATUS_NOTE[row.status], row.note].filter(Boolean).join(' · ')}</p>
                    )}
                    <div className="mt-2 grid grid-cols-3 gap-2 text-[12px] font-semibold">
                      {TIER_ORDER.map((tier) => {
                        const value = row[tier];
                        return (
                          <span key={tier} className={cn('flex items-center gap-1', value.kind === 'not-included' ? 'text-slate-300 dark:text-slate-600' : 'text-slate-700 dark:text-slate-200')}>
                            {value.kind === 'not-included' ? <Minus size={13} aria-hidden /> : <Check size={13} aria-hidden />}
                            <span className="sr-only">{TIER_LABEL[tier]}: </span>
                            <span aria-hidden>{TIER_LABEL[tier]}</span>
                            <span className="sr-only">{accessText(value)}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
          <p className="px-1 text-[12px] font-medium leading-5 text-slate-400">
            Precios finales en euros, IVA incluido. Tus datos y su exportación nunca dependen del plan: si dejas de pagar, conservas todo lo que tienes.
          </p>
        </div>
      )}
    </div>
  );
}
