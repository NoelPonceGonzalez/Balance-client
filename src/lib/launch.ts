/**
 * MACROFASE 06.5 (F) y 06.5.B (1.2): arranque. Una sola pista local, sin datos personales ni financieros, para pintar
 * bien desde el primer fotograma: el tema elegido (lo lee /boot.js antes de dibujar). No da acceso a nada.
 * El código de acceso ya no se adelanta: hasta que el servidor confirma que la sesión vale solo se ve el arranque,
 * así una sesión caducada va directa a la entrada sin pasar por el teclado del código.
 */
type Theme = 'light' | 'dark' | 'system';
const THEME = 'pat_theme';
/** Pista retirada en M06.5.B: se borra si quedó guardada de una versión anterior. */
const OLD_LOCK = 'pat_lock';
/** Blanco puro en claro (fondo del icono oficial) y el negro de la app en oscuro: del arranque al Resumen sin cambio de color. */
export const ENTRY_COLOR = { light: '#ffffff', dark: '#000000' } as const;
export const APP_COLOR = { light: '#f2f2f7', dark: '#000000' } as const;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const store = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);

export function rememberLaunch(user: { theme?: Theme }, storage: Store | null = store()): void {
  try {
    storage?.setItem(THEME, user.theme || 'system');
    storage?.removeItem(OLD_LOCK);
  } catch {
    /* almacenamiento lleno o bloqueado: el arranque sigue con el tema del sistema */
  }
}

export function forgetLaunch(storage: Store | null = store()): void {
  try {
    storage?.removeItem(THEME);
    storage?.removeItem(OLD_LOCK);
  } catch {
    /* nada */
  }
}

/** Color de la barra del sistema: el de la entrada (arranque, acceso, código) o el de la app. */
export function setChromeColor(kind: 'entry' | 'app', dark: boolean, doc: Document | null = typeof document === 'undefined' ? null : document): void {
  const color = (kind === 'entry' ? ENTRY_COLOR : APP_COLOR)[dark ? 'dark' : 'light'];
  doc?.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', color));
}
