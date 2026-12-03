import test from 'node:test';
import assert from 'node:assert/strict';
import { factLabels, humanTitle } from './overview-text.ts';

test('M06.5.B: el mes de los títulos se lee en palabras; las fechas completas no se tocan', () => {
  assert.equal(humanTitle('Ahorro de 2026-12 (mes en curso)'), 'Ahorro de diciembre de 2026 (mes en curso)');
  assert.equal(humanTitle('Presupuestos de 2026-01'), 'Presupuestos de enero de 2026');
  assert.equal(humanTitle('Datos a 2026-12-02'), 'Datos a 2026-12-02');
  assert.equal(humanTitle('Patrimonio'), 'Patrimonio');
});

test('M06.5.B: dos datos con la misma etiqueta se distinguen por la unidad', () => {
  assert.deepEqual(factLabels([{ label: 'Resultado latente', unit: 'EUR' }, { label: 'Resultado latente', unit: '%' }, { label: 'Dividendos', unit: 'EUR' }]), ['Resultado latente', 'Resultado latente (%)', 'Dividendos']);
  assert.deepEqual(factLabels([{ label: 'Tasa', unit: '%' }]), ['Tasa']);
});
