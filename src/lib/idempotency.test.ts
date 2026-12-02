import test from 'node:test';
import assert from 'node:assert/strict';
import { createIntent, idempotentWrite, INTENT_MAX, INTENT_TTL_MS, newIdempotencyKey } from './idempotency.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('claves únicas con forma de UUID v4, también sin randomUUID (HTTP en la red local)', () => {
  const keys = new Set(Array.from({ length: 500 }, () => newIdempotencyKey()));
  assert.equal(keys.size, 500);
  for (const key of keys) assert.match(key, UUID);
  const original = globalThis.crypto.randomUUID;
  try {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
    const fallback = new Set(Array.from({ length: 200 }, () => newIdempotencyKey()));
    assert.equal(fallback.size, 200);
    for (const key of fallback) assert.match(key, UUID);
  } finally {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: original, configurable: true });
  }
});

test('la misma intención conserva la clave; otros datos u otra operación confirmada, clave nueva', () => {
  const intent = createIntent();
  const first = intent.keyFor(['new', { amount: 30, accountId: 'a', type: 'expense' }]);
  assert.equal(intent.keyFor(['new', { type: 'expense', accountId: 'a', amount: 30 }]), first, 'el orden de los campos no cambia la intención');
  const other = intent.keyFor(['new', { amount: 31, accountId: 'a', type: 'expense' }]);
  assert.notEqual(other, first);
  assert.equal(intent.keyFor(['new', { amount: 30, accountId: 'a', type: 'expense' }]), first, 'volver a los mismos datos sin confirmar reutiliza la clave');
  intent.settle();
  assert.notEqual(intent.keyFor(['new', { amount: 30, accountId: 'a', type: 'expense' }]), first, 'tras confirmar, una compra idéntica es otra operación');
});

test('solo las escrituras que el servidor reconoce por su clave se marcan como idempotentes', () => {
  const id = '0123456789abcdef01234567';
  assert.equal(idempotentWrite('POST', '/api/movements'), true);
  assert.equal(idempotentWrite('post', '/api/movements?x=1'), true);
  assert.equal(idempotentWrite('PATCH', `/api/movements/${id}`), true);
  assert.equal(idempotentWrite('DELETE', `/api/movements/${id}`), true);
  assert.equal(idempotentWrite('POST', '/api/limits'), true);
  assert.equal(idempotentWrite('POST', `/api/limits/${id}/cancel`), true);
  assert.equal(idempotentWrite('GET', '/api/movements'), false);
  assert.equal(idempotentWrite('POST', '/api/market/listen'), false);
  assert.equal(idempotentWrite('POST', '/api/plans/tique'), true, '3.F: el tique personal se guarda con clave');
  assert.equal(idempotentWrite('POST', '/api/extras'), true, '3.G');
  assert.equal(idempotentWrite('POST', `/api/plans/${id}/gasto`), true);
  assert.equal(idempotentWrite('DELETE', `/api/plans/${id}/gasto/${id}`), true);
  assert.equal(idempotentWrite('POST', `/api/plans/${id}/gasto/${id}/aceptar`), true);
  assert.equal(idempotentWrite('PATCH', `/api/plans/${id}/gasto/${id}`), true, 'B032: editar un gasto cargado mueve dinero')
  for (const path of ['/api/plans', `/api/plans/${id}/compra`, `/api/plans/${id}/settle`, `/api/plans/${id}/entry`, `/api/plans/${id}/fixed`, `/api/plans/${id}/extra`, `/api/plans/${id}/liquidacion/${id}/pagado`, `/api/plans/${id}/liquidacion/${id}/no-recibido`]) {
    assert.equal(idempotentWrite('POST', path), true, path);
  }
  assert.equal(idempotentWrite('DELETE', `/api/plans/${id}/tanda/${id}`), true);
  assert.equal(idempotentWrite('POST', `/api/plans/${id}/mark`), false, 'idempotente por sí mismo: sin clave');
  assert.equal(idempotentWrite('PATCH', `/api/plans/${id}/pot`), false);
  assert.equal(idempotentWrite('PATCH', `/api/holdings/${id}`), true, '3.D: el lote de una pieza suma');
  assert.equal(idempotentWrite('POST', '/api/holdings'), true);
  assert.equal(idempotentWrite('POST', '/api/accounts'), true);
  assert.equal(idempotentWrite('POST', '/api/accounts/split'), true);
  assert.equal(idempotentWrite('PATCH', `/api/accounts/${id}`), true);
  assert.equal(idempotentWrite('POST', `/api/wallets/${id}/entries`), true);
  assert.equal(idempotentWrite('DELETE', `/api/holdings/${id}`), false);
  assert.equal(idempotentWrite('PATCH', `/api/wallets/${id}/entries/${id}`), false);
});

