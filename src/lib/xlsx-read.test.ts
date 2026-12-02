import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columnIndex, excelDate, readXlsx } from './xlsx-read.ts';
import { zipEntries, zipRead } from './zip-read.ts';
import { makeXlsx, makeZip } from './fixtures/synthetic-files.ts';

test('columnas y fechas de Excel', () => {
  assert.equal(columnIndex('A1'), 0);
  assert.equal(columnIndex('AB4'), 27);
  assert.equal(excelDate(46327), '2026-11-01');
  assert.equal(excelDate(-1), null);
});

test('lee hojas, cadenas compartidas y en línea, fechas por estilo y valores de fórmula sin recalcular', async () => {
  const read = await readXlsx(await makeXlsx());
  assert.deepEqual(read.sheets.map((sheet) => sheet.name), ['Movimientos', 'Notas & otros']);
  const rows = read.sheets[0].rows;
  assert.deepEqual(rows[0], ['Fecha', 'Concepto', 'Importe']);
  assert.deepEqual(rows[1], ['2026-11-01', 'Super & más', '-45.2']);
  assert.deepEqual(rows[2], ['2026-11-02', 'Nómina', '2000']);
  assert.equal(rows[3][27], 'lejos');
  assert.ok(read.warnings.some((w) => /fórmula/.test(w)));
});

test('macros y vínculos externos: se avisa y no se ejecutan ni abren; DOCTYPE se rechaza', async () => {
  const read = await readXlsx(await makeXlsx({ macros: true, external: true }));
  assert.ok(read.warnings.some((w) => /macros/.test(w)));
  assert.ok(read.warnings.some((w) => /vínculos externos/.test(w)));
  await assert.rejects(readXlsx(await makeXlsx({ doctype: true })), /no admitida/);
});

test('archivos que no son xlsx, cifrados o dañados', async () => {
  await assert.rejects(readXlsx(new TextEncoder().encode('Fecha;Importe')), /válido/);
  await assert.rejects(readXlsx(await makeZip([{ name: 'word/document.xml', text: '<w/>' }])), /\.xls antiguos/);
  const locked = await makeZip([{ name: 'xl/workbook.xml', text: '<workbook/>', encrypted: true }]);
  await assert.rejects(zipRead(locked, zipEntries(locked)[0]), /contraseña/);
});
