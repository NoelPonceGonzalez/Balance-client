import test from 'node:test';
import assert from 'node:assert/strict';

// api.ts usa el almacenamiento del navegador: aquí, uno en memoria.
function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => (data.has(key) ? data.get(key)! : null),
    setItem: (key: string, value: string) => { data.set(key, String(value)); },
    removeItem: (key: string) => { data.delete(key); },
  };
}
Object.assign(globalThis, { localStorage: memoryStorage(), sessionStorage: memoryStorage(), window: { dispatchEvent: () => true } });

const { api, ApiError } = await import('./api.ts');

type Seen = { method: string; key: string | null };

/**
 * Servidor de pega con red mala: guarda la operación pero la respuesta se pierde `lose` veces.
 * Con la misma clave devuelve lo guardado (como el servidor real); sin clave, apunta otra vez.
 */
function flakyServer(lose: number) {
  const seen: Seen[] = [];
  const saved = new Map<string, string>();
  let created = 0;
  let lost = 0;
  const fetchMock = async (_url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    const key = headers.get('Idempotency-Key');
    const method = (init.method || 'GET').toUpperCase();
    seen.push({ method, key });
    let id = key ? saved.get(key) : undefined;
    if (!id) {
      created += 1;
      id = `m${created}`;
      if (key) saved.set(key, id);
    }
    if (lost < lose) {
      lost += 1;
      throw new TypeError('Failed to fetch');
    }
    return new Response(JSON.stringify({ id }), { status: 201, headers: { 'Content-Type': 'application/json' } });
  };
  return { seen, fetchMock, created: () => created };
}

test('un alta de movimiento que pierde la respuesta se reintenta con la misma clave y no duplica', async () => {
  const server = flakyServer(3);
  globalThis.fetch = server.fetchMock as typeof fetch;
  const result = await api<{ id: string }>('/api/movements', { method: 'POST', body: JSON.stringify({ amount: 30 }) });
  assert.equal(result.id, 'm1');
  assert.equal(server.seen.length, 4);
  assert.ok(server.seen[0].key);
  assert.equal(new Set(server.seen.map((call) => call.key)).size, 1, 'los cuatro intentos llevan la misma clave');
  assert.equal(server.created(), 1);
});

test('la clave de la intención que pasa la pantalla es la que viaja', async () => {
  const server = flakyServer(1);
  globalThis.fetch = server.fetchMock as typeof fetch;
  await api('/api/limits', { method: 'POST', body: '{}', idempotencyKey: 'intencion-de-prueba-0001' });
  assert.deepEqual(server.seen.map((call) => call.key), ['intencion-de-prueba-0001', 'intencion-de-prueba-0001']);
});

test('una escritura sin clave reconocida no se repite sola (antes se repetía hasta 4 veces)', async () => {
  const server = flakyServer(5);
  globalThis.fetch = server.fetchMock as typeof fetch;
  await assert.rejects(
    () => api('/api/market/listen', { method: 'POST', body: '{}' }),
    (error: unknown) => error instanceof ApiError && error.status === 0,
  );
  assert.equal(server.seen.length, 1);
  assert.equal(server.created(), 1);
});

test('las lecturas siguen reintentándose como antes y sin clave', async () => {
  const server = flakyServer(2);
  globalThis.fetch = server.fetchMock as typeof fetch;
  await api('/api/movements');
  assert.equal(server.seen.length, 3);
  assert.ok(server.seen.every((call) => call.key === null));
});

test('tras cuatro intentos sin respuesta se avisa de que no se sabe si llegó (y la clave sigue siendo una)', async () => {
  const server = flakyServer(10);
  globalThis.fetch = server.fetchMock as typeof fetch;
  await assert.rejects(
    () => api('/api/movements', { method: 'POST', body: '{}' }),
    (error: unknown) => error instanceof ApiError && error.status === 0 && error.code === 'offline',
  );
  assert.equal(server.seen.length, 4);
  assert.equal(new Set(server.seen.map((call) => call.key)).size, 1);
  assert.equal(server.created(), 1);
});
