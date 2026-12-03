import test from 'node:test';
import assert from 'node:assert/strict';
import { planIconKey } from './plan-icon.ts';

test('el icono sale del nombre, sin tildes ni mayúsculas', () => {
  const cases: [string, string][] = [
    ['Viaje a Italia', 'plane'], ['Fin de semana', 'tent'], ['Cena', 'food'], ['CENA DE NAVIDAD', 'snow'], ['Cumpleaños de Sara', 'party'],
    ['Fondo de emergencia', 'shield'], ['Entrada del piso', 'home'], ['Casa con Ana', 'home'], ['Moto', 'car'], ['Tandas de Bitcoin', 'bitcoin'],
    ['Boda de Marta', 'heart'], ['Regalo de mamá', 'gift'], ['Cañas del jueves', 'drink'], ['Máster', 'study'], ['Poco a poco', 'piggy'],
    ['Despedida de soltero de Maximiliano en Lisboa', 'plane'], ['iPhone nuevo', 'tech'], ['Reloj', 'watch'], ['Concierto', 'music'],
  ];
  for (const [name, key] of cases) assert.equal(planIconKey({ name, kind: 'gastos' }), key, name);
});

test('palabras enteras: no confunde trozos de otra palabra', () => {
  assert.equal(planIconKey({ name: 'Barcelona', kind: 'gastos' }), 'users'); // no es «bar»
  assert.equal(planIconKey({ name: 'Cierre', kind: 'gastos' }), 'users');
  assert.equal(planIconKey({ name: 'Playmobil', kind: 'patrimonio' }), 'bag'); // «play» corto: solo palabra entera
  assert.equal(planIconKey({ name: 'Luzia', kind: 'gastos' }), 'users');
});

test('sin pistas en el nombre, manda el tipo de plan', () => {
  assert.equal(planIconKey({ name: 'Cosas', kind: 'gastos' }), 'users');
  assert.equal(planIconKey({ name: 'Cosas', kind: 'liquidez' }), 'piggy');
  assert.equal(planIconKey({ name: 'Cosas', kind: 'inversion' }), 'invest');
  assert.equal(planIconKey({ name: 'Cosas', kind: 'inversion', tandas: true }), 'layers');
  assert.equal(planIconKey({ name: 'Cosas', kind: 'patrimonio' }), 'bag');
  assert.equal(planIconKey({ name: '', kind: undefined }), 'piggy');
});
