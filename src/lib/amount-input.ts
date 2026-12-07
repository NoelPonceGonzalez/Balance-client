/**
 * Campo de importe (Bloque F.2). El valor de verdad es un texto canónico con punto decimal («1234.5», «0.00012»,
 * «» vacío) que `Number()` entiende igual que antes; lo que se ve es el mismo número en español («1234,5»,
 * «12.930,40»). Nada se redondea: solo se impide escribir más decimales de los que admite el campo.
 * Vacío sigue siendo vacío (nunca «0»), y `Number('')` sigue sin ser un importe válido para quien guarda.
 */

export interface AmountOptions {
  /** Decimales que se pueden escribir (2 en euros; 8 en cantidades de cripto). */
  decimals?: number;
}

/** Dígitos significativos que caben sin perder precisión al pasar a `Number` (doble precisión: 15). */
export const MAX_DIGITS = 15;

const DIGIT = /\d/;

/** Agrupa en miles como el resto de Balance (es-ES): «1894» sin punto, «12.930» con él. */
function group(int: string): string {
  if (int.length < 5) return int;
  let out = '';
  for (let index = 0; index < int.length; index += 1) {
    const left = int.length - index;
    out += int[index];
    if (left > 1 && (left - 1) % 3 === 0) out += '.';
  }
  return out;
}

function trimLeadingZeros(int: string): string {
  const trimmed = int.replace(/^0+(?=\d)/, '');
  return trimmed;
}

/** Texto canónico → texto que se ve. «» → «»; «12.» → «12,»; «0.5» → «0,5». */
export function toDisplay(raw: string): string {
  if (!raw) return '';
  const [int, dec] = raw.split('.');
  const shown = group(int || '0');
  return dec === undefined ? shown : `${shown},${dec}`;
}

/** Al salir del campo en euros: «99,8» → «99,80» (mismo número; solo se completa lo que ya había). */
export function settleDisplay(raw: string, decimals = 2): string {
  if (!raw || decimals !== 2) return toDisplay(raw);
  const [int, dec] = raw.split('.');
  if (dec === undefined) return toDisplay(raw);
  if (dec.length === 0) return toDisplay(int || '0');
  return toDisplay(`${int || '0'}.${dec.padEnd(2, '0')}`);
}

/** Texto canónico a partir de un número ya guardado (sin redondear: lo que había, tal cual). */
export function rawFromNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  const text = String(Math.abs(value));
  if (!/e/i.test(text)) return text;
  return Math.abs(value).toFixed(12).replace(/\.?0+$/, '');
}

/** Lo escrito en el campo (con miles y coma) → canónico. Devuelve null si no es un número escribible. */
function parseShown(shown: string): { int: string; dec: string | undefined } | null {
  let int = '';
  let dec: string | undefined;
  for (const char of shown) {
    if (DIGIT.test(char)) {
      if (dec === undefined) int += char;
      else dec += char;
    } else if (char === ',') {
      if (dec !== undefined) return null;
      dec = '';
    } else if (char === '.' || char === ' ' || char === '\u00a0' || char === '\u202f') {
      // separador de miles que se ve en el campo
    } else {
      return null;
    }
  }
  return { int, dec };
}

function canonical(int: string, dec: string | undefined): string {
  if (!int && dec === undefined) return '';
  const head = trimLeadingZeros(int || '0');
  return dec === undefined ? head : `${head}.${dec}`;
}

function significantBefore(text: string, caret: number): number {
  let count = 0;
  for (let index = 0; index < Math.min(caret, text.length); index += 1) {
    if (DIGIT.test(text[index]) || text[index] === ',') count += 1;
  }
  return count;
}

function caretFor(display: string, significant: number): number {
  if (significant <= 0) return 0;
  let count = 0;
  for (let index = 0; index < display.length; index += 1) {
    if (DIGIT.test(display[index]) || display[index] === ',') count += 1;
    if (count === significant) return index + 1;
  }
  return display.length;
}

export interface TypingResult {
  raw: string;
  display: string;
  caret: number;
}

/**
 * Una edición del campo. `previous` es lo que se veía; `next` lo que el navegador deja tras teclear, borrar o
 * pegar; `caret` dónde queda el cursor; `inserted` el carácter tecleado (para entender «.» como coma decimal).
 * Devuelve el nuevo estado o null si la edición no vale (letras, dos comas, demasiados decimales o dígitos):
 * en ese caso el campo se queda como estaba, sin saltos.
 */
