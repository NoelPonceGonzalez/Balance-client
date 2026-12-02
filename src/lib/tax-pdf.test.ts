/**
 * B033: el PDF de la renta se genera con la versión instalada de jsPDF y jspdf-autotable (sirve para validar la
 * actualización de jsPDF 3 → 4: mismo informe, PDF válido, con sus tablas y sin caracteres rotos).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTaxReport, type TaxInput } from './tax-report.ts';
import { buildTaxPdf } from './tax-pdf.ts';
import type { Pricer } from './tax-prices.ts';

const pricer = { get down() { return false; }, async prepare() {}, need() {}, async load() {}, get() { return 100; } } as Pricer;

const input: TaxInput = {
  accounts: [{ _id: 'okx', name: 'OKX', platform: 'OKX', kind: 'exchange', tracking: 'positions', currency: 'EUR', balance: 0, eurPerUnit: null, notes: '', publicAddress: '', archived: false }],
  holdings: [{ _id: 'btc', accountId: 'okx', name: 'Bitcoin', symbol: 'BTC', assetClass: 'crypto', currency: 'EUR', quantity: 0.01, unitMarketValue: 100, valuedAt: null, costBasis: 600, eurPerUnit: null, notes: '', buys: [{ at: '2025-01-10T10:00:00.000Z', spentEur: 1200, quantity: 0.02 }] }],
  movements: [{ _id: 'venta', type: 'sell', date: '2025-06-01', amount: 900, currency: 'EUR', category: '', description: 'Venta de Bitcoin ★', accountId: 'okx', counterAccountId: null, holdingId: 'btc', quantity: 0.01, applyToBalances: true, source: 'manual' }],
};

test('el PDF de la renta se genera con la versión instalada de jsPDF y sus tablas', async () => {
  const report = await buildTaxReport(input, 2025, undefined, pricer);
  const doc = await buildTaxPdf(report, 'Persona de Prueba');
  const bytes = Buffer.from(doc.output('arraybuffer'));
  assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(doc.getNumberOfPages() >= 1);
  assert.ok(bytes.length > 2000, `PDF demasiado pequeño (${bytes.length} bytes)`);
  const text = bytes.toString('latin1');
  assert.ok(text.includes('2025'), 'lleva el ejercicio');
  assert.ok(!text.includes('þÿ'), 'sin texto pasado a UTF-16 (caracteres fuera de la fuente)');
});
