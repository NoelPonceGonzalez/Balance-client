import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTaxReport, type TaxInput } from './tax-report.ts';
import { annualSummary, NORMATIVE_FLAGS, qualityReview, reportMeta, taxCsv } from './tax-review.ts';
import type { Pricer } from './tax-prices.ts';

const pricer = { get down() { return false; }, async prepare() {}, need() {}, async load() {}, get() { return 100; } } as Pricer;

// Datos sintéticos: dos compras de un ETF, una venta parcial que consume ambos lotes, una venta con pérdida y un dividendo con retención.
const input: TaxInput = {
  accounts: [{ _id: 'tr', name: 'Bróker', platform: 'Bróker', kind: 'broker', tracking: 'positions', currency: 'EUR', balance: 0, eurPerUnit: null, notes: '', publicAddress: '', archived: false }],
  holdings: [
    { _id: 'etf', accountId: 'tr', name: 'ETF Mundo', symbol: 'WRLD', assetClass: 'etf', currency: 'EUR', quantity: 5, unitMarketValue: 12, valuedAt: null, costBasis: 0, eurPerUnit: null, notes: '' },
    { _id: 'acc', accountId: 'tr', name: 'Acción', symbol: 'ACC', assetClass: 'stock', currency: 'EUR', quantity: 0, unitMarketValue: 5, valuedAt: null, costBasis: 0, eurPerUnit: null, notes: '' },
  ],
  movements: [
    { _id: 'b1', type: 'buy', date: '2025-01-10', amount: 100, currency: 'EUR', category: '', description: 'Compra', accountId: 'tr', holdingId: 'etf', quantity: 10, applyToBalances: true, source: 'manual' },
    { _id: 'b2', type: 'buy', date: '2025-02-10', amount: 120, currency: 'EUR', category: '', description: 'Compra', accountId: 'tr', holdingId: 'etf', quantity: 10, applyToBalances: true, source: 'manual' },
    { _id: 's1', type: 'sell', date: '2025-06-10', amount: 225, currency: 'EUR', category: '', description: 'Venta', accountId: 'tr', holdingId: 'etf', quantity: 15, applyToBalances: true, source: 'manual' },
    { _id: 'b3', type: 'buy', date: '2025-01-05', amount: 100, currency: 'EUR', category: '', description: 'Compra', accountId: 'tr', holdingId: 'acc', quantity: 10, applyToBalances: true, source: 'manual' },
    { _id: 's2', type: 'sell', date: '2025-09-05', amount: 50, currency: 'EUR', category: '', description: '=HYPERLINK("x")', accountId: 'tr', holdingId: 'acc', quantity: 10, applyToBalances: true, source: 'manual' },
    { _id: 'd1', type: 'income', date: '2025-07-01', amount: 8.5, currency: 'EUR', category: 'Bolsa', description: 'Pago', accountId: 'tr', applyToBalances: true, source: 'manual', flowKind: 'dividend', withholding: 1.5 },
  ],
};

test('FIFO intacto; venta parcial con sus lotes, inventario a 31/12 y retención conocida', async () => {
  const report = await buildTaxReport(input, 2025, undefined, pricer);
  const sale = report.disposals.find((item) => item.asset === 'WRLD');
  assert.ok(sale);
  assert.equal(sale.cost, 160);
  assert.equal(sale.gain, 65);
  assert.deepEqual(sale.lots, [{ date: '2025-01-10', quantity: 10, cost: 100 }, { date: '2025-02-10', quantity: 5, cost: 60 }]);
  assert.deepEqual(report.openLots, [{ asset: 'WRLD', date: '2025-02-10', quantity: 5, unitCost: 12, cost: 60 }]);
  const dividend = report.incomes.find((item) => item.kind === 'Dividendos');
  assert.equal(dividend?.eur, 8.5);
  assert.equal(dividend?.withholding, 1.5);
  const summary = annualSummary(report);
  assert.equal(summary.gains, 65);
  assert.equal(summary.losses, 50);
  assert.equal(summary.net, 15);
  assert.deepEqual(summary.bySegment.securities, { gains: 65, losses: 50 });
  assert.equal(summary.dividendsGrossEstimate, 10);
  assert.equal(summary.partialSales, 1);
});

test('calidad, metadatos, revisión normativa y CSV protegido', async () => {
  const report = await buildTaxReport(input, 2025, undefined, pricer);
  assert.ok(!qualityReview(report).some((issue) => issue.level === 'blocker'));
  const meta = reportMeta(report, new Date('2026-12-02T10:00:00Z'));
  assert.equal(meta.year, 2025);
  assert.equal(meta.currency, 'EUR');
  assert.equal(meta.coverage.pricedShare, 1);
  assert.ok(meta.limitations.length >= 4);
  const csv = taxCsv(report, meta);
  assert.ok(csv.startsWith('﻿Balance'));
  assert.ok(csv.includes('2026-12-02T10:00:00.000Z'));
  assert.ok(csv.includes('Revisión normativa'));
  assert.equal(NORMATIVE_FLAGS.every((flag) => csv.includes(flag.split(' ')[0])), true);
  assert.ok(csv.includes('2025-01-10:10:100 | 2025-02-10:5:60'));
  assert.ok(!/;=/.test(csv));
});

test('sin datos: cobertura vacía y sin inventar', async () => {
  const report = await buildTaxReport({ accounts: [], holdings: [], movements: [] }, 2025, undefined, pricer);
  const summary = annualSummary(report);
  assert.equal(summary.net, 0);
  assert.equal(summary.dividendsGrossEstimate, null);
  assert.equal(reportMeta(report).coverage.pricedShare, null);
  assert.deepEqual(report.openLots, []);
});
