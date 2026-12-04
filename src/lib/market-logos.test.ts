import test from 'node:test';
import assert from 'node:assert/strict';
import { firstUsable, isLogoLoaded, logoFailed, logoLoaded } from './market-logos.ts';

test('los logos que no cargan no se vuelven a pedir en la sesión; los cargados se pintan sin hueco', () => {
  const sources = ['https://remoto.test/a.png', '/logos/brands/a.svg', 'https://favicon.test/a'];
  assert.equal(firstUsable(sources), 0);
  logoFailed(sources[0]);
  assert.equal(firstUsable(sources), 1, 'se salta la que ya falló');
  logoLoaded(sources[1]);
  assert.equal(isLogoLoaded(sources[1]), true);
  logoFailed(sources[1]);
  assert.equal(isLogoLoaded(sources[1]), false);
  logoFailed(sources[2]);
  assert.equal(firstUsable(sources), 3, 'ninguna sirve: quedan las iniciales');
  assert.equal(isLogoLoaded(undefined), false);
});
