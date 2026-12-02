import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectDateOrder, detectDecimal, guessColumns, guessHeaderRow, mapRows, readDate, readNumber, rowsFromText } from './import-map.ts';

test('números con coma o punto decimal, miles, paréntesis y signo al final', () => {
  assert.equal(readNumber('1.234,56', ','), 1234.56);
  assert.equal(readNumber('-45,20 €', ','), -45.2);
  assert.equal(readNumber('45,20-', ','), -45.2);
  assert.equal(readNumber('(12.00)', '.'), -12);
  assert.equal(readNumber('1,234.56', '.'), 1234.56);
  assert.equal(readNumber('abc', ','), null);
  assert.equal(detectDecimal(['1.234,56', '12,00', '3,5']), ',');
  assert.equal(detectDecimal(['1,234.56', '12.00']), '.');
});

test('fechas: día/mes, mes/día, ISO y fechas imposibles', () => {
  assert.equal(readDate('05/11/2026', 'dmy'), '2026-11-05');
  assert.equal(readDate('11/05/2026', 'mdy'), '2026-11-05');
  assert.equal(readDate('2026-11-05', 'dmy'), '2026-11-05');
  assert.equal(readDate('31/02/2026', 'dmy'), null);
  assert.equal(readDate('5-11-26', 'dmy'), '2026-11-05');
  assert.equal(detectDateOrder(['11/25/2026', '01/02/2026']), 'mdy');
  assert.equal(detectDateOrder(['25/11/2026']), 'dmy');
  assert.equal(detectDateOrder(['2026-11-25']), 'ymd');
});

test('cabecera tras líneas de título y columnas reconocidas', () => {
  const rows = [['Extracto de cuenta'], ['Titular', 'X'], ['Fecha', 'Concepto', 'Importe', 'Saldo'], ['01/11/2026', 'Nómina', '2.000,00', '3.000,00']];
  assert.equal(guessHeaderRow(rows), 2);
  assert.deepEqual(guessColumns(rows[2]), { date: 0, description: 1, amount: 2, balance: 3 });
});

test('el signo no decide el tipo: solo sugiere; cargo/abono separados; problemas por fila', () => {
  const rows = [['Fecha', 'Concepto', 'Cargo', 'Abono'], ['01/11/2026', 'Super', '45,20', ''], ['02/11/2026', 'Nómina', '', '2.000,00'], ['xx', '', '', '']];
  const out = mapRows(rows, { header: 0, columns: guessColumns(rows[0]), decimal: ',', dateOrder: 'dmy', currency: 'EUR' });
  assert.deepEqual(out.map((row) => [row.row, row.date, row.amount, row.signHint]), [[1, '2026-11-01', -45.2, 'out'], [2, '2026-11-02', 2000, 'in'], [3, null, null, null]]);
  assert.deepEqual(out[2].problems, ['Fecha no reconocida', 'Importe no reconocido', 'Sin concepto']);
  assert.equal(out[0].currency, 'EUR');
  assert.equal('type' in out[0], false);
});

test('extracto en texto (PDF): fecha, concepto e importe, ignorando el saldo', () => {
  assert.deepEqual(rowsFromText(['01/11/2026 COMPRA MERCADONA -45,20 1.954,80', 'Saldo anterior 2.000,00', '2026-11-02 TRANSFERENCIA 100,00']), [
    ['Fecha', 'Concepto', 'Importe'], ['01/11/2026', 'COMPRA MERCADONA', '-45,20'], ['2026-11-02', 'TRANSFERENCIA', '100,00'],
  ]);
});
