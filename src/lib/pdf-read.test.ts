import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentText, readPdf } from './pdf-read.ts';
import { rowsFromText } from './import-map.ts';
import { makePdf } from './fixtures/synthetic-files.ts';

test('operadores de texto: Tj, TJ con separaciones y escapes octales', () => {
  assert.deepEqual(contentText('BT (Hola) Tj 0 -12 Td [(Mu) -50 (ndo) -400 (\\(1\\))] TJ ET').lines, ['Hola', 'Mundo (1)']);
});

test('PDF con texto (sin filtro y con FlateDecode) se lee y se convierte en filas', async () => {
  for (const kind of ['text', 'flate'] as const) {
    const read = await readPdf(await makePdf(kind));
    assert.equal(read.kind, 'text', kind);
    assert.deepEqual(read.lines, ['Extracto noviembre', '01/11/2026 COMPRA MERCADONA -45,20', '02/11/2026 NÓMINA 2.000,00']);
    assert.deepEqual(rowsFromText(read.lines).slice(1), [['01/11/2026', 'COMPRA MERCADONA', '-45,20'], ['02/11/2026', 'NÓMINA', '2.000,00']]);
  }
});

test('escaneado, protegido, contenido activo, hexadecimal y no PDF', async () => {
  assert.equal((await readPdf(await makePdf('scanned'))).kind, 'scanned');
  assert.equal((await readPdf(await makePdf('encrypted'))).kind, 'protected');
  const active = await readPdf(await makePdf('javascript'));
  assert.equal(active.kind, 'text');
  assert.ok(active.warnings.some((w) => /contenido activo/.test(w)));
  assert.equal((await readPdf(await makePdf('hex'))).kind, 'incompatible');
  assert.equal((await readPdf(new TextEncoder().encode('hola'))).kind, 'incompatible');
});
