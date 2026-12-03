/**
 * F.4.A — Situación de cada persona en un reparto, para el listado y el detalle. No calcula repartos: lee lo que ya
 * calcula el servidor (`split.people`, `split.transfers` con el reparto en curso; `settlements` en la liquidación).
 * Es solo información: no mueve dinero ni cambia el patrimonio.
 */
import type { PlanRow, TripSplit } from './types';
import { formatEur } from './format';

export type TripTone = 'debt' | 'credit' | 'even' | 'done' | 'muted';

export interface TripDebt {
  /** `pay`: le debes a otra persona; `receive`: te debe a ti. */
  direction: 'pay' | 'receive';
  otherId: string;
  otherName: string;
  amount: number;
  /** En curso: `open`. En liquidación: el estado del pago. */
  status: 'open' | 'reported' | 'confirmed' | 'disputed';
}

export interface TripStatus {
  /** Resumen agregado de tus obligaciones abiertas: «Te deben 150,00 €», «Debes 42,50 €». */
  line: string;
  /** Con quién, como información complementaria: «Pablo 150,00 €», «A Marta 42,50 €». Vacío si no hay nombres. */
  detail: string;
  tone: TripTone;
  /** Avisos breves que piden algo (gastos por aceptar, pagos por confirmar). */
  extra: string[];
  debts: TripDebt[];
}

const CENT = 0.005;

function phaseOf(plan: PlanRow): 'active' | 'settling' | 'done' {
  return plan.tripStatus === 'settling' || plan.tripStatus === 'done' ? plan.tripStatus : 'active';
}

function namesOf(plan: PlanRow, split?: TripSplit): Map<string, string> {
  const names = new Map<string, string>();
  for (const member of plan.members || []) names.set(String(member.userId), member.name);
  for (const person of split?.people || []) names.set(person.id, person.name);
  return names;
}

/** Lo que debes y te deben en este reparto (solo lo tuyo). */
export function myDebts(plan: PlanRow, split: TripSplit | undefined, userId: string): TripDebt[] {
  if (!userId) return [];
  const names = namesOf(plan, split);
  const nameOf = (id: string) => names.get(id) || 'Alguien';
  if (phaseOf(plan) === 'active') {
    return (split?.transfers || [])
      .filter((row) => row.amount > CENT && (row.fromId === userId || row.toId === userId))
      .map((row) => {
        const pay = row.fromId === userId;
        const otherId = pay ? row.toId : row.fromId;
        return { direction: pay ? 'pay' : 'receive', otherId, otherName: (pay ? row.to : row.from) || nameOf(otherId), amount: row.amount, status: 'open' } satisfies TripDebt;
      });
  }
  return (plan.settlements || [])
    .filter((row) => row.amount > CENT && (String(row.fromId) === userId || String(row.toId) === userId))
    .map((row) => {
      const pay = String(row.fromId) === userId;
      const otherId = String(pay ? row.toId : row.fromId);
      const status: TripDebt['status'] = row.status === 'confirmed' ? 'confirmed' : row.status === 'awaiting_confirmation' ? 'reported' : row.status === 'disputed' ? 'disputed' : 'open';
      return { direction: pay ? 'pay' : 'receive', otherId, otherName: nameOf(otherId), amount: row.amount, status } satisfies TripDebt;
    });
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** Una línea discreta para el listado y los avisos que piden algo. */
export function tripStatus(plan: PlanRow, split: TripSplit | undefined, userId: string): TripStatus {
  const phase = phaseOf(plan);
  const debts = myDebts(plan, split, userId);
  const extra: string[] = [];
  const toAccept = (plan.tripExpenses || []).filter((row) => row.charge === 'pending' && String(row.paidBy) === userId).length;
  if (toAccept > 0) extra.push(`${toAccept} ${plural(toAccept, 'gasto pendiente de aceptar', 'gastos pendientes de aceptar')}`);

  if (phase === 'done') return { line: 'Todo liquidado', detail: '', tone: 'done', extra, debts };

  const open = debts.filter((row) => row.status !== 'confirmed');
  const paying = open.filter((row) => row.direction === 'pay');
  const getting = open.filter((row) => row.direction === 'receive');
  const sum = (rows: TripDebt[]) => rows.reduce((total, row) => total + row.amount, 0);

  if (phase === 'settling') {
    const toConfirm = getting.filter((row) => row.status === 'reported');
    if (toConfirm.length) extra.push(`${toConfirm.length} ${plural(toConfirm.length, 'pago por confirmar', 'pagos por confirmar')}`);
    const reported = paying.filter((row) => row.status === 'reported');
    if (reported.length) extra.push(`${reported.length} ${plural(reported.length, 'pago indicado, falta que lo confirmen', 'pagos indicados, falta que los confirmen')}`);
    if (!open.length) return { line: debts.length ? 'Tu parte está liquidada' : 'En liquidación', detail: '', tone: debts.length ? 'done' : 'muted', extra, debts };
  }

  // M06.5.B (2): el titular es el agregado de las obligaciones abiertas (pagos que ya calcula el servidor); los
  // nombres van aparte, como complemento. Sumar los pagos propios es presentarlos juntos, no recalcular el reparto.
  const who = (rows: TripDebt[], lead: string) => {
    if (rows.length === 1) return `${lead}${rows[0].otherName}`;
    const named = rows.slice(0, 2).map((row) => `${row.otherName} ${formatEur(row.amount)}`).join(' · ');
    return `${lead}${named}${rows.length > 2 ? ` y ${rows.length - 2} más` : ''}`;
  };
  if (paying.length) {
    const also = getting.length ? ` · Te deben ${formatEur(sum(getting))}` : '';
    return { line: `Debes ${formatEur(sum(paying))}`, detail: `${who(paying, 'A ')}${also}`, tone: 'debt', extra, debts };
  }
  if (getting.length) return { line: `Te deben ${formatEur(sum(getting))}`, detail: who(getting, 'De '), tone: 'credit', extra, debts };

  // Sin pagos calculados solo se conoce el saldo neto: se nombra como saldo, no como una deuda con alguien.
  const me = (split?.people || []).find((person) => person.id === userId);
  if (me && me.net < -CENT) return { line: `Saldo en contra: ${formatEur(-me.net)}`, detail: '', tone: 'debt', extra, debts };
  if (me && me.net > CENT) return { line: `Saldo a favor: ${formatEur(me.net)}`, detail: '', tone: 'credit', extra, debts };
  return { line: (split?.totalSpent || 0) > 0 ? 'Estás en paz' : 'Sin gastos todavía', detail: '', tone: 'even', extra, debts };
}
