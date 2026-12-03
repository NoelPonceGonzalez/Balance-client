// Fluidez: construir un Intl.NumberFormat/DateTimeFormat cuesta mucho más que usarlo, y estos se llamaban en cada render
// (y en cada fotograma de las animaciones). Se crean una vez y se reutilizan: el texto que producen es el mismo.
const AMOUNT = new Map<string, Intl.NumberFormat>();

/**
 * Formato de importes con separador de miles desde las cuatro cifras (1.240,00 €). En es-ES, Intl no agrupa los
 * millares de cuatro cifras por defecto (1240,00 €); `useGrouping: 'always'` lo pide siempre. Solo cambia el texto:
 * ni la precisión, ni el redondeo, ni el valor. Los formateadores se crean una vez por combinación y se reutilizan.
 * En un motor antiguo que no conozca 'always' el valor se lee como «agrupar» y el texto queda como antes.
 */
export function amountFormat(options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = JSON.stringify(options);
  let format = AMOUNT.get(key);
  if (!format) {
    format = new Intl.NumberFormat('es-ES', { ...options, useGrouping: 'always' as unknown as boolean });
    AMOUNT.set(key, format);
  }
  return format;
}

const EUR = amountFormat({ style: 'currency', currency: 'EUR' });
const PCT = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const PRICE = new Map<number, Intl.NumberFormat>();
const NUMBER = new Map<number, Intl.NumberFormat>();

function priceFormat(digits: number): Intl.NumberFormat {
  let format = PRICE.get(digits);
  if (!format) {
    format = amountFormat({ style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: digits });
    PRICE.set(digits, format);
  }
  return format;
}

export function formatPrice(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  return priceFormat(digits).format(value);
}

export function formatAgo(iso: string | null | undefined): string {
  if (!iso) return 'sin lectura';
  const delta = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(delta) || delta < 0) return 'ahora';
  const seconds = Math.round(delta / 1000);
  if (seconds < 15) return 'ahora';
  if (seconds < 60) return `hace ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `hace ${hours} h`;
  return formatDay(iso);
}

export function formatEur(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  // RF8 (3.H): lo que se redondea a 0 céntimos se muestra «0,00 €», no «−0,00 €» (−0 o −0,004 €). Solo el texto.
  return EUR.format(Math.round(value * 100) === 0 ? 0 : value);
}

export function formatSignedEur(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  const abs = formatEur(Math.abs(value));
  if (Math.round(value * 100) === 0) return abs;
  if (value > 0) return `+${abs}`;
  if (value < 0) return `−${abs}`;
  return abs;
}

export function formatPct(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  const abs = PCT.format(Math.abs(value));
  if (value > 0) return `+${abs} %`;
  if (value < 0) return `−${abs} %`;
  return `${abs} %`;
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value == null || Number.isNaN(value)) return '—';
  let format = NUMBER.get(digits);
  if (!format) {
    format = new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits });
    NUMBER.set(digits, format);
  }
  return format.format(value);
}

export function formatDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return DAY.format(new Date(Date.UTC(y, m - 1, d)));
}

export function tone(value: number | null | undefined): string {
  if (value == null || value === 0) return 'text-slate-500 dark:text-slate-400';
  return value > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
}
