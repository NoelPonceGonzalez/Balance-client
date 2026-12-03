import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestKey, wantsSuggestion } from './category-suggest.ts';

test('solo se pide sugerencia con concepto reconocible y sin categoría puesta', () => {
  assert.equal(wantsSuggestion('Mercadona', ''), true);
  assert.equal(wantsSuggestion('Mercadona', 'Supermercado'), false, 'la elección del usuario manda');
  assert.equal(wantsSuggestion('12/11 *4521', ''), false);
  assert.equal(wantsSuggestion('ab', ''), false);
});

test('la clave de memoria separa sentido, significado e importe redondeado', () => {
  const base = { description: ' Netflix ', direction: 'out' as const };
  assert.equal(suggestKey(base), suggestKey({ description: 'netflix', direction: 'out' }));
  assert.notEqual(suggestKey(base), suggestKey({ ...base, direction: 'in' }));
  assert.notEqual(suggestKey(base), suggestKey({ ...base, kind: 'refund' }));
  assert.notEqual(suggestKey({ ...base, amount: 12.99 }), suggestKey({ ...base, amount: 99 }));
});
