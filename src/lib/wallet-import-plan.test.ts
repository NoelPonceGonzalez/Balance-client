/** RF2 (3.E): la captura revisada se convierte en UN plan para POST /api/wallets/import (fixtures compartidas con el servidor). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buildCapturePlan, type BookHolding, type CaptureAccount, type CaptureInput, type ImportBody } from './wallet-import-plan.ts';

type Scenario = {
  name: string;
  chosen?: string;
  fresh?: CaptureInput['fresh'];
  origin?: 'move' | 'new';
  cameFrom?: string;
  giftKeys?: Record<string, boolean>;
  recent?: CaptureInput['recent'];
  lines: CaptureInput['lines'];
  expected: unknown;
  after?: { accounts?: Record<string, number>; holdings?: Record<string, number> };
};
const fixtureUrl = new URL('./fixtures/capture-import.scenarios.json', import.meta.url);
const data = JSON.parse(readFileSync(fixtureUrl, 'utf8')) as { today: string; accounts: CaptureAccount[]; book: BookHolding[]; scenarios: Scenario[] };

function inputOf(sc: Scenario, accounts = data.accounts, book = data.book): CaptureInput {
  return {
    lines: sc.lines,
    chosen: accounts.find((account) => account.id === sc.chosen) || null,
    fresh: sc.fresh || null,
    accounts,
    book: book.map((item) => ({ ...item })),
    recent: sc.recent || [],
    today: data.today,
    origin: sc.origin || null,
    counterFor: {},
    cameFrom: sc.cameFrom || '',
    giftKeys: sc.giftKeys || {},
  };
}

for (const sc of data.scenarios) {
  test(`captura: ${sc.name}`, () => {
    const plan = buildCapturePlan(inputOf(sc));
    const shown = plan.kind === 'ask-origin' ? { kind: plan.kind, homes: plan.homes.map((item) => item._id) } : plan.kind === 'plan' ? plan.body : plan;
    assert.deepEqual(shown, sc.expected);
  });
}

test('una sola operación: el plan no contiene escrituras sueltas, solo líneas, movimientos y efectivo', () => {
  for (const sc of data.scenarios) {
    const plan = buildCapturePlan(inputOf(sc));
    if (plan.kind !== 'plan') continue;
    assert.deepEqual(Object.keys(plan.body).filter((key) => !['account', 'lines', 'flows', 'cash', 'cashAdjust'].includes(key)), []);
  }
});

/** Lo que hace el servidor con el plan, en pequeño (cantidades y piezas nuevas), para volver a leer la captura. */
function applied(sc: Scenario, body: ImportBody): BookHolding[] {
  const book = data.book.map((item) => ({ ...item }));
  const accountId = sc.chosen as string;
  body.lines.forEach((line, index) => {
    const source = book.find((item) => item._id === line.fromHoldingId);
    const moved = line.fromHoldingId && source ? line.quantity - (line.holdingId ? (book.find((item) => item._id === line.holdingId)?.quantity ?? 0) : 0) : 0;
    if (source) source.quantity = Number((source.quantity - moved).toFixed(8));
    if (line.toHoldingId) {
      const dest = book.find((item) => item._id === line.toHoldingId)!;
      const here = book.find((item) => item._id === line.holdingId)!;
      dest.quantity = Number((dest.quantity + here.quantity - line.quantity).toFixed(8));
    }
    if (line.holdingId) book.find((item) => item._id === line.holdingId)!.quantity = line.quantity;
    else if (line.new) {
      const quotedPrice = book.find((item) => item.quoteId && item.quoteId === line.new?.quoteId)?.unitMarketValue ?? null;
      book.push({ _id: `nuevo${index}`, accountId, name: line.new.name, symbol: line.new.symbol, currency: line.new.currency, quantity: line.quantity, unitMarketValue: line.unitMarketValue ?? quotedPrice, costBasis: line.spentEur ?? null, quoteSource: line.new.quoteSource ?? null, quoteId: line.new.quoteId ?? null });
    }
  });
  return book;
}

test('la misma captura después de guardarla no cambia nada (cantidades observadas, no sumas)', () => {
  for (const sc of data.scenarios) {
    if (!sc.chosen) continue;
    const first = buildCapturePlan(inputOf(sc));
    if (first.kind !== 'plan' || !first.body.lines.length) continue;
    const accounts = data.accounts.map((account) => ({ ...account, balance: sc.after?.accounts?.[account.id] ?? account.balance }));
    const again = buildCapturePlan({ ...inputOf(sc, accounts, applied(sc, first.body)), origin: sc.origin || 'move' });
    assert.equal(again.kind, 'plan', sc.name);
    if (again.kind !== 'plan') continue;
    for (const line of again.body.lines) {
      assert.ok(line.holdingId, `${sc.name}: no vuelve a crear piezas (${JSON.stringify(line)})`);
      // Solo pueden quedar líneas sin cambio de cantidad (p. ej. el precio manual de una pieza sin cotización).
      assert.equal(line.expectedQuantity, line.quantity, `${sc.name}: ${JSON.stringify(line)}`);
    }
  }
});

test('moneda distinta de la cuenta: lote registrado (sin efectivo) en vez de una compra que el libro rechazaría', () => {
  const book: BookHolding[] = [{ _id: 'bbbbbbbbbbbbbbbbbbbbbb09', accountId: 'aaaaaaaaaaaaaaaaaaaaaa01', name: 'Bitcoin', symbol: 'BTC', currency: 'USD', quantity: 0.01, unitMarketValue: 50000, costBasis: 400, quoteSource: 'coingecko', quoteId: 'bitcoin' }];
  const plan = buildCapturePlan({ ...inputOf(data.scenarios[0]), book });
  assert.equal(plan.kind, 'plan');
  if (plan.kind === 'plan') assert.equal(plan.body.lines[0].funding, 'history');
});

test('vender más de lo que hay no sale como venta (el libro la rechazaría): corrección con traza', () => {
  const sc = data.scenarios.find((item) => item.name.startsWith('venta cobrada'))!;
  const book = data.book.map((item) => (item._id === 'bbbbbbbbbbbbbbbbbbbbbb01' ? { ...item, currency: 'USD' } : { ...item }));
  const plan = buildCapturePlan({ ...inputOf(sc), book });
  assert.equal(plan.kind, 'plan');
  if (plan.kind === 'plan') assert.equal(plan.body.lines[0].change, 'existing');
});

test('captura sin cuenta ni cartera nueva, o vacía: no hay plan', () => {
  assert.equal(buildCapturePlan({ ...inputOf(data.scenarios[0]), chosen: null }).kind, 'invalid');
  assert.equal(buildCapturePlan({ ...inputOf(data.scenarios[0]), lines: [] }).kind, 'invalid');
});

test('contrato: la copia del servidor de las fixtures es idéntica', () => {
  const server = new URL('../../../server/src/test/fixtures/capture-import.scenarios.json', import.meta.url);
  if (!existsSync(server)) return;
  assert.deepEqual(JSON.parse(readFileSync(server, 'utf8')), JSON.parse(readFileSync(fixtureUrl, 'utf8')));
});
