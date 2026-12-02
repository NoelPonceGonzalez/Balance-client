import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSplit, partsFrom } from './together-view.ts';

test('comprobación local del reparto por importes y porcentajes', () => {
  assert.equal(checkSplit('equal', 10, {}).ok, true);
  assert.deepEqual(checkSplit('amounts', 90, { a: '50', b: '40' }), { ok: true, sum: 90, text: 'Las partes suman el gasto.', values: { a: 50, b: 40 } });
  assert.equal(checkSplit('amounts', 90, { a: '50', b: '39,99' }).text, 'Las partes suman 89.99 € de 90.00 €.');
  assert.equal(checkSplit('percent', 90, { a: '33,33', b: '33.33', c: '33.34' }).ok, true);
  assert.equal(checkSplit('percent', 90, { a: '50' }).ok, false);
  assert.equal(checkSplit('amounts', 90, { a: '-1' }).ok, false);
  assert.equal(checkSplit('amounts', 90, { a: '' }).ok, false);
});

test('partes guardadas para editar', () => {
  assert.deepEqual(partsFrom('percent', [{ userId: 'a', amount: 3.33, percent: 33.33 }]), { a: '33.33' });
  assert.deepEqual(partsFrom('amounts', [{ userId: 'a', amount: 50 }]), { a: '50' });
  assert.deepEqual(partsFrom('equal', [{ userId: 'a', amount: 50 }]), {});
});
