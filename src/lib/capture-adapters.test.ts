import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAPTURE_ADAPTERS, captureDiff, readCapture, registerAdapter, type CaptureSnapshot } from './capture-adapters.ts';

// Textos sintéticos con forma de captura; no son capturas reales de las plataformas.
const OKX = `OKX
Valor total
1.250,00 EUR
BTC 1.000,00
ETH 250,00`;

test('reconoce la plataforma por el texto y el total; completa solo si la lista lo suma', () => {
  const full = readCapture(OKX, []);
  assert.equal(full.adapter, 'okx');
  assert.equal(full.total, 1250);
  assert.deepEqual(full.lines.map((line) => line.name), ['BTC', 'ETH']);
  assert.equal(full.complete, true);
  const partial = readCapture('OKX\nValor total\n9.999,00 EUR\nBTC 1.000,00', []);
  assert.equal(partial.complete, false);
  assert.equal(readCapture('Trade Republic\nCartera 100,00 €\nApple 100,00', []).adapter, 'trade-republic');
  assert.equal(readCapture('BTC 10,00', []).adapter, null);
});

test('registro extensible: añadir o sustituir un adaptador sin tocar los demás', () => {
  const list = registerAdapter({ id: 'demo', name: 'Demo', score: (t) => (/demo/i.test(t) ? 5 : 0), totalOf: () => null });
  assert.equal(list.length, CAPTURE_ADAPTERS.length + 1);
  assert.equal(registerAdapter({ ...list[list.length - 1], name: 'Demo 2' }, list).length, list.length);
});

const snapshot = (complete: boolean): CaptureSnapshot => ({
  adapter: 'okx',
  total: complete ? 1300 : null,
  complete,
  lines: [
    { name: 'BTC', amount: 1000, gain: null, assetClass: 'crypto' },
    { name: 'ETH', amount: 300, gain: null, assetClass: 'crypto' },
    { name: 'SOL', amount: 50, gain: null, assetClass: 'crypto' },
    { name: 'Efectivo', amount: 20, gain: null, assetClass: 'other', cash: true },
  ],
});
const book = [
  { id: 'b', name: 'Bitcoin BTC', value: 1000, quantity: 0.01 },
  { id: 'e', name: 'ETH', value: 250, quantity: 0.1 },
  { id: 'd', name: 'DOGE', value: 40, quantity: 100 },
];

test('diferencia: nuevo, modificado (con pista), sin cambio, efectivo y lo que no se ve', () => {
  const partial = captureDiff(snapshot(false), [{ ...book[0], name: 'BTC' }, book[1], book[2]], { ETH: 0.12 });
  assert.deepEqual(partial.map((item) => [item.kind, item.name, item.hint]), [
    ['unchanged', 'BTC', null],
    ['modified', 'ETH', 'possible_buy'],
    ['new', 'SOL', 'possible_buy'],
    ['cash', 'Efectivo', null],
    ['not_visible', 'DOGE', null],
  ]);
  const complete = captureDiff(snapshot(true), [{ ...book[0], name: 'BTC' }, book[1], book[2]]);
  assert.deepEqual(complete.find((item) => item.name === 'DOGE')?.kind, 'review_missing');
  assert.equal(complete.find((item) => item.name === 'ETH')?.hint, 'market_move');
  assert.equal(captureDiff({ ...snapshot(false), lines: [{ name: 'ETH', amount: 900, gain: null, assetClass: 'crypto' }] }, [book[1]])[0].hint, 'transfer_or_correction');
});