export function applyTyping(previous: string, next: string, caret: number, options: AmountOptions = {}, inserted?: string | null): TypingResult | null {
  const decimals = options.decimals ?? 2;
  let text = next;
  let at = caret;
  // En teclados con punto (escritorio, algunos Android) el punto tecleado es la coma decimal.
  if ((inserted === '.' || inserted === "'") && at > 0 && text[at - 1] === inserted) {
    if (text.includes(',') || decimals === 0) return null;
    text = `${text.slice(0, at - 1)},${text.slice(at)}`;
  }
  const parsed = parseShown(text);
  if (!parsed) return null;
  if (parsed.dec !== undefined && decimals === 0) return null;
  const before = parseShown(previous);
  const decLength = parsed.dec?.length ?? 0;
  const beforeDec = before?.dec?.length ?? 0;
  if (decLength > decimals && decLength > beforeDec) return null;
  const raw = canonical(parsed.int, parsed.dec);
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '').length;
  const beforeDigits = before ? canonical(before.int, before.dec).replace(/\D/g, '').replace(/^0+/, '').length : 0;
  if (digits > MAX_DIGITS && digits > beforeDigits) return null;
  const display = toDisplay(raw);
  // El cursor queda tras el mismo dígito que antes de reformatear; los ceros de la izquierda que se quitan no cuentan.
  let significant = significantBefore(text, at);
  const leading = (parsed.int.match(/^0+(?=\d)/)?.[0].length ?? 0);
  const leadingBefore = Math.min(leading, significantBefore(text, at));
  significant -= leadingBefore;
  if (!parsed.int && parsed.dec !== undefined) significant += 1;
  at = caretFor(display, significant);
  return { raw, display, caret: at };
}

/**
 * Texto pegado (de un banco, un exchange o una hoja de cálculo) → canónico, o null si no hay un número claro.
 * «1.234,56» y «1,234.56» → 1234.56; «€ 12,5» → 12.5; «0.00012» → 0.00012. Un solo punto con tres cifras detrás
 * («1.234») es separador de miles en euros y decimal en campos de más de dos decimales (cantidades de cripto).
 */
export function parsePasted(text: string, options: AmountOptions = {}): string | null {
  const decimals = options.decimals ?? 2;
  const cleaned = text.replace(/[\s\u00a0\u202f]/g, '').replace(/[€$£¥]|eur|usd|btc|eth/gi, '').replace(/^[+]/, '');
  if (!cleaned || /[^\d.,'-]/.test(cleaned) || cleaned.includes('-')) return null;
  const body = cleaned.replace(/'/g, '');
  const dots = (body.match(/\./g) || []).length;
  const commas = (body.match(/,/g) || []).length;
  let int = '';
  let dec: string | undefined;
  const split = (separator: string) => {
    const at = body.lastIndexOf(separator);
    int = body.slice(0, at).replace(/[.,]/g, '');
    dec = body.slice(at + 1);
  };
  if (dots && commas) split(body.lastIndexOf(',') > body.lastIndexOf('.') ? ',' : '.');
  else if (commas === 1) split(',');
  else if (commas > 1) int = body.replace(/,/g, '');
  else if (dots > 1) int = body.replace(/\./g, '');
  else if (dots === 1) {
    const [head, tail] = body.split('.');
    const thousands = decimals <= 2 && tail.length === 3 && head.replace(/^0+/, '').length > 0;
    if (thousands) int = head + tail;
    else split('.');
  } else int = body;
  if (!/^\d*$/.test(int) || (dec !== undefined && !/^\d*$/.test(dec))) return null;
  if (!int && !dec) return null;
  if (dec !== undefined && dec.length > decimals) return null;
  const raw = canonical(int, dec === '' ? undefined : dec);
  if (raw.replace(/\D/g, '').replace(/^0+/, '').length > MAX_DIGITS) return null;
  return raw;
}

/**
 * Importe en euros escrito a mano en un campo de texto libre → número (NaN si no se entiende). «1.500» son mil
 * quinientos y «1.500,50» también se entiende: antes, `Number(texto.replace(',', '.'))` leía 1,5 o daba error.
 */
export function moneyFromText(text: string): number {
  const raw = parsePasted(String(text ?? ''));
  return raw == null ? Number.NaN : Number(raw);
}

/** Número que representa el texto canónico; null si está vacío o no es positivo. */
export function amountValue(raw: string): number | null {
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}
