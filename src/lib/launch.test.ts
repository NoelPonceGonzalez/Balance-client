import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { forgetLaunch, lockHint, rememberLaunch, setChromeColor, ENTRY_COLOR } from './launch.ts';

function memory(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map };
}

test('las pistas del arranque no guardan nada personal y se borran al salir', () => {
  const s = memory({ pat_token: 't' });
  rememberLaunch({ theme: 'dark', lock: true, name: 'Ana', email: 'a@x.es' } as never, s);
  assert.deepEqual([...s.map.keys()].sort(), ['pat_lock', 'pat_theme', 'pat_token']);
  assert.equal(s.getItem('pat_theme'), 'dark');
  assert.equal(lockHint(s), true);
  rememberLaunch({ theme: 'system', lock: false }, s);
  assert.equal(lockHint(s), false);
  rememberLaunch({ theme: 'light', lock: true }, s);
  forgetLaunch(s);
  assert.equal(s.getItem('pat_theme'), null);
  assert.equal(lockHint(s), false);
});

test('sin sesión guardada nunca se adelanta el código de acceso', () => {
  assert.equal(lockHint(memory({ pat_lock: '1' })), false);
  assert.equal(lockHint(memory({ pat_token: 't' })), false);
});

// /boot.js real, con un documento simulado: qué tema y qué color deja antes del primer dibujo.
function boot(storage: Record<string, string>, systemDark: boolean) {
  const classes = new Set<string>();
  const metas = [{ content: '', setAttribute(_: string, v: string) { this.content = v; } }, { content: '', setAttribute(_: string, v: string) { this.content = v; } }];
  const document = { documentElement: { classList: { add: (c: string) => classes.add(c) }, style: { colorScheme: '' } }, querySelectorAll: () => metas };
  const window = { matchMedia: () => ({ matches: systemDark }) };
  const localStorage = { getItem: (k: string) => storage[k] ?? null };
  vm.runInNewContext(readFileSync(new URL('../../public/boot.js', import.meta.url), 'utf8'), { document, window, localStorage });
  return { classes: [...classes], scheme: document.documentElement.style.colorScheme, color: metas[0].content };
}

test('boot.js: el tema guardado manda sobre el del sistema solo si hay sesión', () => {
  assert.deepEqual(boot({ pat_token: 't', pat_theme: 'dark' }, false), { classes: ['dark'], scheme: 'dark', color: ENTRY_COLOR.dark });
  assert.deepEqual(boot({ pat_token: 't', pat_theme: 'light' }, true), { classes: ['light'], scheme: 'light', color: ENTRY_COLOR.light });
  assert.deepEqual(boot({ pat_token: 't', pat_theme: 'system' }, true).classes, ['dark']);
  assert.deepEqual(boot({ pat_theme: 'dark' }, false).classes, ['light']);
  assert.deepEqual(boot({}, true).classes, ['dark']);
});

test('el arranque usa un solo color: index.html y boot.js coinciden; el manifest conserva el del icono', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8'));
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  // El manifest sigue en blanco a propósito: es el fondo del icono oficial (negro sobre blanco) y lo que Android
  // pinta detrás de él en su propia pantalla de arranque. Lo que controla Balance empieza en index.html.
  assert.equal(manifest.background_color, '#ffffff');
  assert.ok(html.includes(`background: ${ENTRY_COLOR.light}`));
  assert.ok(html.includes(`background: ${ENTRY_COLOR.dark}`));
  assert.ok(html.includes('<script src="/boot.js"></script>'));
  assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(html), 'sin scripts en línea (CSP)');
  assert.ok(!html.includes('#ffffff'), 'sin caja blanca en el arranque');
  assert.equal((html.match(/apple-touch-startup-image/g) || []).length, 18);
});

test('color de la barra del sistema', () => {
  const metas = [{ v: '', setAttribute(_: string, v: string) { this.v = v; } }];
  setChromeColor('entry', true, { querySelectorAll: () => metas } as never);
  assert.equal(metas[0].v, ENTRY_COLOR.dark);
  setChromeColor('app', false, { querySelectorAll: () => metas } as never);
  assert.equal(metas[0].v, '#f2f2f7');
});