test('intención persistente: sobrevive a una recarga, se olvida al confirmar, por usuario y sin guardar datos', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, String(v)); }, removeItem: (k: string) => { data.delete(k); } };
  const token = (userId: string) => `x.${Buffer.from(JSON.stringify({ userId })).toString('base64url')}.y`;
  const previous = (globalThis as { localStorage?: unknown }).localStorage;
  Object.assign(globalThis, { localStorage: storage });
  try {
    storage.setItem('pat_token', token('ana'));
    const payload = ['new', { amount: 1234.56, description: 'Alquiler de diciembre' }];
    const first = createIntent('movement').keyFor(payload);
    const afterReload = createIntent('movement');
    assert.equal(afterReload.keyFor(payload), first, 'la misma operación pendiente conserva la clave tras recargar');
    const stored = [...data.entries()].filter(([k]) => k.startsWith('pat_intents:')).map(([, v]) => v).join('');
    assert.ok(!stored.includes('1234') && !stored.includes('Alquiler'), 'no se guardan importes ni textos');
    storage.setItem('pat_token', token('luis'));
    assert.notEqual(createIntent('movement').keyFor(payload), first, 'otro usuario, otra clave');
    storage.setItem('pat_token', token('ana'));
    afterReload.settle();
    assert.notEqual(createIntent('movement').keyFor(payload), first, 'tras confirmar, una operación igual es nueva');
  } finally {
    Object.assign(globalThis, { localStorage: previous });
  }
});

test('B027: una operación sin respuesta conserva su clave mientras el servidor recuerde su resultado (no 24 h)', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, String(v)); }, removeItem: (k: string) => { data.delete(k); } };
  const token = `x.${Buffer.from(JSON.stringify({ userId: 'ana' })).toString('base64url')}.y`;
  const previous = (globalThis as { localStorage?: unknown }).localStorage;
  const realNow = Date.now;
  Object.assign(globalThis, { localStorage: storage });
  try {
    storage.setItem('pat_token', token);
    assert.equal(INTENT_TTL_MS, 30 * 24 * 60 * 60 * 1000, 'igual que IDEMPOTENCY_TTL_MS del servidor');
    const payload = ['new', { amount: 50 }];
    const first = createIntent('movement').keyFor(payload);
    const start = realNow();
    Date.now = () => start + 2 * 24 * 60 * 60 * 1000;
    assert.equal(createIntent('movement').keyFor(payload), first, 'dos días después, misma clave: el servidor devuelve lo que ya guardó');
    Date.now = () => start + INTENT_TTL_MS + 60_000;
    assert.notEqual(createIntent('movement').keyFor(payload), first, 'pasado el plazo del servidor, es otra operación');
    Date.now = realNow;
    for (let index = 0; index < INTENT_MAX + 20; index += 1) createIntent('movement').keyFor(['otra', index]);
    const stored = JSON.parse(data.get('pat_intents:ana') || '{}') as Record<string, unknown>;
    assert.ok(Object.keys(stored).length <= INTENT_MAX + 1, 'el almacenamiento no crece sin límite');
  } finally {
    Date.now = realNow;
    Object.assign(globalThis, { localStorage: previous });
  }
});
