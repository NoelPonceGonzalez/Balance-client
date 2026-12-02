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
  line: string;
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

  if (phase === 'done') return { line: 'Todo liquidado', tone: 'done', extra, debts };

  const open = debts.filter((row) => row.status !== 'confirmed');
  const paying = open.filter((row) => row.direction === 'pay');
  const getting = open.filter((row) => row.direction === 'receive');
  const sum = (rows: TripDebt[]) => rows.reduce((total, row) => total + row.amount, 0);

  if (phase === 'settling') {
    const toConfirm = getting.filter((row) => row.status === 'reported');
    if (toConfirm.length) extra.push(`${toConfirm.length} ${plural(toConfirm.length, 'pago por confirmar', 'pagos por confirmar')}`);
    const reported = paying.filter((row) => row.status === 'reported');
    if (reported.length) extra.push(`${reported.length} ${plural(reported.length, 'pago indicado, falta que lo confirmen', 'pagos indicados, falta que los confirmen')}`);
    if (!open.length) return { line: debts.length ? 'Tu parte está liquidada' : 'En liquidación', tone: debts.length ? 'done' : 'muted', extra, debts };
  }

  if (paying.length === 1) return { line: `Debes ${formatEur(paying[0].amount)} a ${paying[0].otherName}`, tone: 'debt', extra, debts };
  if (paying.length > 1) return { line: `Debes ${formatEur(sum(paying))} a ${paying.length} personas`, tone: 'debt', extra, debts };
  if (getting.length === 1) return { line: `${getting[0].otherName} te debe ${formatEur(getting[0].amount)}`, tone: 'credit', extra, debts };
  if (getting.length > 1) return { line: `Te deben ${formatEur(sum(getting))}`, tone: 'credit', extra, debts };

  const me = (split?.people || []).find((person) => person.id === userId);
  if (me && me.net < -CENT) return { line: `Debes ${formatEur(-me.net)}`, tone: 'debt', extra, debts };
  if (me && me.net > CENT) return { line: `Te deben ${formatEur(me.net)}`, tone: 'credit', extra, debts };
  return { line: (split?.totalSpent || 0) > 0 ? 'Estás en paz' : 'Sin gastos todavía', tone: 'even', extra, debts };
}
