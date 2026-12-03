import { Mark } from '@/components/Mark';
import { cn } from '@/lib/utils';

let arriveToken = 0;

/** Abre una llegada nueva. Las páginas anteriores ya no pueden cerrarla. */
export function beginArrive() {
  arriveToken += 1;
  return arriveToken;
}

export function arriveTokenNow() {
  return arriveToken;
}

/** La página ya tiene lo suyo: la cortina puede retirarse. */
export function markReady() {
  window.dispatchEvent(new CustomEvent('pat-ready', { detail: arriveToken }));
}

/**
 * M06.5 (F.3): llegada al Resumen. En vez de una segunda pantalla con el logo, se ve ya la estructura de Balance
 * (el dock queda por encima y funciona) y, donde irá el Resumen, su silueta con la misma geometría: cifra, gráfica,
 * periodos y sitios. Se retira con un fundido cuando llegan los datos; no espera ningún tiempo mínimo.
 */
function ArriveBones() {
  return (
    <div className="quiet-veil fixed inset-0 z-[20] overflow-hidden bg-[var(--resumen-bg)] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4 md:px-8" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Cargando</span>
      <div className="mx-auto max-w-3xl" aria-hidden>
        <div className="flex items-center gap-5 pt-3">
          <span className="quiet-bone h-4 w-16 rounded-full" />
          <span className="quiet-bone h-4 w-14 rounded-full" />
        </div>
        <span className="quiet-bone mt-6 block h-11 w-56 rounded-2xl" />
        <span className="quiet-bone mt-3 block h-3.5 w-36 rounded-full" />
        <div className="mt-5 flex gap-2">
          <span className="quiet-bone h-8 w-24 rounded-full" />
          <span className="quiet-bone h-8 w-44 rounded-full" />
        </div>
        <span className="quiet-bone mt-6 block h-44 w-full rounded-3xl" />
        <div className="mt-6 flex gap-3">
          {[0, 1, 2, 3, 4].map((item) => <span key={item} className="quiet-bone h-7 w-10 rounded-full" />)}
        </div>
        <span className="quiet-bone mt-9 block h-5 w-20 rounded-full" />
        <div className="mt-5 space-y-6">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center gap-3">
              <span className="quiet-bone h-10 w-10 shrink-0 rounded-xl" />
              <span className="flex-1 space-y-2">
                <span className="quiet-bone block h-3.5 w-32 rounded-full" />
                <span className="quiet-bone block h-3 w-20 rounded-full" />
              </span>
              <span className="quiet-bone h-3.5 w-20 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function QuietLoad({ kind = 'page' }: { kind?: 'screen' | 'arrive' | 'page' | 'rows' | 'chart' }) {
  if (kind === 'arrive') return <ArriveBones />;
  if (kind === 'screen') {
    return (
      <div className="quiet-veil fixed inset-0 z-[70] grid place-items-center bg-[#f6f3ee] text-[#1c1915] dark:bg-[#0c0b0a] dark:text-[#f6f1e8]" role="status" aria-live="polite" aria-busy="true">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,rgba(255,252,246,0.95),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(232,214,180,0.16),transparent_62%)]" />
        {/* M06.5 (F.4): igual que el arranque de index.html: el logo oficial, sin caja y sin animación. */}
        <div className="relative text-center">
          <span className="sr-only">Cargando</span>
          <Mark size={44} />
        </div>
      </div>
    );
  }
  if (kind === 'chart') {
    return (
      <div role="status" aria-live="polite" className="h-44">
        <span className="sr-only">Cargando</span>
      </div>
    );
  }
  const lines = kind === 'rows' ? 4 : 3;
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="quiet-arrive">
      <span className="sr-only">Cargando</span>
      <div className="space-y-3">
        {Array.from({ length: lines }, (_, index) => (
          <div key={index} className={cn('quiet-bone w-full rounded-[1.4rem]', index === 0 && kind === 'page' ? 'h-32' : 'h-14')} />
        ))}
      </div>
    </div>
  );
}
