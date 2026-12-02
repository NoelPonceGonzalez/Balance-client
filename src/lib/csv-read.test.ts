import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, csvSafe, detectDelimiter, readCsv } from './csv-read.ts';

test('BOM, punto y coma, comillas con separador, comillas escapadas y salto de línea dentro', () => {
  const read = readCsv('﻿Fecha;Concepto;Importe\r\n01/11/2026;"Cena; amigos";-45,20\r\n02/11/2026;"Dijo ""hola""\nadiós";1.200,00\r\n');
  assert.equal(read.delimiter, ';');
  assert.deepEqual(read.rows, [
    ['Fecha', 'Concepto', 'Importe'],
    ['01/11/2026', 'Cena; amigos', '-45,20'],
    ['02/11/2026', 'Dijo "hola"\nadiós', '1.200,00'],
  ]);
  assert.deepEqual(read.warnings, []);
});

test('detecta coma y tabulador, ignora filas vacías y avisa de filas desiguales y comillas abiertas', () => {
  assert.equal(detectDelimiter('date,description,amount\n2026-11-01,Coffee,-3.50\n'), ',');
  assert.equal(detectDelimiter('a\tb\tc\n1\t2\t3\n'), '\t');
  const read = readCsv('a,b,c\n\n1,2,3\n4,5\n"6,7');
  assert.equal(read.rows.length, 4);
  assert.ok(read.warnings.some((w) => /mismas columnas/.test(w)));
  assert.ok(read.warnings.some((w) => /comillas sin cerrar/.test(w)));
  assert.throws(() => readCsv('a\u0000b'), /texto/);
});

test('exportación protegida frente a inyección de fórmulas', () => {
  assert.equal(csvSafe('=HYPERLINK("http://x")'), `'=HYPERLINK("http://x")`);
  assert.equal(csvSafe('+34 600'), `'+34 600`);
  assert.equal(csvSafe('@SUM(A1)'), `'@SUM(A1)`);
  assert.equal(csvSafe('-12,50'), '-12,50');
  assert.equal(csvSafe('Mercadona'), 'Mercadona');
  assert.equal(csvCell('=1+1;2'), `"'=1+1;2"`);
  assert.equal(csvCell('a "b"'), '"a ""b"""');
  assert.equal(csvCell(null), '');
});
