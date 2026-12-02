import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetHint, categoryKey, monthName, pickable, rootOf, shiftMonth, type CategoryRow } from './finance-view.ts';

const cats: CategoryRow[] = [
  { name: 'Alimentación', parent: null, kind: 'expense', archived: false },
  { name: 'Supermercado', parent: 'Alimentación', kind: 'expense', archived: false },
  { name: 'Restaurantes', parent: 'Alimentación', kind: 'expense', archived: true },
  { name: 'Nómina', parent: null, kind: 'income', archived: false },
  { name: 'Otros', parent: null, kind: 'both', archived: false },
];

test('claves y meses', () => {
  assert.equal(categoryKey(' Alimentación  Fresca '), 'alimentacion fresca');
  assert.equal(monthName('2026-11'), 'Noviembre de 2026');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
});

test('categorías que se ofrecen: activas y del tipo', () => {
  assert.deepEqual(pickable(cats, 'expense'), ['Alimentación', 'Supermercado', 'Otros']);
  assert.deepEqual(pickable(cats, 'income'), ['Nómina', 'Otros']);
  assert.equal(rootOf('supermercado', cats), 'Alimentación');
  assert.equal(rootOf('Gimnasio', cats), 'Gimnasio');
});

test('el presupuesto de la madre cubre la subcategoría y se ve lo que quedaría', () => {
  const budgets = [{ id: 'b', category: 'Alimentación', amount: 300, spent: 250, remaining: 50, used: 250 / 300, over: false, overBy: 0 }];
  const hint = budgetHint('Supermercado', budgets, cats, 80);
  assert.equal(hint?.budget.id, 'b');
  assert.equal(hint?.after, -30);
  assert.equal(budgetHint('Ocio', budgets, cats, 10), null);
  assert.equal(budgetHint('', budgets, cats, 10), null);
});
