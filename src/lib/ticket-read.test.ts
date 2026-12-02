import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMoney, readTicketText } from './ticket-read.ts';

test('importes en formato español y anglosajón, negativos y con símbolo', () => {
  assert.equal(readMoney('1.234,56'), 1234.56);
  assert.equal(readMoney('1,234.56'), 1234.56);
  assert.equal(readMoney('12,50 €'), 12.5);
  assert.equal(readMoney('-0,80'), -0.8);
  assert.equal(readMoney('0,80-'), -0.8);
  assert.equal(readMoney('abc'), null);
});

const MERCADONA = `MERCADONA S.A.
C/ MAYOR 12 VALENCIA
NIF A-46103834
FACTURA SIMPLIFICADA
02/12/2026 18:41
1 LECHE ENTERA 0,95
2 x 1,25 PAN BARRA 2,50
TOMATE RAMA
1,32 kg x 1,99 2,63
YOGUR GRIEGO 1,80
DESCUENTO 2ª UNIDAD -0,40
TOTAL 7,48
IVA 10% 0,68
TARJETA BANCARIA 7,48`;

test('tique completo: comercio, fecha, líneas con cantidad, descuento y total cuadrado', () => {
  const read = readTicketText(MERCADONA);
  assert.equal(read.merchant, 'MERCADONA S.A');
  assert.equal(read.date, '2026-12-02');
  assert.equal(read.total, 7.48);
  assert.deepEqual(read.taxes, [{ rate: 10, amount: 0.68 }]);
  assert.deepEqual(read.lines.map((line) => [line.name, line.quantity, line.unitPrice, line.amount]), [
    ['LECHE ENTERA', 1, null, 0.95],
    ['PAN BARRA', 2, 1.25, 2.5],
    ['TOMATE RAMA', 1.32, 1.99, 2.63],
    ['YOGUR GRIEGO', null, null, 1.8],
    ['DESCUENTO 2ª UNIDAD', null, null, -0.4],
  ]);
  assert.equal(read.discounts, 0.4);
  assert.equal(read.linesSum, 7.48);
  assert.equal(read.consistent, true);
  assert.equal(read.confidence, 'high');
});

test('total que no cuadra: se dice la diferencia, no se corrige', () => {
  const read = readTicketText(`BAR PEPE\n15-11-26\nCAFE 1,50\nTOSTADA 2,20\nTOTAL EUR 4,70`);
  assert.equal(read.date, '2026-11-15');
  assert.equal(read.linesSum, 3.7);
  assert.equal(read.difference, 1);
  assert.equal(read.consistent, false);
  assert.equal(read.confidence, 'medium');
});

test('tique parcial e ilegible: sin total ni inventos', () => {
  const read = readTicketText(`FERRETERIA\nTORNILLOS 6MM 3,4O\nTACOS 2,10\n???`);
  assert.equal(read.total, null);
  assert.equal(read.difference, null);
  assert.deepEqual(read.lines.map((line) => line.name), ['TACOS']);
  assert.equal(read.unreadable, 1);
  assert.equal(readTicketText('').confidence, 'low');
  assert.equal(readTicketText('').merchant, null);
});

test('punto decimal, fecha ISO, subtotal y totales que no son el total', () => {
  const read = readTicketText(`SHOP LTD\n2026-11-30\nItem one 10.00\nItem two 5.50\nSUBTOTAL 15.50\nTOTAL ARTICULOS 2\nTOTAL 15.50`);
  assert.equal(read.date, '2026-11-30');
  assert.equal(read.subtotal, 15.5);
  assert.equal(read.total, 15.5);
  assert.equal(read.consistent, true);
});

import { ticketCheck, ticketDraft } from './ticket-read.ts';

test('propuesta editable: el descuento se resta de la línea anterior y no se pierde nada en silencio', () => {
  const draft = ticketDraft(readTicketText(MERCADONA));
  assert.deepEqual(draft.lines.at(-1), { name: 'YOGUR GRIEGO (con descuento)', amount: 1.4 });
  assert.equal(draft.unapplied, 0);
  assert.equal(Math.round(draft.lines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100, 7.48);
  const orphan = ticketDraft(readTicketText('PROMO -1,00\nTOTAL 0,00'));
  assert.deepEqual(orphan, { lines: [], unapplied: 1 });
  assert.deepEqual(ticketCheck(readTicketText(MERCADONA), 7), { total: 7.48, written: 7, difference: 0.48 });
  assert.deepEqual(ticketCheck(null, 3), { total: null, written: 3, difference: null });
});
