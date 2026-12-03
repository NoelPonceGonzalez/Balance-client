import assert from 'node:assert/strict';
import { test } from 'node:test';
import { myDebts, tripStatus } from './trip-status.ts';
import type { PlanRow, TripSplit } from './types.ts';

const members = [
  { userId: 'ana', name: 'Ana', color: '#111', contributed: 0 },
  { userId: 'marta', name: 'Marta', color: '#222', contributed: 0 },
  { userId: 'luis', name: 'Luis', color: '#333', contributed: 0 },
];
const person = (id: string, name: string, net: number) => ({ id, name, color: '#000', contributed: 0, spent: 0, share: 0, net });
const plan = (extra: Partial<PlanRow> = {}) => ({ _id: 'p', name: 'Viaje', kind: 'gastos', members, tripExpenses: [], settlements: [], ...extra }) as unknown as PlanRow;
const split = (people: ReturnType<typeof person>[], transfers: TripSplit['transfers'], totalSpent = 120): TripSplit => ({ totalSpent, people, transfers });
const nb = (text: string) => text.replace(/ /g, ' ');

test('en curso: el titular es el agregado y el nombre va aparte (importes del servidor)', () => {
  const s = split([person('ana', 'Ana', -42.5), person('marta', 'Marta', 42.5)], [{ fromId: 'ana', from: 'Ana', toId: 'marta', to: 'Marta', amount: 42.5 }]);
  const status = tripStatus(plan(), s, 'ana');
  assert.equal(nb(status.line), 'Debes 42,50 €');
  assert.equal(status.detail, 'A Marta');
  assert.equal(status.tone, 'debt');
  assert.equal(nb(tripStatus(plan(), s, 'marta').line), 'Te deben 42,50 €');
  assert.equal(tripStatus(plan(), s, 'marta').detail, 'De Ana');
});

test('varios participantes: te deben varios, se suma; si no participas en ninguna deuda, en paz', () => {
  const s = split(
    [person('ana', 'Ana', 85), person('marta', 'Marta', -40), person('luis', 'Luis', -45)],
    [{ fromId: 'marta', from: 'Marta', toId: 'ana', to: 'Ana', amount: 40 }, { fromId: 'luis', from: 'Luis', toId: 'ana', to: 'Ana', amount: 45 }],
  );
  assert.equal(nb(tripStatus(plan(), s, 'ana').line), 'Te deben 85,00 €');
  assert.equal(nb(tripStatus(plan(), s, 'ana').detail), 'De Marta 40,00 € · Luis 45,00 €');
  assert.equal(tripStatus(plan(), s, 'ana').tone, 'credit');
  assert.equal(nb(tripStatus(plan(), s, 'luis').line), 'Debes 45,00 €');
  assert.equal(tripStatus(plan(), s, 'luis').detail, 'A Ana');
  const even = split([person('ana', 'Ana', 0), person('marta', 'Marta', 0)], []);
  assert.equal(tripStatus(plan(), even, 'ana').line, 'Estás en paz');
  assert.equal(tripStatus(plan(), split([], [], 0), 'ana').line, 'Sin gastos todavía');
});

test('gastos con tique pendientes de aceptar: solo cuentan los que pagaste tú', () => {
  const expenses = [
    { name: 'Hotel', amount: 80, paidBy: 'ana', date: '2026-12-01', charge: 'pending' },
    { name: 'Tren', amount: 30, paidBy: 'ana', date: '2026-12-01', charge: 'pending' },
    { name: 'Cena', amount: 40, paidBy: 'marta', date: '2026-12-01', charge: 'pending' },
    { name: 'Taxi', amount: 12, paidBy: 'ana', date: '2026-12-01', charge: 'done' },
  ] as PlanRow['tripExpenses'];
  assert.deepEqual(tripStatus(plan({ tripExpenses: expenses }), split([], []), 'ana').extra, ['2 gastos pendientes de aceptar']);
  assert.deepEqual(tripStatus(plan({ tripExpenses: expenses }), split([], []), 'marta').extra, ['1 gasto pendiente de aceptar']);
});

