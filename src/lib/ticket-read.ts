/**
 * 5.E (B.2) — Lectura de tiques a partir del texto del OCR local (tesseract, en el teléfono). Puro y sin red.
 * Intenta sacar comercio, fecha, total, subtotal, impuestos, descuentos y líneas (cantidad, precio unitario, importe).
 * No inventa: lo que no se lee queda en null o fuera, y si las líneas no suman el total se dice la diferencia.
 * Extraer no es confirmar: el usuario revisa y guarda con el endpoint atómico del tique.
 */
export interface TicketItem {
  name: string;
  quantity: number | null;
  unitPrice: number | null;
  amount: number;
  /** Descuento o promoción (importe negativo). */
  discount: boolean;
}

export interface TicketRead {
  merchant: string | null;
  date: string | null;
  total: number | null;
  subtotal: number | null;
  taxes: { rate: number | null; amount: number }[];
  /** Suma de descuentos en positivo. */
  discounts: number;
  lines: TicketItem[];
  linesSum: number;
  /** total − suma de líneas (null sin total). */
  difference: number | null;
  consistent: boolean;
  /** Líneas que parecían productos pero cuyo importe no se pudo leer. */
  unreadable: number;
  confidence: 'high' | 'medium' | 'low';
}

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** «1.234,56», «1,234.56», «12,50», «12.50», «-1,20», «1,20-» → número. */
export function readMoney(raw: string): number | null {
  let text = raw.replace(/\s|€|eur/gi, '');
  let negative = false;
  if (/^-/.test(text) || /-$/.test(text)) { negative = true; text = text.replace(/^-|-$/g, ''); }
  if (!/^\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?$|^\d+(?:[.,]\d{1,2})?$/.test(text)) return null;
  const lastSep = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
  let value: number;
  if (lastSep >= 0 && text.length - lastSep - 1 <= 2) {
    const int = text.slice(0, lastSep).replace(/[.,]/g, '');
    value = Number(`${int}.${text.slice(lastSep + 1)}`);
  } else {
    value = Number(text.replace(/[.,]/g, ''));
  }
  if (!Number.isFinite(value)) return null;
  return round(negative ? -value : value);
}

const AMOUNT_END = /(-?\s?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}-?|-?\s?\d+[.,]\d{2}-?)\s*(?:€|eur)?\s*[a-e*]?\s*$/i;
const TOTAL = /^(total\s*(a\s*pagar|eur|euros|compra|venta|importe)?|importe\s*total|a\s*pagar|total\s*\(eur\))\b/i;
const NOT_TOTAL = /total\s*(iva|igic|impuestos|art[ií]culos|unidades|uds|ahorro|descuentos?)\b/i;
const SUBTOTAL = /^(subtotal|sub-total|base\s*imponible|base)\b/i;
const TAX = /\b(i\.?v\.?a\.?|igic|impuestos?)\b/i;
const DISCOUNT = /\b(descuento|dto\.?|promo(ci[oó]n)?|oferta|ahorro|rebaja|cup[oó]n|2[ªa]\s*unidad)\b/i;
const NOISE = /\b(tarjeta|efectivo|cambio|entregado|visa|mastercard|maestro|contactless|n\.?i\.?f|c\.?i\.?f|tel[eé]?f?o?n?o?|factura|simplificada|caja|operaci[oó]n|autoriz|gracias|www\.|http|cajero|terminal|aid|arc|n[º°]\s*ticket|ticket\s*n|vendedor|atendido|iban|cuenta)\b/i;
const DATE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b|\b(\d{4})-(\d{2})-(\d{2})\b/;
const QTY_X = /(\d+(?:[.,]\d+)?)\s*(?:kg|gr?|l|uds?|u)?\.?\s*[x×*]\s*(\d+[.,]\d{2})/i;
const LEADING_QTY = /^(\d{1,2})\s+(?=[a-záéíóúñ])/i;

function readDate(line: string): string | null {
  const match = line.match(DATE);
  if (!match) return null;
  let y: number; let m: number; let d: number;
  if (match[4]) { y = Number(match[4]); m = Number(match[5]); d = Number(match[6]); }
  else { d = Number(match[1]); m = Number(match[2]); y = Number(match[3]); if (y < 100) y += 2000; }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function cleanName(text: string): string {
  return text.replace(/\s{2,}/g, ' ').replace(/^[^a-z0-9áéíóúñ]+|[^a-z0-9áéíóúñ%)]+$/gi, '').trim();
}

