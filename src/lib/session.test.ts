import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSession, freshToken, hasRefresh, refreshSession, secondsLeft, storeSession } from './session.ts';

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map };
}
const jwt = (exp: number) => `x.${btoa(JSON.stringify({ exp })).replace(/=+$/, '')}.y`;
const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

test('modo de siempre: solo se guarda el token y no se intenta renovar', async () => {
  const s = memory();
  storeSession({ token: 'largo' }, s);
  assert.equal(s.getItem('pat_token'), 'largo');
  assert.equal(hasRefresh(s), false);
  let calls = 0;
  assert.equal(await refreshSession(() => { calls += 1; return reply(200, {}); }, s), false);
  assert.equal(calls, 0);
});

test('con sesiones: renueva una sola vez aunque lo pidan varias peticiones a la vez', async () => {
  const s = memory();
  storeSession({ token: 't1', refreshToken: 'r1' }, s);
  let calls = 0;
  const fetcher = (() => { calls += 1; return reply(200, { token: 't2', refreshToken: 'r2' }); }) as typeof fetch;
  const results = await Promise.all([refreshSession(fetcher, s), refreshSession(fetcher, s), refreshSession(fetcher, s)]);
  assert.deepEqual(results, [true, true, true]);
  assert.equal(calls, 1);
  assert.equal(s.getItem('pat_token'), 't2');
  assert.equal(s.getItem('pat_refresh'), 'r2');
});

test('si otra pestaña se adelanta (409) se usa lo que dejó; si caduca (401) se olvida la renovación', async () => {
  const s = memory();
  storeSession({ token: 't1', refreshToken: 'r1' }, s);
  const race = (() => reply(409, { code: 'refresh_race' })) as typeof fetch;
  assert.equal(await refreshSession(race, s, async () => { s.setItem('pat_refresh', 'r-otra'); }), true);
  const dead = (() => reply(401, { code: 'refresh_invalid' })) as typeof fetch;
  assert.equal(await refreshSession(dead, s), false);
  assert.equal(hasRefresh(s), false);
  clearSession(s);
  assert.equal(s.getItem('pat_token'), null);
});

test('sin conexión no borra nada', async () => {
  const s = memory();
  storeSession({ token: 't1', refreshToken: 'r1' }, s);
  assert.equal(await refreshSession((() => Promise.reject(new TypeError('offline'))) as typeof fetch, s), false);
  assert.equal(s.getItem('pat_refresh'), 'r1');
});

test('vida restante del token y renovación previa al streaming', async () => {
  const now = Date.UTC(2026, 11, 3);
  assert.equal(secondsLeft(jwt(now / 1000 + 30), now), 30);
  assert.equal(secondsLeft('basura', now), Infinity);
  assert.equal(secondsLeft(null, now), 0);
  const s = memory();
  storeSession({ token: jwt(Date.now() / 1000 + 20), refreshToken: 'r1' }, s);
  const token = await freshToken((() => reply(200, { token: 'nuevo', refreshToken: 'r2' })) as typeof fetch, s);
  assert.equal(token, 'nuevo');
});
