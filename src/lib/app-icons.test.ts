/**
 * MACROFASE 03.5 (C) — Icono oficial: negro sobre blanco, desde una sola fuente (los trazos de brand-mark.ts), con
 * las dimensiones que declaran el manifest y el HTML, sin transparencia donde el sistema no la quiere y sin esquinas.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (file: string) => fs.readFileSync(new URL(file, root));
/** Ancho, alto y tipo de color de un PNG (IHDR). Tipo 2 = RGB sin alfa; 6 = RGBA. */
const png = (file: string) => {
  const data = read(file);
  assert.equal(data.subarray(1, 4).toString('latin1'), 'PNG', file);
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), color: data[25] };
};

test('manifest: iconos declarados con su tamaño real, «any» y «maskable» por separado', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest').toString('utf8')) as { icons: { src: string; sizes: string; type: string; purpose: string }[]; background_color: string };
  assert.equal(manifest.background_color.toLowerCase(), '#ffffff');
  const purposes = new Set<string>();
  for (const icon of manifest.icons) {
    const info = png(`public${icon.src}`);
    assert.equal(`${info.width}x${info.height}`, icon.sizes, icon.src);
    assert.equal(icon.type, 'image/png');
    assert.equal(info.color, 2, `${icon.src}: sin transparencia`);
    purposes.add(`${icon.purpose}:${icon.sizes}`);
  }
  for (const need of ['any:192x192', 'any:512x512', 'maskable:192x192', 'maskable:512x512']) assert.ok(purposes.has(need), need);
});

test('HTML: favicon y icono de iOS (180 px, opaco) existen', () => {
  const html = read('index.html').toString('utf8');
  for (const match of html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="([^"]+)"/g)) assert.ok(fs.existsSync(new URL(`public${match[1]}`, root)), match[1]);
  const apple = png('public/icons/apple-touch-icon.png');
  assert.deepEqual([apple.width, apple.height, apple.color], [180, 180, 2]);
  assert.match(html, /apple-touch-icon" sizes="180x180" href="\/icons\/apple-touch-icon\.png"/);
});

test('una sola fuente: el SVG maestro y el favicon llevan los trazos oficiales, negro sobre blanco y sin efectos', () => {
  const source = read('src/lib/brand-mark.ts').toString('utf8');
  const paths = [...source.matchAll(/(?:post|beam|left|right): '([^']+)'/g)].map((m) => m[1]);
  assert.equal(paths.length, 4);
  for (const file of ['public/icons/icon.svg', 'public/favicon.svg']) {
    const svg = read(file).toString('utf8');
    for (const d of paths) assert.ok(svg.includes(`d="${d}"`), `${file}: trazo oficial`);
    assert.ok(svg.includes('fill="#FFFFFF"') && svg.includes('stroke="#000000"'), file);
    assert.ok(!/gradient|filter|<text|opacity/i.test(svg), `${file}: sin degradados, sombras ni texto`);
  }
  assert.ok(!/ rx=/.test(read('public/icons/icon.svg').toString('utf8')), 'el icono de la app no lleva esquinas: las pone el sistema');
});

test('insignia de notificación: silueta con transparencia; el service worker usa el icono y la insignia oficiales', () => {
  assert.deepEqual(png('public/icons/badge-96.png'), { width: 96, height: 96, color: 6 });
  const sw = read('public/sw.js').toString('utf8');
  assert.ok(sw.includes("absolute('/icons/icon-192.png')") && sw.includes("absolute('/icons/badge-96.png')"));
});
