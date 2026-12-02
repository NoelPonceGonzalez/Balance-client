import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountingDefault, dayCount, localDay, monthOf, overlapLevel, periodLabel, periodProblem, periodTag, readPeriod, recentTemplates, shiftPeriod, templatePeriod, weekOf } from './quick-entry.ts';

test('semana de lunes a domingo y mes completo', () => {
  assert.deepEqual(weekOf('2026-12-02'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(weekOf('2026-11-30'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(weekOf('2026-12-06'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(monthOf('2028-02-10'), { kind: 'month', from: '2028-02-01', to: '2028-02-29' });
  assert.equal(dayCount(weekOf('2026-03-29')), 7);
});

test('mover el periodo hacia atrás y hacia delante', () => {
  assert.deepEqual(shiftPeriod(weekOf('2026-12-02'), -1), { kind: 'week', from: '2026-11-23', to: '2026-11-29' });
  assert.deepEqual(shiftPeriod(monthOf('2026-01-15'), -1), { kind: 'month', from: '2025-12-01', to: '2025-12-31' });
  assert.deepEqual(shiftPeriod(monthOf('2026-12-15'), 1), { kind: 'month', from: '2027-01-01', to: '2027-01-31' });
  assert.deepEqual(shiftPeriod({ kind: 'custom', from: '2026-11-01', to: '2026-11-10' }, 1), { kind: 'custom', from: '2026-11-11', to: '2026-11-20' });
});

test('las reglas del periodo son las del servidor', () => {
  assert.equal(periodProblem(weekOf('2026-12-02'), '2026-12-02'), null);
  assert.match(periodProblem({ kind: 'week', from: '2026-11-30', to: '2026-12-05' }, '2026-12-02')!, /7 días/);
  assert.match(periodProblem({ kind: 'month', from: '2026-11-02', to: '2026-11-30' }, '2026-11-30')!, /día 1/);
  assert.match(periodProblem({ kind: 'custom', from: '2025-01-01', to: '2026-12-31' }, '2026-12-31')!, /un año/);
  assert.match(periodProblem({ kind: 'custom', from: '2026-12-05', to: '2026-12-01' }, '2026-12-05')!, /empezar antes/);
  assert.match(periodProblem(weekOf('2026-12-02'), '2026-11-29')!, /anterior/);
  assert.equal(periodProblem(weekOf('2026-12-02'), '2027-01-15'), null);
});

test('fecha contable por defecto', () => {
  const week = weekOf('2026-12-02');
  assert.equal(accountingDefault(week, '2026-12-02'), '2026-12-02');
  assert.equal(accountingDefault(week, '2026-12-20'), '2026-12-06');
  assert.equal(accountingDefault(week, '2026-11-01'), '2026-11-30');
});

test('etiquetas en español', () => {
  assert.equal(periodLabel(weekOf('2026-11-25'), '2026-12-02'), 'Semana del 23 al 29 nov');
  assert.equal(periodLabel(weekOf('2026-12-02'), '2026-12-02'), 'Semana del 30 nov al 6 dic');
  assert.equal(periodLabel(monthOf('2026-11-10')), 'Noviembre de 2026');
  assert.equal(periodLabel({ kind: 'custom', from: '2026-11-03', to: '2026-11-15' }, '2026-12-02'), 'Del 3 al 15 nov');
  assert.equal(periodTag(weekOf('2026-11-25')), 'Semana 23–29 nov');
  assert.equal(periodTag(monthOf('2026-11-10')), 'Mes de noviembre');
  assert.equal(localDay(new Date(2026, 11, 2, 0, 30)), '2026-12-02');
});

test('readPeriod solo acepta la forma completa', () => {
  assert.deepEqual(readPeriod({ kind: 'week', from: '2026-11-30', to: '2026-12-06' }), { kind: 'week', from: '2026-11-30', to: '2026-12-06' });
  assert.equal(readPeriod(null), null);
  assert.equal(readPeriod({ kind: 'year', from: 'a', to: 'b' }), null);
  assert.equal(readPeriod({ kind: 'week', from: '2026-11-30' }), null);
});

test('Repetir: últimos agrupados distintos, sin sueltos ni otros tipos', () => {
  const week = { kind: 'week', from: '2026-11-23', to: '2026-11-29' };
  const rows = [
    { _id: 'a', type: 'expense', amount: 80, date: '2026-11-29', category: 'Alimentación', description: 'Compra de la semana', accountId: 'acc', period: week },
    { _id: 'b', type: 'expense', amount: 75, date: '2026-11-22', category: 'alimentación ', description: 'compra de la semana', accountId: 'acc', period: { kind: 'week', from: '2026-11-16', to: '2026-11-22' } },
    { _id: 'c', type: 'expense', amount: 12, date: '2026-11-28', category: 'Alimentación', description: 'Pan', accountId: 'acc' },
    { _id: 'd', type: 'transfer', amount: 50, date: '2026-11-28', accountId: 'acc', period: week },
    { _id: 'e', type: 'income', amount: 300, date: '2026-11-30', category: 'Otros', description: '', accountId: 'acc', period: { kind: 'month', from: '2026-11-01', to: '2026-11-30' } },
  ];
  const list = recentTemplates(rows);
  assert.deepEqual(list.map((item) => item.id), ['repetir:e', 'repetir:a']);
  assert.equal(list[1].amount, '80');
  assert.equal(list[0].label, 'Otros');
});

test('una plantilla abre el periodo actual; una a medida, el siguiente al de origen', () => {
  assert.deepEqual(templatePeriod({ id: 'x', label: 'x', type: 'expense', category: '', description: '', period: 'week' }, '2026-12-02'), weekOf('2026-12-02'));
  assert.equal(templatePeriod({ id: 'x', label: 'x', type: 'expense', category: '', description: '', period: null }, '2026-12-02'), null);
  assert.deepEqual(
    templatePeriod({ id: 'x', label: 'x', type: 'expense', category: '', description: '', period: 'custom', source: { kind: 'custom', from: '2026-11-01', to: '2026-11-10' } }, '2026-12-02'),
    { kind: 'custom', from: '2026-11-11', to: '2026-11-20' },
  );
});

test('nivel de solape', () => {
  const none = { grouped: [], single: { count: 0, total: 0, items: [] } };
  assert.equal(overlapLevel(null), 'none');
  assert.equal(overlapLevel(none), 'none');
  assert.equal(overlapLevel({ ...none, single: { count: 2, total: 30, items: [] } }), 'singles');
  assert.equal(overlapLevel({ ...none, grouped: [{ id: 'a', date: '2026-11-29', amount: 80, currency: 'EUR', description: '', period: null }] }), 'grouped');
});
