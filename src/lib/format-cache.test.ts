import test from 'node:test';
import assert from 'node:assert/strict';
import { amountFormat, formatDay, formatEur, formatNumber, formatPct, formatPrice, formatSignedEur } from './format.ts';

// Fluidez: los formateadores se crean una vez y se reutilizan. El texto debe ser idéntico al de crear uno nuevo en
// cada llamada (lo que hacía el código antes), salvo por el separador de miles autorizado en M06.5.B.
const GROUP = { useGrouping: 'always' as unknown as boolean };
/** Quita solo los puntos de millar: lo que queda tiene que ser, carácter a carácter, el texto anterior. */
const ungroup = (text: string) => text.replace(/\./g, '');
const VALUES = [0, 1, -1, 0.5, 12.345, -1234.5, 41175.62, 1e6 + 0.004, 0.0123, 0.000456, -0.07];

test('formatEur y formatSignedEur dan el mismo texto que un formateador nuevo', () => {
  for (const value of VALUES) {
    const fresh = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', ...GROUP }).format(value);
    assert.equal(formatEur(value), fresh);
    assert.equal(formatEur(value), formatEur(value));
  }
  assert.equal(formatSignedEur(-5), `−${new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(5)}`);
  assert.equal(formatEur(null), '—');
  assert.equal(formatEur(Number.NaN), '—');
});

test('formatPct, formatNumber y formatPrice conservan sus decimales', () => {
  for (const value of VALUES) {
    const pct = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(value));
    assert.ok(formatPct(value).includes(pct));
    for (const digits of [0, 2, 4]) {
      assert.equal(formatNumber(value, digits), new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(value));
    }
    const abs = Math.abs(value);
    const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
    assert.equal(formatPrice(value), new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: digits, ...GROUP }).format(value));
  }
});

test('formatDay da el mismo día que un formateador nuevo', () => {
  for (const iso of ['2026-01-01', '2026-11-27T10:00:00Z', '2024-02-29']) {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    const fresh = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, d)));
    assert.equal(formatDay(iso), fresh);
  }
  assert.equal(formatDay(null), '—');
});

test('RF8 (3.H): lo que se redondea a 0 céntimos se muestra sin signo', () => {
  assert.equal(formatEur(-0), formatEur(0));
  assert.equal(formatEur(-0.004), formatEur(0));
  assert.notEqual(formatEur(-0.006), formatEur(0));
  assert.equal(formatSignedEur(-0.004), formatEur(0));
});

// M06.5.B §1.1 — separador de miles desde las cuatro cifras. Los ejemplos son los del encargo.
const NBSP = '\u00a0';
const SPEC: Array<[number, string]> = [
  [999, '999,00 €'], [1240, '1.240,00 €'], [5410, '5.410,00 €'], [12450, '12.450,00 €'], [125000, '125.000,00 €'], [1250000, '1.250.000,00 €'],
];

test('M06.5.B: los importes llevan separador de miles desde las cuatro cifras', () => {
  for (const [value, text] of SPEC) {
    assert.equal(formatEur(value).replace(NBSP, ' '), text);
    assert.equal(formatPrice(value).replace(NBSP, ' '), text);
    assert.equal(formatSignedEur(-value).replace(NBSP, ' '), `−${text}`);
    assert.equal(formatSignedEur(value).replace(NBSP, ' '), `+${text}`);
  }
});

test('M06.5.B: el separador solo añade puntos; cifras, decimales, redondeo y signo no cambian', () => {
  const values = [0, 0.004, 0.005, 0.994, 0.995, 9.999, 999.994, 999.995, 999.999, 1000, 1234.565, 1234.5649, 9999.995, 41175.62, 123456.789, 1e6 + 0.004, 987654321.129, -1234.5, -0.07];
  for (const value of values) {
    for (const options of [
      { style: 'currency', currency: 'EUR' },
      { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 },
      { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 },
      { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      { maximumFractionDigits: 2 },
    ] as Intl.NumberFormatOptions[]) {
      const before = new Intl.NumberFormat('es-ES', options).format(value);
      const after = amountFormat(options).format(value);
      assert.equal(ungroup(after), ungroup(before), `${value} ${JSON.stringify(options)}`);
      const dots = (after.match(/\./g) || []).length;
      const whole = Math.trunc(Math.abs(Number(ungroup(after).replace(/[^0-9,]/g, '').replace(',', '.'))));
      assert.equal(dots, Math.floor((String(whole).length - 1) / 3), `${value} → ${after}`);
    }
  }
});

test('M06.5.B: amountFormat reutiliza el formateador y no toca las cantidades de activos', () => {
  assert.equal(amountFormat({ maximumFractionDigits: 2 }), amountFormat({ maximumFractionDigits: 2 }));
  assert.notEqual(amountFormat({ maximumFractionDigits: 2 }), amountFormat({ maximumFractionDigits: 3 }));
  assert.equal(formatNumber(1234.5, 8), new Intl.NumberFormat('es-ES', { maximumFractionDigits: 8 }).format(1234.5));
});
