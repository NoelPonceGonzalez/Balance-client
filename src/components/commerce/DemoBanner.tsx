/**
 * MACROFASE 08 (E.4) — Franja fija del modo de ejemplo: siempre a la vista, para que nadie confunda los datos de
 * ejemplo con los suyos. Arriba, fuera del dock (no lo toca).
 */
import { leaveDemo } from '@/lib/demo';

export function DemoBanner() {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center pt-[max(0.4rem,env(safe-area-inset-top))]">
      <div role="status" className="pointer-events-auto flex items-center gap-3 rounded-full bg-amber-400 py-1.5 pl-4 pr-1.5 text-[13px] font-semibold text-slate-950 shadow-lg">
        <span>Datos de ejemplo · nada es real ni se guarda</span>
        <button type="button" onClick={leaveDemo} className="rounded-full bg-slate-950 px-3 py-1 text-[12px] font-semibold text-white">Salir</button>
      </div>
    </div>
  );
}
