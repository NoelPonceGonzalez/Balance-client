// Iconos de Balance desde una única fuente: los trazos oficiales de la balanza (src/lib/brand-mark.ts → SCALE_PATHS).
// Negro #000000 sobre blanco #FFFFFF, sin degradados, sombras, texto ni esquinas redondeadas (las pone cada sistema).
// Uso (necesita `sharp`, que NO es dependencia del proyecto): node scripts/make-icons.mjs [dir-cliente]
// Sin `sharp` se generan solo los SVG. Los PNG generados están en public/icons y se versionan.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), '..'));
const source = fs.readFileSync(path.join(ROOT, 'src/lib/brand-mark.ts'), 'utf8');
const pick = (name) => { const m = source.match(new RegExp(`${name}: '([^']+)'`)); if (!m) throw new Error(`Falta el trazo ${name}`); return m[1]; };
const PATHS = ['post', 'beam', 'left', 'right'].map(pick);
// Caja del símbolo en su cuadrícula de 32: x 5,4–26,6 · y 6,5–25 (centro 16 · 15,75), más medio trazo.
const BOX = { cx: 16, cy: 15.75, w: 21.2 };

/** SVG cuadrado de lado `size`: el símbolo ocupa `share` del ancho, centrado por su caja. */
function svg(size, { share, ink = '#000000', paper = '#FFFFFF', stroke = 1.8, radius = 0 }) {
  const scale = (size * share) / BOX.w;
  const tx = size / 2 - BOX.cx * scale;
  const ty = size / 2 - BOX.cy * scale;
  const back = paper ? `<rect width="${size}" height="${size}"${radius ? ` rx="${radius}"` : ''} fill="${paper}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${back}<g transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${scale.toFixed(5)})" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${PATHS.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`;
}

const out = path.join(ROOT, 'public');
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
// Fuente maestra (1024) y favicon vectorial (este sí lleva esquinas: las pestañas del navegador no recortan).
fs.writeFileSync(path.join(out, 'icons/icon.svg'), svg(1024, { share: 0.56 }) + '\n');
fs.writeFileSync(path.join(out, 'favicon.svg'), svg(32, { share: 0.66, radius: 7 }) + '\n');

let sharp = null;
try { sharp = createRequire(import.meta.url)('sharp'); } catch { try { sharp = createRequire('/opt/npm-tools/node_modules/')('sharp'); } catch { /* sin sharp */ } }
if (!sharp) { console.log('Sin sharp: solo se han escrito los SVG.'); process.exit(0); }
const png = async (file, size, options, flatten = true) => {
  let image = sharp(Buffer.from(svg(size, options)), { density: 72 }).resize(size, size);
  if (flatten) image = image.flatten({ background: '#FFFFFF' }).removeAlpha();
  await image.png({ compressionLevel: 9 }).toFile(path.join(out, file));
};
await png('icons/icon-192.png', 192, { share: 0.56 });
await png('icons/icon-512.png', 512, { share: 0.56 });
// Maskable: el símbolo cabe entero en el círculo seguro (80 % del lado).
await png('icons/icon-maskable-192.png', 192, { share: 0.46 });
await png('icons/icon-maskable-512.png', 512, { share: 0.46 });
await png('icons/apple-touch-icon.png', 180, { share: 0.56 });
await png('icons/favicon-48.png', 48, { share: 0.66, radius: 10 }, false);
// Insignia de notificación (Android): solo la silueta, blanca sobre transparente; el sistema la tiñe.
await png('icons/badge-96.png', 96, { share: 0.8, ink: '#FFFFFF', paper: '', stroke: 2.4 }, false);
console.log('Iconos generados en', out);
