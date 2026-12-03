/**
 * MACROFASE 06.5 (C/D): cómo se ve un plan compartido, por fuera y por dentro.
 *
 * Todo sale de lo que ya calcula el servidor (`split.people`): lo que cada uno ha puesto (`spent` + `contributed`),
 * lo que le toca (`share`) y su saldo (`net`). Aquí no se reparte ni se liquida nada: solo se dibuja.
 * «Pagado» y «Saldo» van en columnas distintas a propósito: quien más ha pagado no es quien más debe.
 */
import { formatEur } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { TripSplit } from '@/lib/types';

import { legendPeople, paidOf, signedEur, tripTones } from '@/lib/trip-view';

export { paidOf, tripTones };

type Person = TripSplit['people'][number];

const CENT = 0.005;

function initial(name: string): string {
  return (name.trim().slice(0, 1) || '?').toUpperCase();
}

/** Iniciales apiladas del grupo (hasta `max`; el resto, «+N»). */
export function TripAvatars({ people, userId, max = 4 }: { people: Person[]; userId: string; max?: number }) {
  const tones = tripTones(people, userId);
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span className="flex shrink-0 items-center" aria-label={`${people.length} ${people.length === 1 ? 'participante' : 'participantes'}`}>
      {shown.map((person, index) => {
        const tone = tones.get(person.id);
        return (
          <span
            key={person.id}
            aria-hidden
            className={cn('grid h-[22px] w-[22px] place-items-center rounded-full text-[10px] font-semibold ring-2 ring-[var(--app-bg)]', index > 0 && '-ml-1', tone?.you ? 'text-[var(--app-bg)]' : 'text-[#1c1c1e]')}
            style={{ background: tone?.fill }}
          >
            {initial(person.name)}
          </span>
        );
      })}
      {rest > 0 && <span aria-hidden className="-ml-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-slate-200 px-1 text-[10px] font-semibold text-slate-600 ring-2 ring-[var(--app-bg)] dark:bg-white/15 dark:text-slate-200">+{rest}</span>}
    </span>
  );
}

/** Barra segmentada: cada tramo, proporcional a lo que esa persona ha pagado de verdad. */
export function TripBar({ people, userId, className }: { people: Person[]; userId: string; className?: string }) {
  const tones = tripTones(people, userId);
  const paying = people.filter((person) => paidOf(person) > CENT);
  const label = paying.length
    ? `Aportaciones: ${paying.map((person) => `${person.id === userId ? 'tú' : person.name} ${formatEur(paidOf(person))}`).join(', ')}`
    : 'Todavía nadie ha pagado nada';
  return (
    <span role="img" aria-label={label} className={cn('flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full', paying.length === 0 && 'bg-slate-200/80 dark:bg-white/10', className)}>
      {paying.map((person) => (
        <span
          key={person.id}
          className="trip-seg block h-full min-w-[4px] first:rounded-l-full last:rounded-r-full"
          style={{ flexGrow: paidOf(person), flexBasis: 0, background: tones.get(person.id)?.fill }}
        />
      ))}
    </span>
  );
}

/** Leyenda breve bajo la barra (listado): quién ha pagado cuánto. */
export function TripLegend({ people, userId, max = 4 }: { people: Person[]; userId: string; max?: number }) {
  const tones = tripTones(people, userId);
  // Con grupos grandes: tú y quienes más han pagado. El color de cada uno no cambia por salir o no en la leyenda.
  const { shown, rest } = legendPeople(people, userId, max);
  return (
    <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
      {shown.map((person) => (
        <span key={person.id} className="inline-flex min-w-0 items-center gap-1.5">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: tones.get(person.id)?.fill }} />
          <span className="max-w-[7rem] truncate">{person.id === userId ? 'Tú' : person.name}</span>
          <span className="tabular-nums text-slate-400 dark:text-slate-500">{formatEur(paidOf(person))}</span>
        </span>
      ))}
      {rest > 0 && <span className="text-slate-400">+{rest} más</span>}
    </span>
  );
}

/**
 * Tabla del detalle: Participante · Pagado · Saldo, con lo que le toca a cada uno debajo del nombre.
 * El saldo positivo es dinero a recibir; el negativo, a pagar; en cero, en paz.
 */
export function TripTable({ people, userId, onPerson, pending }: { people: Person[]; userId: string; onPerson?: (id: string) => void; /** En liquidación o completado: lo que falta por pagar a cada uno (pagos del servidor sin confirmar). */ pending?: Map<string, number> }) {
  const tones = tripTones(people, userId);
  const anyPot = people.some((person) => (person.contributed || 0) > CENT);
  return (
    <div role="table" aria-label="Aportaciones y saldos" className="mt-4">
      <div role="row" className="grid grid-cols-[minmax(0,1fr)_auto_5.25rem] gap-x-2 px-1 pb-1.5 text-[11px] font-semibold text-slate-400 min-[360px]:grid-cols-[minmax(0,1fr)_auto_5.75rem] min-[360px]:gap-x-3">
        <span role="columnheader">Participante</span>
        <span role="columnheader" className="text-right">Pagado</span>
        <span role="columnheader" className="text-right">{pending ? 'Pendiente' : 'Saldo'}</span>
      </div>
      <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
        {people.map((person) => {
          const tone = tones.get(person.id);
          // En curso, el saldo del reparto. En liquidación, solo lo que queda por pagar: lo ya confirmado no cuenta.
          const value = pending ? pending.get(person.id) || 0 : person.net;
          const credit = value > CENT;
          const debt = value < -CENT;
          const rest = pending && Math.abs(person.net) > CENT ? 'Liquidado' : 'En paz';
          const Row = onPerson ? 'button' : 'div';
          return (
            <Row
              key={person.id}
              role="row"
              {...(onPerson ? { type: 'button' as const, onClick: () => onPerson(person.id) } : {})}
              className={cn('grid w-full grid-cols-[minmax(0,1fr)_auto_5.25rem] items-center gap-x-2 px-1 py-2.5 text-left min-[360px]:grid-cols-[minmax(0,1fr)_auto_5.75rem] min-[360px]:gap-x-3', onPerson && 'rounded-xl transition-colors active:bg-slate-50 dark:active:bg-white/[0.04]')}
            >
              <span role="cell" className="flex min-w-0 items-center gap-2.5">
                <span aria-hidden className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold', tone?.you ? 'text-[var(--app-bg)]' : 'text-[#1c1c1e]')} style={{ background: tone?.fill }}>
                  {initial(person.name)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold">{person.id === userId ? 'Tú' : person.name}</span>
                  <span className="block truncate text-[11px] font-medium text-slate-400">
                    Le toca {formatEur(person.share)}{anyPot && (person.contributed || 0) > CENT ? ` · ${formatEur(person.contributed)} al bote` : ''}
                  </span>
                </span>
              </span>
              <span role="cell" className="text-right text-[13px] font-medium tabular-nums text-slate-700 min-[360px]:text-[14px] dark:text-slate-200">{formatEur(paidOf(person))}</span>
              <span role="cell" className={cn('text-right text-[13px] font-semibold tabular-nums min-[360px]:text-[14px]', credit ? 'text-[#12a56c] dark:text-[#3ddc97]' : debt ? 'text-[#d6323c] dark:text-[#ff6b72]' : 'text-slate-400')}>
                {credit || debt ? signedEur(value, formatEur) : rest}
              </span>
            </Row>
          );
        })}
      </div>
    </div>
  );
}
