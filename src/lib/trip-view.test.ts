import test from 'node:test';
import assert from 'node:assert/strict';
import { legendPeople, paidOf, pendingByPerson, signedEur, tripTones } from './trip-view.ts';

const eur = (v: number) => `${v.toFixed(2).replace('.', ',')} €`;
// Referencia aprobada (sintética): 1.240 € entre cuatro, 310 € por persona.
const italy = [
  { id: 'yo', spent: 460, contributed: 0, share: 310, net: 150 },
  { id: 'marcos', spent: 340, contributed: 0, share: 310, net: 30 },
  { id: 'lucia', spent: 280, contributed: 0, share: 310, net: -30 },
  { id: 'pablo', spent: 160, contributed: 0, share: 310, net: -150 },
];

test('referencia: lo pagado suma el total y los saldos, cero; pagado y saldo son cosas distintas', () => {
  assert.equal(italy.reduce((sum, p) => sum + paidOf(p), 0), 1240);
  assert.equal(italy.reduce((sum, p) => sum + p.net, 0), 0);
  assert.deepEqual(italy.map((p) => signedEur(p.net, eur)), ['+150,00 €', '+30,00 €', '−30,00 €', '−150,00 €']);
  // Lucía ha pagado 280 € y aun así debe 30 €: pagar no es lo mismo que estar en paz.
  assert.ok(paidOf(italy[2]) > 0 && italy[2].net < 0);
});

test('lo pagado incluye lo puesto en el bote; el saldo se toma del servidor tal cual', () => {
  assert.equal(paidOf({ spent: 100, contributed: 50 }), 150);
  assert.equal(paidOf({ spent: 0, contributed: 0 }), 0);
  assert.equal(signedEur(0.004, eur), '0,00 €');
  assert.equal(signedEur(-0.004, eur), '0,00 €');
});

test('el color de cada persona es estable: no depende de quién paga más ni del orden de importes', () => {
  const a = tripTones(italy, 'yo');
  const b = tripTones(italy.map((p) => ({ ...p, spent: 1000 - p.spent })), 'yo');
  for (const p of italy) assert.equal(a.get(p.id)!.fill, b.get(p.id)!.fill);
  assert.deepEqual(a.get('yo'), { fill: 'var(--trip-you)', you: true });
  assert.equal(a.get('marcos')!.fill, 'var(--trip-1)');
  // Visto por Marcos, él es la tinta y los demás siguen teniendo un tono cada uno.
  const m = tripTones(italy, 'marcos');
  assert.equal(m.get('marcos')!.you, true);
  assert.equal(new Set([...m.values()].map((t) => t.fill)).size, 4);
  // Grupos grandes: se repiten tonos a partir del octavo, nunca falta uno.
  const big = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}` }));
  assert.equal([...tripTones(big, 'p0').values()].every((t) => t.fill.startsWith('var(--trip-')), true);
});

test('leyenda: con grupos grandes salen tú y quienes más han pagado, y se dice cuántos faltan', () => {
  assert.deepEqual(legendPeople(italy, 'yo', 4).shown.map((p) => p.id), ['yo', 'marcos', 'lucia', 'pablo']);
  const big = [{ id: 'yo', spent: 0, contributed: 0, share: 1, net: -1 }, ...[5, 90, 0, 40, 70].map((spent, i) => ({ id: `p${i}`, spent, contributed: 0, share: 1, net: 0 }))];
  const { shown, rest } = legendPeople(big, 'yo', 4);
  assert.deepEqual(shown.map((p) => p.id), ['yo', 'p1', 'p4', 'p3']);
  assert.equal(rest, 2);
});

test('M06.5.B: en liquidación, lo pendiente de cada uno sale de los pagos sin confirmar del servidor', () => {
  const pending = pendingByPerson([
    { fromId: 'ana', toId: 'yo', amount: 230, status: 'confirmed' },
    { fromId: 'leo', toId: 'yo', amount: 230, status: 'awaiting_confirmation' },
    { fromId: 'marcos', toId: 'yo', amount: 210.1, status: 'pending' },
    { fromId: 'marcos', toId: 'nora', amount: 20.2, status: 'disputed' },
  ]);
  assert.equal(pending.get('yo'), 440.1);
  assert.equal(pending.get('ana'), undefined, 'lo confirmado ya no está pendiente');
  assert.equal(pending.get('leo'), -230);
  assert.equal(pending.get('marcos'), -230.3);
  assert.equal(pending.get('nora'), 20.2);
  assert.equal([...pending.values()].reduce((a, b) => a + Math.round(b * 100), 0), 0, 'lo pendiente cuadra a cero');
  assert.equal(pendingByPerson(undefined).size, 0);
});