test('liquidación: manda lo pactado (settlements), con pagos indicados, rechazados y confirmados', () => {
  const settling = plan({
    tripStatus: 'settling',
    settlements: [
      { fromId: 'marta', toId: 'ana', amount: 20, status: 'awaiting_confirmation' },
      { fromId: 'luis', toId: 'ana', amount: 15, status: 'disputed' },
      { fromId: 'ana', toId: 'marta', amount: 5, status: 'confirmed' },
    ],
  });
  const ana = tripStatus(settling, undefined, 'ana');
  assert.equal(nb(ana.line), 'Te deben 35,00 €');
  assert.deepEqual(ana.extra, ['1 pago por confirmar']);
  assert.deepEqual(myDebts(settling, undefined, 'ana').map((row) => [row.direction, row.otherName, row.status]), [['receive', 'Marta', 'reported'], ['receive', 'Luis', 'disputed'], ['pay', 'Marta', 'confirmed']]);
  const marta = tripStatus(settling, undefined, 'marta');
  assert.equal(nb(marta.line), 'Debes 20,00 €');
  assert.equal(marta.detail, 'A Ana');
  assert.deepEqual(marta.extra, ['1 pago indicado, falta que lo confirmen']);
  const paid = plan({ tripStatus: 'settling', settlements: [{ fromId: 'ana', toId: 'marta', amount: 5, status: 'confirmed' }, { fromId: 'luis', toId: 'marta', amount: 9, status: 'pending' }] });
  assert.equal(tripStatus(paid, undefined, 'ana').line, 'Tu parte está liquidada');
  assert.equal(tripStatus(paid, undefined, 'ana').tone, 'done');
});

test('reparto cerrado: todo liquidado; sin usuario no se atribuye ninguna deuda', () => {
  assert.equal(tripStatus(plan({ tripStatus: 'done' }), undefined, 'ana').line, 'Todo liquidado');
  assert.deepEqual(myDebts(plan(), split([], [{ fromId: 'ana', from: 'Ana', toId: 'marta', to: 'Marta', amount: 3 }]), ''), []);
});

test('M06.5.B: grupo grande, saldo neto sin pagos y deudas en los dos sentidos', () => {
  const many = split(
    [person('ana', 'Ana', 1300), person('b', 'Bea', -400), person('c', 'Carlos', -500), person('d', 'Dani', -400)],
    [{ fromId: 'b', from: 'Bea', toId: 'ana', to: 'Ana', amount: 400 }, { fromId: 'c', from: 'Carlos', toId: 'ana', to: 'Ana', amount: 500 }, { fromId: 'd', from: 'Dani', toId: 'ana', to: 'Ana', amount: 400 }],
  );
  const ana = tripStatus(plan(), many, 'ana');
  assert.equal(nb(ana.line), 'Te deben 1.300,00 €');
  assert.equal(nb(ana.detail), 'De Bea 400,00 € · Carlos 500,00 € y 1 más');
  // Solo saldo neto (sin pagos calculados): se nombra como saldo, no como deuda con nadie.
  const net = tripStatus(plan(), split([person('ana', 'Ana', 30), person('marta', 'Marta', -30)], []), 'ana');
  assert.equal(nb(net.line), 'Saldo a favor: 30,00 €');
  assert.equal(net.detail, '');
  assert.equal(nb(tripStatus(plan(), split([person('ana', 'Ana', 30), person('marta', 'Marta', -30)], []), 'marta').line), 'Saldo en contra: 30,00 €');
  // Liquidación parcial: debes a una y otra te debe; el titular no las compensa.
  const both = plan({ tripStatus: 'settling', settlements: [{ fromId: 'ana', toId: 'marta', amount: 20, status: 'pending' }, { fromId: 'luis', toId: 'ana', amount: 8, status: 'pending' }, { fromId: 'ana', toId: 'luis', amount: 3, status: 'confirmed' }] });
  const mixed = tripStatus(both, undefined, 'ana');
  assert.equal(nb(mixed.line), 'Debes 20,00 €');
  assert.equal(nb(mixed.detail), 'A Marta · Te deben 8,00 €');
});
