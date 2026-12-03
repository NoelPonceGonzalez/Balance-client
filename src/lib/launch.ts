/**
 * MACROFASE 06.5 (F): arranque. Dos pistas locales, sin datos personales ni financieros, para pintar bien desde el
 * primer fotograma: el tema elegido (lo lee /boot.js antes de dibujar) y si la cuenta tiene código de acceso (para
 * enseñar el teclado del código mientras el servidor valida la sesión). Ninguna da acceso a nada: la sesión y el
 * código se siguen comprobando en el servidor, y si la sesión no vale se vuelve a la entrada.
 */
type Theme = 'light' | 'dark' | 'system';
const THEME = 'pat_theme';
const LOCK = 'pat_lock';
export const ENTRY_COLOR = { light: '#f6f3ee', dark: '#0c0b0a' } as const;
export const APP_COLOR = { light: '#f2f2f7', dark: '#000000' } as const;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const store = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);

export function rememberLaunch(user: { theme?: Theme; lock?: boolean | null }, storage: Store | null = store()): void {
  try {
    storage?.setItem(THEME, user.theme || 'system');
    if (user.lock === true) storage?.setItem(LOCK, '1');
    else storage?.removeItem(LOCK);
  } catch {
    /* almacenamiento lleno o bloqueado: el arranque sigue con el tema del sistema */
  }
}

export function forgetLaunch(storage: Store | null = store()): void {
  try {
    storage?.removeItem(THEME);
    storage?.removeItem(LOCK);
  } catch {
    /* nada */
  }
}

/** ¿Se puede enseñar ya el código de acceso? Solo con sesión guardada y código activado la última vez. */
export function lockHint(storage: Store | null = store()): boolean {
  try {
    return Boolean(storage?.getItem('pat_token')) && storage?.getItem(LOCK) === '1';
  } catch {
    return false;
  }
}

/** Color de la barra del sistema: el de la entrada (arranque, acceso, código) o el de la app. */
export function setChromeColor(kind: 'entry' | 'app', dark: boolean, doc: Document | null = typeof document === 'undefined' ? null : document): void {
  const color = (kind === 'entry' ? ENTRY_COLOR : APP_COLOR)[dark ? 'dark' : 'light'];
  doc?.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', color));
}
