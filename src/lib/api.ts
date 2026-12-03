import { idempotentWrite, newIdempotencyKey } from './idempotency';
import { hasRefresh, refreshSession, secondsLeft } from './session';
import { demoActive, DEMO_WRITE_ERROR } from './demo';

export function keepGate(gate: string | undefined) {
  if (!gate) return;
  sessionStorage.setItem('pat_gate', gate);
  sessionStorage.setItem('pat_open', '1');
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const writeListeners = new Set<() => void>();

/** Avisa tras cada escritura que llega al servidor (POST/PUT/PATCH/DELETE): lib/query.ts vacía su caché. */
export function onApiWrite(listener: () => void): () => void {
  writeListeners.add(listener);
  return () => { writeListeners.delete(listener); };
}

// Peticiones en curso (Bloque E): las precargas en segundo plano esperan a que no haya ninguna.
let inflight = 0;
export function apiIdle(): boolean {
  return inflight === 0;
}

export type ApiOptions = RequestInit & {
  /** Clave de la intención (B018). Si falta en una escritura idempotente, `api()` crea una para sus reintentos. */
  idempotencyKey?: string;
};

function withKey(init: RequestInit, key: string): RequestInit {
  const headers = new Headers(init.headers);
  headers.set('Idempotency-Key', key);
  return { ...init, headers };
}

/**
 * Lecturas: hasta 4 intentos ante estado 0 o 500, como siempre.
 * Escrituras (B018): solo se repiten solas si el servidor las reconoce por su clave de idempotencia (movimientos y
 * órdenes límite), y siempre con la misma clave; así un reintento tras perder la respuesta no duplica. PUT y DELETE
 * son idempotentes por definición y se reintentan como antes. El resto de POST y PATCH se envía una sola vez.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { idempotencyKey, ...init } = options;
  const method = (init.method || 'GET').toUpperCase();
  const read = method === 'GET' || method === 'HEAD';
  const keyed = !read && idempotentWrite(method, path);
  const key = keyed ? idempotencyKey || newIdempotencyKey() : idempotencyKey;
  const request = key ? withKey(init, key) : init;
  const tries = read || keyed || method === 'PUT' || method === 'DELETE' ? 4 : 1;
  let last: unknown;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try {
      return await apiOnce<T>(path, request);
    } catch (error) {
      last = error;
      const status = error instanceof ApiError ? error.status : 0;
      if ((status !== 0 && status !== 500) || (error instanceof ApiError && error.code === 'timeout')) throw error;
      if (attempt === tries - 1) break;
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
  throw last;
}

async function apiOnce<T>(path: string, options: RequestInit): Promise<T> {
  inflight += 1;
  try {
    return await apiRequest<T>(path, options);
  } finally {
    inflight -= 1;
  }
}

async function apiRequest<T>(path: string, options: RequestInit, renewed = false): Promise<T> {
  // MACROFASE 08 (E.4): en el modo de ejemplo nada sale hacia el servidor y nada se guarda.
  if (demoActive()) {
    const verb = (options.method || 'GET').toUpperCase();
    if (verb !== 'GET' && verb !== 'HEAD') throw new ApiError(DEMO_WRITE_ERROR, 403, 'demo');
    const { demoResponse } = await import('@/demo/responder');
    return demoResponse<T>(path);
  }
  // MACROFASE 06 (B): con sesiones activadas en el servidor, renueva antes de que caduque (sin ellas, no hace nada).
  if (!renewed && !path.startsWith('/api/auth/') && hasRefresh() && secondsLeft(localStorage.getItem('pat_token')) < 30) await refreshSession();
  const token = localStorage.getItem('pat_token');
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const gate = sessionStorage.getItem('pat_gate');
  if (gate) headers.set('X-Balance-Gate', gate);
  const signal = options.signal ?? AbortSignal.timeout(options.body ? 45_000 : 20_000);
  let response: Response;
  try {
    response = await fetch(path, { ...options, headers, signal });
  } catch (error) {
    const timedOut = error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new ApiError(timedOut ? 'El servidor ha tardado demasiado.' : 'No hay conexión con el servidor. Comprueba que la API esté en marcha.', 0, timedOut ? 'timeout' : 'offline');
  }
  const method = (options.method || 'GET').toUpperCase();
  // Con respuesta (correcta o no) la escritura pudo aplicarse: nada guardado antes vale ya.
  if (method !== 'GET' && method !== 'HEAD') writeListeners.forEach((listener) => listener());
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (!renewed && data.code === 'expired' && hasRefresh() && (await refreshSession())) return apiRequest<T>(path, options, true);
    // MACROFASE 08 (G.4): herramienta no incluida en el plan → aviso contextual (components/commerce/Paywall).
    if (data.code === 'feature_locked') window.dispatchEvent(new CustomEvent('pat-paywall', { detail: { feature: String(data.feature || ''), upgradeTo: data.upgradeTo ?? null } }));
    if (data.code === 'lock') {
      sessionStorage.removeItem('pat_gate');
      window.dispatchEvent(new Event('pat-lock'));
    }
    throw new ApiError(data.error || 'No se ha podido completar.', response.status, data.code);
  }
  return data as T;
}
