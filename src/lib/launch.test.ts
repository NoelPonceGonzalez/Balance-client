import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { forgetLaunch, rememberLaunch, setChromeColor, ENTRY_COLOR } from './launch.ts';

function memory(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map };
}

test('la pista del arranque no guarda nada personal y se borra al salir', () => {
  const s = memory({ pat_token: 't', pat_lock: '1' });
  rememberLaunch({ theme: 'dark', lock: true, name: 'Ana', email: 'a@x.es' } as never, s);
  // M06.5.B: solo el tema. La pista del código de acceso de la versión anterior se retira.
  assert.deepEqual([...s.map.keys()].sort(), ['pat_theme', 'pat_token']);
  assert.equal(s.getItem('pat_theme'), 'dark');
  forgetLaunch(s);
  assert.equal(s.getItem('pat_theme'), null);
});

test('M06.5.B: el código de acceso no se adelanta a la validación de la sesión', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const waiting = app.slice(app.indexOf('if (!ready) {'), app.indexOf('if (offline && !user)'));
  assert.ok(waiting.length > 0 && waiting.length < 600);
  assert.ok(!waiting.includes('AppLock'), 'mientras se valida la sesión no se enseña el código');
  assert.ok(/return null;/.test(waiting));
  assert.ok(!app.includes('lockHint'));
});

// /boot.js real, con un documento simulado: qué tema y qué color deja antes del primer dibujo.
function boot(storage: Record<string, string>, systemDark: boolean) {
  const classes = new Set<string>();
  const metas = [{ content: '', setAttribute(_: string, v: string) { this.content = v; } }, { content: '', setAttribute(_: string, v: string) { this.content = v; } }];
  const document = { documentElement: { classList: { add: (c: string) => classes.add(c) }, style: { colorScheme: '' } }, querySelectorAll: () => metas };
  const window = { matchMedia: () => ({ matches: systemDark }) };
  const localStorage = { getItem: (k: string) => storage[k] ?? null };
  vm.runInNewContext(readFileSync(new URL('../../public/boot.js', import.meta.url), 'utf8'), { document, window, localStorage, atob });
  return { classes: [...classes], scheme: document.documentElement.style.colorScheme, color: metas[0].content };
}

const jwt = (exp: number) => `x.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.y`;
const NOW = Math.floor(Date.now() / 1000);

test('boot.js: el tema guardado manda sobre el del sistema solo si hay sesión viva', () => {
  assert.deepEqual(boot({ pat_token: 't', pat_theme: 'dark' }, false), { classes: ['dark'], scheme: 'dark', color: ENTRY_COLOR.dark });
  assert.deepEqual(boot({ pat_token: 't', pat_theme: 'light' }, true), { classes: ['light'], scheme: 'light', color: ENTRY_COLOR.light });
  assert.deepEqual(boot({ pat_token: 't', pat_theme: 'system' }, true).classes, ['dark']);
  assert.deepEqual(boot({ pat_token: jwt(NOW + 3600), pat_theme: 'dark' }, false).classes, ['dark']);
});

test('M06.5.B: sin sesión o con la sesión caducada se arranca en claro, como la entrada', () => {
  assert.deepEqual(boot({ pat_theme: 'dark' }, false).classes, ['light']);
  assert.deepEqual(boot({}, true), { classes: ['light'], scheme: 'light', color: ENTRY_COLOR.light });
  assert.deepEqual(boot({ pat_token: jwt(NOW - 60), pat_theme: 'dark' }, true).classes, ['light']);
  // Con renovación de sesión (M06), un token de acceso vencido no significa sesión caducada.
  assert.deepEqual(boot({ pat_token: jwt(NOW - 60), pat_refresh: 'r', pat_theme: 'dark' }, false).classes, ['dark']);
});

test('el arranque usa un solo color: blanco puro en claro y negro en oscuro, en index.html, boot.js y el manifest', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8'));
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  // El manifest es el fondo del icono oficial (negro sobre blanco) y lo que Android pinta en su propia pantalla
  // de arranque; desde M06.5.B el arranque claro de Balance es ese mismo blanco.
  assert.equal(manifest.background_color, '#ffffff');
  assert.equal(ENTRY_COLOR.light, manifest.background_color);
  assert.equal(ENTRY_COLOR.dark, '#000000');
  const bootJs = readFileSync(new URL('../../public/boot.js', import.meta.url), 'utf8');
  assert.ok(bootJs.includes(`'${ENTRY_COLOR.dark}' : '${ENTRY_COLOR.light}'`));
  assert.ok(!/f6f3ee|0c0b0a/i.test(html + bootJs), 'sin el color crema de la primera candidata');
  assert.ok(html.includes(`background: ${ENTRY_COLOR.light}`));
  assert.ok(html.includes(`background: ${ENTRY_COLOR.dark}`));
  assert.ok(html.includes('<script src="/boot.js"></script>'));
  assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(html), 'sin scripts en línea (CSP)');
  const bootMark = html.slice(html.indexOf('<div id="boot"'), html.indexOf('<div id="root"'));
  assert.ok(!/<rect|background|border-radius|box-shadow|animation/.test(bootMark), 'el logo va sin caja y sin animación');
  assert.equal((bootMark.match(/<svg/g) || []).length, 1, 'un solo logo');
  assert.equal((html.match(/apple-touch-startup-image/g) || []).length, 18);
});

test('color de la barra del sistema', () => {
  const metas = [{ v: '', setAttribute(_: string, v: string) { this.v = v; } }];
  setChromeColor('entry', true, { querySelectorAll: () => metas } as never);
  assert.equal(metas[0].v, ENTRY_COLOR.dark);
  setChromeColor('app', false, { querySelectorAll: () => metas } as never);
  assert.equal(metas[0].v, '#f2f2f7');
});
