/**
 * Idempotencia de las operaciones financieras (B018), lado del cliente.
 *
 * Cada intención de operación (un guardado concreto) lleva una clave única. La misma clave viaja en todos sus
 * reintentos —los automáticos de `api()` y el del usuario al volver a tocar «Guardar» con los mismos datos— y el
 * servidor devuelve el resultado guardado en lugar de apuntar la operación otra vez. Una operación nueva, aunque
 * sea idéntica (dos compras iguales), lleva otra clave.
 */

/** Escrituras que el servidor reconoce por su clave: solo estas se reintentan solas. */
const IDEMPOTENT_WRITES: [string, RegExp][] = [
  ['POST', /^\/api\/movements$/],
  ['POST', /^\/api\/movements\/swap$/],
  ['PATCH', /^\/api\/movements\/[a-f0-9]{24}$/i],
  ['DELETE', /^\/api\/movements\/[a-f0-9]{24}$/i],
  ['POST', /^\/api\/limits$/],
  // Cancelar es idempotente en el servidor: cancelar una orden ya cancelada devuelve la orden.
  ['POST', /^\/api\/limits\/[a-f0-9]{24}\/cancel$/i],
  // 3.D (B027): cuentas, piezas y apuntes de cartera que mueven patrimonio.
  ['POST', /^\/api\/accounts$/],
  ['POST', /^\/api\/accounts\/split$/],
  ['PATCH', /^\/api\/accounts\/[a-f0-9]{24}$/i],
  ['POST', /^\/api\/holdings$/],
  ['PATCH', /^\/api\/holdings\/[a-f0-9]{24}$/i],
  ['POST', /^\/api\/wallets\/[a-f0-9]{24}\/entries$/i],
];

export function idempotentWrite(method: string, path: string): boolean {
  const verb = method.toUpperCase();
  const route = path.split(/[?#]/)[0];
  return IDEMPOTENT_WRITES.some(([allowed, pattern]) => allowed === verb && pattern.test(route));
}

/** UUID v4. `randomUUID` no existe fuera de HTTPS (el móvil contra la IP del PC): entonces `getRandomValues`. */
export function newIdempotencyKey(): string {
  const source = globalThis.crypto;
  if (source && typeof source.randomUUID === 'function') {
    try {
      return source.randomUUID();
    } catch {
      /* contexto no seguro: se genera a mano */
    }
  }
  const bytes = new Uint8Array(16);
  if (source && typeof source.getRandomValues === 'function') source.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function stable(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(stable);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const item = (value as Record<string, unknown>)[key];
    if (item !== undefined) out[key] = stable(item);
  }
  return out;
}

export interface Intent {
  /** La clave de esta operación: la misma mientras los datos no cambien y no se haya confirmado. */
  keyFor(payload: unknown): string;
  /** El servidor confirmó: la siguiente operación, aunque sea idéntica, es otra. */
  settle(): void;
}

export function createIntent(): Intent {
  const keys = new Map<string, string>();
  return {
    keyFor(payload: unknown) {
      const id = JSON.stringify(stable(payload));
      let key = keys.get(id);
      if (!key) {
        key = newIdempotencyKey();
        keys.set(id, key);
      }
      return key;
    },
    settle() {
      keys.clear();
    },
  };
}
