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
  // MACROFASE 03 (2.1): corregir solo el significado financiero.
  ['PATCH', /^\/api\/movements\/[a-f0-9]{24}\/flow$/i],
  ['POST', /^\/api\/limits$/],
  // Cancelar es idempotente en el servidor: cancelar una orden ya cancelada devuelve la orden.
  ['POST', /^\/api\/limits\/[a-f0-9]{24}\/cancel$/i],
  ['POST', /^\/api\/limits\/[a-f0-9]{24}\/undo$/i],
  // 3.D (B027): cuentas, piezas y apuntes de cartera que mueven patrimonio.
  ['POST', /^\/api\/accounts$/],
  ['POST', /^\/api\/accounts\/split$/],
  ['PATCH', /^\/api\/accounts\/[a-f0-9]{24}$/i],
  ['POST', /^\/api\/holdings$/],
  ['PATCH', /^\/api\/holdings\/[a-f0-9]{24}$/i],
  ['POST', /^\/api\/wallets\/[a-f0-9]{24}\/entries$/i],
  ['POST', /^\/api\/wallets\/import$/],
  ['POST', /^\/api\/plans\/tique$/],
  // 3.G (RF7): finanzas compartidas que mueven dinero o patrimonio.
  ['POST', /^\/api\/extras$/],
  ['POST', /^\/api\/plans\/[a-f0-9]{24}\/gasto$/i],
  ['DELETE', /^\/api\/plans\/[a-f0-9]{24}\/gasto\/[a-f0-9]{24}$/i],
  // B032: editar un gasto ya cargado cambia su movimiento y el saldo de quien pagó.
  ['PATCH', /^\/api\/plans\/[a-f0-9]{24}\/gasto\/[a-f0-9]{24}$/i],
  // B027 (cierre): planes. Crear, fijos y extras añaden; compra, tanda, confirmar, apuntes y liquidación cambian
  // estado con efectos (precio del momento, avisos). `mark`, `pot` y editar una tanda son idempotentes por sí mismos.
  ['POST', /^\/api\/plans$/],
  ['POST', /^\/api\/plans\/[a-f0-9]{24}\/(compra|settle|entry|fixed|extra)$/i],
  ['DELETE', /^\/api\/plans\/[a-f0-9]{24}\/tanda\/[A-Za-z0-9_-]{1,40}$/i],
  ['POST', /^\/api\/plans\/[a-f0-9]{24}\/liquidacion\/[a-f0-9]{24}\/(pagado|recibido|no-recibido)$/i],
  ['POST', /^\/api\/plans\/[a-f0-9]{24}\/gasto\/[a-f0-9]{24}\/aceptar$/i],
  // 5.A (MACROFASE 02): bienes, deudas y sus valoraciones.
  ['POST', /^\/api\/wealth\/items$/],
  ['PATCH', /^\/api\/wealth\/items\/[a-f0-9]{24}$/i],
  ['POST', /^\/api\/wealth\/items\/[a-f0-9]{24}\/valuations(\/[a-f0-9]{24}\/(correct|void))?$/i],
  // 5.C: planificación (categorías, presupuestos y estado de fijos). No mueven dinero, pero no deben duplicarse.
  ['POST', /^\/api\/finance\/(categories|budgets|fixed\/state)$/],
  ['PATCH', /^\/api\/finance\/budgets\/[a-f0-9]{24}$/i],
  // 5.D: datos de un objetivo (tipo, estado, prioridad, meses del fondo).
  ['PATCH', /^\/api\/planning\/goals\/[a-f0-9]{24}$/i],
  // 5.E: lote de importación (atómico) y deshacerlo.
  ['POST', /^\/api\/imports$/],
  ['DELETE', /^\/api\/imports\/[a-f0-9]{24}$/i],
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

/** Huella corta del contenido (FNV-1a de 53 bits). Se guarda la huella, nunca los datos. */
function fingerprint(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 16777619);
    h2 = Math.imul(h2 ^ code, 2246822519);
  }
  return (((h2 >>> 0) & 0x1fffff) * 0x100000000 + (h1 >>> 0)).toString(36);
}

/**
 * B027 (cierre de la etapa 03): la clave pendiente vive lo mismo que su resultado en el servidor (30 días,
 * `IDEMPOTENCY_TTL_MS`). Con 24 h, una operación cuyo resultado no llegó podía repetirse al día siguiente con una
 * clave nueva y apuntarse dos veces. Mientras la clave exista, repetir lo mismo devuelve lo que ya se guardó.
 * Solo se guarda la huella y la clave (nunca importes, cuentas ni datos de la operación).
 */
export const INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Pendientes como mucho por usuario: las más antiguas se olvidan primero. */
export const INTENT_MAX = 100;

/** Usuario de la sesión (del token), para no mezclar intenciones entre cuentas del mismo navegador. */
function sessionUser(): string {
  try {
    const token = globalThis.localStorage?.getItem('pat_token') || '';
    const payload = token.split('.')[1];
    if (!payload) return '';
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { userId?: string };
    return typeof json.userId === 'string' ? json.userId : '';
  } catch {
    return '';
  }
}

type Stored = Record<string, { key: string; at: number }>;

function readStore(slot: string): Stored {
  try {
    const raw = globalThis.localStorage?.getItem(slot);
    const data = raw ? (JSON.parse(raw) as Stored) : {};
    const now = Date.now();
    for (const [id, entry] of Object.entries(data)) if (!entry || now - entry.at > INTENT_TTL_MS) delete data[id];
    const live = Object.entries(data).sort((left, right) => right[1].at - left[1].at);
    for (const [id] of live.slice(INTENT_MAX)) delete data[id];
    return data;
  } catch {
    return {};
  }
}

function writeStore(slot: string, data: Stored) {
  try {
    if (Object.keys(data).length) globalThis.localStorage?.setItem(slot, JSON.stringify(data));
    else globalThis.localStorage?.removeItem(slot);
  } catch {
    /* sin almacenamiento: queda la memoria de esta pantalla */
  }
}

/**
 * Intención de una operación. Con `scope` (p. ej. 'movement'), la clave pendiente se conserva también si se recarga
 * la app (24 h, por usuario, solo huella + clave): repetir la misma operación tras perder la respuesta recupera el
 * resultado en vez de duplicarla. Al confirmar (`settle`) se olvida: la siguiente, aunque sea idéntica, es nueva.
 */
export function createIntent(scope = ''): Intent {
  const keys = new Map<string, string>();
  const user = scope ? sessionUser() : '';
  const slot = scope && user ? `pat_intents:${user}` : '';
  return {
    keyFor(payload: unknown) {
      const id = JSON.stringify(stable(payload));
      let key = keys.get(id);
      if (key) return key;
      const print = slot ? `${scope}:${fingerprint(id)}` : '';
      if (slot) {
        const stored = readStore(slot);
        if (stored[print]) key = stored[print].key;
      }
      if (!key) key = newIdempotencyKey();
      keys.set(id, key);
      if (slot) {
        const stored = readStore(slot);
        stored[print] = { key, at: stored[print]?.at ?? Date.now() };
        writeStore(slot, stored);
      }
      return key;
    },
    settle() {
      if (slot) {
        const stored = readStore(slot);
        for (const id of keys.keys()) delete stored[`${scope}:${fingerprint(id)}`];
        writeStore(slot, stored);
      }
      keys.clear();
    },
  };
}
