/**
 * MACROFASE 06 (B): sesión del navegador.
 *
 * Hoy el servidor da un token de 365 días y nada más: este módulo solo lo guarda, como siempre.
 * Si el servidor activa las sesiones (AUTH_SESSIONS=on), también llega un token de renovación y el de acceso
 * dura minutos: entonces se renueva solo, una vez por pestaña aunque fallen varias peticiones a la vez, y si
 * otra pestaña se adelanta se relee el token que dejó.
 */
const TOKEN = 'pat_token';
const REFRESH = 'pat_refresh';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function store(): Store | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function storeSession(data: { token: string; refreshToken?: string }, storage: Store | null = store()): void {
  if (!storage) return;
  storage.setItem(TOKEN, data.token);
  if (data.refreshToken) storage.setItem(REFRESH, data.refreshToken);
}

export function clearSession(storage: Store | null = store()): void {
  storage?.removeItem(TOKEN);
  storage?.removeItem(REFRESH);
}

export function hasRefresh(storage: Store | null = store()): boolean {
  return Boolean(storage?.getItem(REFRESH));
}

/** Segundos de vida que le quedan a un JWT (sin comprobar la firma: solo para decidir si renovar antes). */
export function secondsLeft(token: string | null, nowMs = Date.now()): number {
  if (!token) return 0;
  try {
    const part = token.split('.')[1] || '';
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return typeof json.exp === 'number' ? json.exp - Math.floor(nowMs / 1000) : Infinity;
  } catch {
    return Infinity;
  }
}

let pending: Promise<boolean> | null = null;

/**
 * Renueva la sesión. Devuelve true si hay un token de acceso utilizable al terminar.
 * Sin token de renovación (el modo de siempre) no hace nada y devuelve false.
 */
export function refreshSession(fetcher: typeof fetch = fetch, storage: Store | null = store(), wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<boolean> {
  if (!storage?.getItem(REFRESH)) return Promise.resolve(false);
  if (pending) return pending;
  pending = (async () => {
    const before = storage.getItem(REFRESH);
    try {
      const response = await fetcher('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Balance-Refresh': '1' },
        body: JSON.stringify({ refreshToken: before }),
      });
      const data = (await response.json().catch(() => ({}))) as { token?: string; refreshToken?: string; code?: string };
      if (response.ok && data.token) {
        storeSession({ token: data.token, refreshToken: data.refreshToken }, storage);
        return true;
      }
      if (response.status === 409) {
        // Otra pestaña está renovando: su token aparecerá en el almacenamiento compartido.
        await wait(700);
        return storage.getItem(REFRESH) !== before;
      }
      if (response.status === 401) storage.removeItem(REFRESH);
      return false;
    } catch {
      return false;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** Antes de una petición que no se puede repetir con facilidad (streaming), renueva si queda menos de un minuto. */
export async function freshToken(fetcher: typeof fetch = fetch, storage: Store | null = store()): Promise<string | null> {
  const token = storage?.getItem(TOKEN) ?? null;
  if (token && hasRefresh(storage) && secondsLeft(token) < 60) await refreshSession(fetcher, storage);
  return storage?.getItem(TOKEN) ?? null;
}
