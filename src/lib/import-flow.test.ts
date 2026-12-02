import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidatesOf, decodeText, fileHash, fileKindOf, partition, totals, typesFromSign } from './import-flow.ts';
import type { ImportRow } from './import-map.ts';

const row = (n: number, amount: number | null, problems: string[] = []): ImportRow => ({ row: n, date: '2026-11-01', description: `F${n}`, amount, currency: null, externalId: null, category: null, signHint: amount == null ? null : amount > 0 ? 'in' : 'out', problems });

test('tipo de archivo por los primeros bytes y decodificación UTF-8 / Windows-1252', () => {
  assert.equal(fileKindOf('x.pdf', new TextEncoder().encode('%PDF-1.4')), 'pdf');
  assert.equal(fileKindOf('x.xlsx', Uint8Array.from([0x50, 0x4b, 3, 4])), 'xlsx');
  assert.equal(fileKindOf('x.docx', Uint8Array.from([0x50, 0x4b, 3, 4])), 'other');
  assert.equal(fileKindOf('x.csv', new TextEncoder().encode('a;b')), 'csv');
  assert.equal(fileKindOf('x.exe', Uint8Array.from([0x4d, 0x5a])), 'other');
  assert.equal(decodeText(Uint8Array.from([0x4e, 0xf3, 0x6d, 0x69, 0x6e, 0x61])), 'Nómina');
  assert.equal(decodeText(new TextEncoder().encode('Nómina')), 'Nómina');
});

test('huella estable, distinta por contenido y sin el contenido', async () => {
  const a = await fileHash(new TextEncoder().encode('Fecha;Importe\n01/11/2026;-3,50'));
  assert.match(a, /^[a-f0-9]{32,64}$/);
  assert.equal(a, await fileHash(new TextEncoder().encode('Fecha;Importe\n01/11/2026;-3,50')));
  assert.notEqual(a, await fileHash(new TextEncoder().encode('Fecha;Importe\n01/11/2026;-3,51')));
});

test('el tipo nunca sale solo del signo: hace falta elegirlo (o pulsar «según el signo»)', () => {
  const rows = [row(1, -10), row(2, 20), row(3, null, ['Importe no reconocido']), row(4, 5)];
  const choices = { 1: { include: true, type: null, confirm: false }, 2: { include: true, type: null, confirm: false }, 3: { include: true, type: null, confirm: false }, 4: { include: false, type: null, confirm: false } };
  const before = candidatesOf(rows, choices, 'EUR');
  assert.deepEqual([before.candidates.length, before.missingType, before.withProblems, before.excluded], [0, [1, 2], [3], 1]);
  const after = candidatesOf(rows, typesFromSign(rows, choices), 'EUR');
  assert.deepEqual(after.candidates.map((c) => [c.row, c.type, c.amount, c.currency]), [[1, 'expense', 10, 'EUR'], [2, 'income', 20, 'EUR']]);
  assert.deepEqual(totals(after.candidates), { income: 20, expense: 10 });
  assert.equal(typesFromSign(rows, choices)[4].include, false);
});

test('reparto en lotes de 500 como mucho, en orden', () => {
  const parts = partition(Array.from({ length: 1201 }, (_, i) => i));
  assert.deepEqual(parts.map((p) => p.length), [500, 500, 201]);
  assert.equal(parts[2][0], 1000);
  assert.deepEqual(partition([]), []);
});
