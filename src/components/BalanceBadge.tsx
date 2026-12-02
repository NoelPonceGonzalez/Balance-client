import { Mark } from '@/components/Mark';
import { cn } from '@/lib/utils';

/**
 * F.4.B — La marca oficial de Balance (la balanza de `Mark`) sobre su pastilla blanca, como en el bloqueo y el
 * inicio de sesión. Blanca en claro y en oscuro (con un borde fino para que no se funda con el fondo claro). Solo en
 * móvil dentro del detalle de un plan; no sustituye al logo global ni toca el dock.
 */
export function BalanceBadge({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Balance"
      className={cn(
        'inline-grid h-6 w-6 shrink-0 place-items-center rounded-[0.55rem] bg-white text-black shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_4px_10px_rgba(15,23,42,0.08)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.14)] md:hidden',
        className,
      )}
    >
      <Mark size={14} />
    </span>
  );
}
