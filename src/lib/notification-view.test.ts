import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupNotices, noticeView, timeGroup } from './notification-view.ts';

const n = (quoteKey: string | null, direction: 'up' | 'down' | 'due' = 'up', title = 'x') => ({ quoteKey, direction, title });

test('las categorías salen solo de los prefijos que ya escribe el motor', () => {
  assert.equal(noticeView(n('event:filed:1')).label, 'Mercado');
  assert.equal(noticeView(n('move:yahoo:AAPL:2026-12-02:up')).label, 'Inversiones');
  assert.equal(noticeView(n('skin:abc:1')).label, 'Alertas personales');
  assert.equal(noticeView(n('tracked:abc:1')).detail, 'Anuncio');
  assert.equal(noticeView(n('listing:w:1', 'down')).label, 'Alertas personales');
  assert.equal(noticeView(n('plan-due:p:expense:e', 'due')).label, 'Planes');
  assert.equal(noticeView(n('smart:budget-over:b1:2026-12', 'due')).label, 'Inteligencia');
  assert.equal(noticeView(n('smart:budget-over:b1:2026-12', 'due')).tone, 'neutral');
  assert.equal(noticeView(n('plan-auto:p:savings:2026-12-01', 'up')).label, 'Planes');
  assert.equal(noticeView(n('plan-inv:p:day:b:1', 'down')).label, 'Planes');
  assert.equal(noticeView(n('reparto:p', 'due')).label, 'Gastos compartidos');
  assert.equal(noticeView(n('trip-remind:p:r:1:24', 'due')).label, 'Gastos compartidos');
  assert.equal(noticeView(n(null, 'down', 'Orden límite ejecutada')).label, 'Órdenes internas');
  assert.equal(noticeView(n('yahoo:AAPL', 'down')).label, 'Mercado');
});

test('el color de precio solo aparece donde hay un precio que sube o baja', () => {
  assert.equal(noticeView(n('yahoo:AAPL', 'down')).tone, 'down');
  assert.equal(noticeView(n('move:x', 'up')).tone, 'up');
  // Un plan «hecho» llega con up/down de entrada/salida, no es una cotización.
  assert.equal(noticeView(n('plan-auto:p:x', 'up')).tone, 'neutral');
  assert.equal(noticeView(n('reparto:p', 'due')).tone, 'neutral');
  assert.equal(noticeView(n(null, 'down', 'Orden límite ejecutada')).tone, 'neutral');
});

test('agrupación temporal por días de calendario', () => {
  const now = new Date(2026, 11, 2, 9, 0);
  assert.equal(timeGroup(new Date(2026, 11, 2, 0, 5).toISOString(), now), 'today');
  assert.equal(timeGroup(new Date(2026, 11, 1, 23, 59).toISOString(), now), 'yesterday');
  assert.equal(timeGroup(new Date(2026, 10, 26, 12).toISOString(), now), 'week');
  assert.equal(timeGroup(new Date(2026, 10, 20, 12).toISOString(), now), 'older');
  assert.equal(timeGroup('no-es-fecha', now), 'older');
  assert.equal(timeGroup(new Date(2026, 11, 3).toISOString(), now), 'today');
});

test('groupNotices ordena, agrupa y no pierde avisos', () => {
  const now = new Date(2026, 11, 2, 9, 0);
  const items = [
    { id: 'a', createdAt: new Date(2026, 10, 1).toISOString() },
    { id: 'b', createdAt: new Date(2026, 11, 2, 8).toISOString() },
    { id: 'c', createdAt: new Date(2026, 11, 1, 8).toISOString() },
    { id: 'd', createdAt: new Date(2026, 11, 2, 7).toISOString() },
  ];
  const groups = groupNotices(items, now);
  assert.deepEqual(groups.map((g) => g.label), ['Hoy', 'Ayer', 'Anteriores']);
  assert.deepEqual(groups[0].items.map((i) => i.id), ['b', 'd']);
  assert.equal(groups.reduce((sum, g) => sum + g.items.length, 0), items.length);
  assert.deepEqual(groupNotices([], now), []);
});
