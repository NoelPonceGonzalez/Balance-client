import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustmentDirection, outTypeFor, verbFromType } from './verbs.ts';
import { idempotentWrite } from './idempotency.ts';

test('B020: una comisión editada sigue siendo comisión; un gasto sigue siendo gasto', () => {
  assert.equal(verbFromType('fee'), 'out');
  assert.equal(outTypeFor(true, 'fee'), 'fee');
  assert.equal(outTypeFor(true, 'expense'), 'expense');
  assert.equal(outTypeFor(false, 'fee'), 'expense', 'un alta nueva con «Salió» es un gasto, como siempre');
});

test('B020: un ajuste editado conserva su sentido; uno nuevo lo toma de la diferencia', () => {
  assert.equal(adjustmentDirection(true, 'out', 40), 'out');
  assert.equal(adjustmentDirection(true, 'in', 40), 'in');
  assert.equal(adjustmentDirection(true, undefined, 40), 'in', 'sin sentido guardado se trata como antes');
  assert.equal(adjustmentDirection(false, 'out', 40), 'in');
  assert.equal(adjustmentDirection(false, undefined, -12), 'out');
});

test('B020: el cambio atómico es una escritura idempotente (se reintenta con la misma clave)', () => {
  assert.equal(idempotentWrite('POST', '/api/movements/swap'), true);
  assert.equal(idempotentWrite('PATCH', '/api/movements/swap'), false);
});
