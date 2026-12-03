/**
 * MACROFASE 08 (E.4) — Modo de ejemplo. Balance con datos sintéticos para probarlo sin cuenta o sin tocar la tuya.
 * Nunca se mezcla con datos reales: mientras está activo, `api()` no habla con el servidor (responde
 * src/demo/responder.ts, cargado aparte) y no se guarda nada. Vive en sessionStorage: se acaba al cerrar la
 * pestaña o al pulsar «Salir». Entrar y salir recargan la app para que ninguna caché cruce de un modo al otro.
 */
import type { User } from './types';

const KEY = 'pat_demo';

export function demoActive(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function enterDemo(): void {
  sessionStorage.setItem(KEY, '1');
  sessionStorage.removeItem('pat_section');
  window.location.reload();
}

export function leaveDemo(): void {
  sessionStorage.removeItem(KEY);
  sessionStorage.removeItem('pat_section');
  window.location.reload();
}

export const DEMO_USER: User = { id: 'demo', name: 'Ejemplo', username: 'ejemplo', email: 'datos de ejemplo', theme: 'system', timezone: 'Europe/Madrid' };

export const DEMO_WRITE_ERROR = 'En el modo de ejemplo no se guarda nada. Sal del ejemplo para usar tu cuenta.';
