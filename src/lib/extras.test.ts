import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrasThatCount } from './extras.ts';

test('B032: «No entra en el total» no suma; los extras antiguos (sin la opción) sí, como siempre', () => {
  const items = [
    { name: 'Reloj', valueEur: 150, counts: true },
    { name: 'Coche viejo', valueEur: 2000, counts: false },
    { name: 'Anterior a D093', valueEur: 40 },
  ];
  const counted = extrasThatCount(items);
  assert.deepEqual(counted.map((item) => item.name), ['Reloj', 'Anterior a D093']);
  assert.equal(counted.reduce((sum, item) => sum + item.valueEur, 0), 190);
  assert.equal(items.length, 3, 'el extra no se elimina ni se toca');
});