export function readTicketText(text: string): TicketRead {
  const raw = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let merchant: string | null = null;
  let date: string | null = null;
  const totals: number[] = [];
  let subtotal: number | null = null;
  const taxes: { rate: number | null; amount: number }[] = [];
  const lines: TicketItem[] = [];
  let unreadable = 0;
  let pendingName = '';

  for (let index = 0; index < raw.length; index += 1) {
    const line = raw[index];
    if (!date) date = readDate(line);
    const amountMatch = line.match(AMOUNT_END);
    const amount = amountMatch ? readMoney(amountMatch[1]) : null;
    const label = amountMatch ? line.slice(0, amountMatch.index).trim() : line;
    const letters = /[a-záéíóúñ]{2,}/i.test(label);

    if (!merchant && index < 4 && letters && amount == null && !NOISE.test(line) && !readDate(line) && !/^\d/.test(line)) {
      merchant = cleanName(line);
      continue;
    }
    if (TOTAL.test(label) && !NOT_TOTAL.test(label)) {
      if (amount != null) totals.push(amount);
      pendingName = '';
      continue;
    }
    if (SUBTOTAL.test(label)) {
      if (amount != null) subtotal = amount;
      continue;
    }
    if (TAX.test(label)) {
      if (amount != null) {
        const rate = label.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/);
        taxes.push({ rate: rate ? Number(rate[1].replace(',', '.')) : null, amount });
      }
      continue;
    }
    if (NOISE.test(line)) { pendingName = ''; continue; }
    if (amount == null) {
      if (letters) {
        // Puede ser un nombre partido (el importe va en la línea siguiente) o un importe ilegible.
        if (/\d+[.,][\dOoIlS]{2}\s*€?$/.test(line)) { unreadable += 1; pendingName = ''; continue; }
        pendingName = cleanName(line);
      }
      continue;
    }
    let name = cleanName(label);
    let quantity: number | null = null;
    let unitPrice: number | null = null;
    const qtyX = label.match(QTY_X);
    if (qtyX) {
      quantity = Number(qtyX[1].replace(',', '.'));
      unitPrice = readMoney(qtyX[2]);
      name = cleanName(label.replace(QTY_X, ''));
    } else {
      const lead = name.match(LEADING_QTY);
      if (lead) { quantity = Number(lead[1]); name = cleanName(name.slice(lead[0].length)); }
    }
    if (!/[a-záéíóúñ]{2,}/i.test(name)) {
      if (pendingName) name = pendingName;
      else { unreadable += 1; continue; }
    }
    pendingName = '';
    const discount = amount < 0 || DISCOUNT.test(name);
    lines.push({ name, quantity, unitPrice, amount: discount && amount > 0 ? -amount : amount, discount });
  }

  const total = totals.length ? totals[totals.length - 1] : null;
  const linesSum = round(lines.reduce((sum, line) => sum + line.amount, 0));
  const difference = total == null ? null : round(total - linesSum);
  const consistent = difference != null && Math.abs(difference) < 0.01;
  const discounts = round(lines.filter((line) => line.discount).reduce((sum, line) => sum - line.amount, 0));
  const confidence: TicketRead['confidence'] = total != null && consistent && lines.length > 0 ? 'high' : total != null || lines.length > 0 ? 'medium' : 'low';
  return { merchant, date, total, subtotal, taxes, discounts, lines, linesSum, difference, consistent, unreadable, confidence };
}

export interface TicketDraftLine { name: string; amount: number }

/**
 * Propuesta editable para la revisión del tique: el endpoint del tique guarda importes positivos, así que cada
 * descuento se resta de la línea anterior (y se dice en el nombre). Un descuento sin línea a la que restarse,
 * o mayor que ella, no se aplica y se cuenta en `unapplied`: el usuario decide.
 */
export function ticketDraft(read: TicketRead): { lines: TicketDraftLine[]; unapplied: number } {
  const lines: TicketDraftLine[] = [];
  let unapplied = 0;
  for (const item of read.lines) {
    if (!item.discount) {
      if (item.amount > 0) lines.push({ name: item.name, amount: item.amount });
      continue;
    }
    const last = lines[lines.length - 1];
    const cut = Math.abs(item.amount);
    if (last && last.amount - cut > 0) {
      last.amount = round(last.amount - cut);
      if (!/con descuento/.test(last.name)) last.name = `${last.name} (con descuento)`;
    } else {
      unapplied = round(unapplied + cut);
    }
  }
  return { lines, unapplied };
}

/** Resumen para la revisión: qué se leyó y si cuadra con lo que hay escrito ahora. */
export function ticketCheck(read: TicketRead | null, written: number): { total: number | null; written: number; difference: number | null } {
  const total = read?.total ?? null;
  return { total, written: round(written), difference: total == null ? null : round(total - written) };
}
