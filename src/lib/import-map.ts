/**
 * 5.E (B.5–B.8) — De filas leídas (CSV, Excel, PDF) a filas de importación revisables. Puro.
 * Regla: el signo NO decide si es gasto o ingreso; se sugiere y el usuario elige (por fila o para todas a la vez).
 */
export type ImportField = 'date' | 'description' | 'amount' | 'debit' | 'credit' | 'currency' | 'externalId' | 'category' | 'balance';
export type ColumnMap = Partial<Record<ImportField, number>>;
export type DateOrder = 'dmy' | 'mdy' | 'ymd';
export type DecimalMark = ',' | '.';

export interface ImportRow {
  /** Posición en el archivo (1 = primera fila de datos): identidad estable de la fila dentro del lote. */
  row: number;
  date: string | null;
  description: string;
  /** Importe con el signo del archivo (o crédito − débito). */
  amount: number | null;
  currency: string | null;
  externalId: string | null;
  category: string | null;
  /** Lo que sugiere el signo; no se aplica solo. */
  signHint: 'in' | 'out' | null;
  problems: string[];
}

const HEADER_HINTS: [ImportField, RegExp][] = [
  ['date', /^(fecha|f\.?\s*(valor|operaci[oó]n|contable)|date|booking date|value date|datum|fecha valor)/i],
  ['description', /^(concepto|descripci[oó]n|detalle|description|details|memo|payee|beneficiario|texto|referencia)/i],
  ['debit', /^(cargo|cargos|d[eé]bito|debe|debit|withdrawal|salida)/i],
  ['credit', /^(abono|abonos|cr[eé]dito|haber|credit|deposit|entrada)/i],
  ['amount', /^(importe|cantidad|amount|monto|valor|total)/i],
  ['currency', /^(divisa|moneda|currency|ccy)/i],
  ['externalId', /^(id|n[º°o]\.?\s*(operaci[oó]n|movimiento)|transaction id|reference id|referencia [uú]nica)/i],
  ['category', /^(categor[ií]a|category)/i],
  ['balance', /^(saldo|balance)/i],
];

export function guessColumns(header: string[]): ColumnMap {
  const map: ColumnMap = {};
  header.forEach((raw, index) => {
    const cell = raw.trim();
    for (const [field, pattern] of HEADER_HINTS) {
      if (map[field] == null && pattern.test(cell)) { map[field] = index; break; }
    }
  });
  return map;
}

/** Primera fila que parece cabecera (texto, varias celdas, sin importes) dentro de las primeras 15. */
export function guessHeaderRow(rows: string[][]): number {
  for (let index = 0; index < Math.min(rows.length, 15); index += 1) {
    const cells = rows[index].map((cell) => cell.trim()).filter(Boolean);
    if (cells.length >= 2 && cells.every((cell) => !/^-?[\d.,\s€$]+$/.test(cell)) && Object.keys(guessColumns(rows[index])).length >= 2) return index;
  }
  return 0;
}

export function readNumber(raw: string, decimal: DecimalMark): number | null {
  let text = raw.trim().replace(/\s|€|\$|eur|usd/gi, '');
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1); }
  if (/^[-−]/.test(text)) { negative = !negative; text = text.slice(1); }
  else if (/^\+/.test(text)) text = text.slice(1);
  if (/-$/.test(text)) { negative = !negative; text = text.slice(0, -1); }
  const thousands = decimal === ',' ? '.' : ',';
  const clean = text.split(thousands).join('').replace(decimal, '.');
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const value = Number(clean);
  return Number.isFinite(value) ? Math.round((negative ? -value : value) * 100) / 100 : null;
}

/** Coma o punto decimal según las muestras («1.234,56» / «12,50» → coma). */
export function detectDecimal(samples: string[]): DecimalMark {
  let comma = 0;
  let dot = 0;
  for (const raw of samples) {
    const text = raw.trim();
    if (/\d,\d{1,2}$/.test(text)) comma += 1;
    else if (/\d\.\d{1,2}$/.test(text)) dot += 1;
    else if (/\d\.\d{3},/.test(text)) comma += 1;
    else if (/\d,\d{3}\./.test(text)) dot += 1;
  }
  return dot > comma ? '.' : ',';
}

export function readDate(raw: string, order: DateOrder): string | null {
  const text = raw.trim();
  let y: number; let m: number; let d: number;
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  const parts = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (iso) { y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3]); }
  else if (parts && order !== 'ymd') {
    const a = Number(parts[1]); const b = Number(parts[2]);
    y = Number(parts[3]); if (y < 100) y += 2000;
    if (order === 'dmy') { d = a; m = b; } else { m = a; d = b; }
  } else return null;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** dmy salvo que alguna muestra solo encaje como mdy (segundo número > 12) o sea ISO. */
export function detectDateOrder(samples: string[]): DateOrder {
  let mdy = 0;
  let ymd = 0;
  let dmy = 0;
  for (const raw of samples) {
    if (/^\d{4}[-/.]/.test(raw.trim())) { ymd += 1; continue; }
    const parts = raw.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]/);
    if (!parts) continue;
    if (Number(parts[2]) > 12) mdy += 1;
    if (Number(parts[1]) > 12) dmy += 1;
  }
  if (ymd && !mdy && !dmy) return 'ymd';
  return mdy > dmy ? 'mdy' : 'dmy';
}

export interface MapOptions { header: number; columns: ColumnMap; decimal: DecimalMark; dateOrder: DateOrder; currency?: string }

export function mapRows(rows: string[][], options: MapOptions): ImportRow[] {
  const { columns } = options;
  const cell = (row: string[], field: ImportField) => (columns[field] == null ? '' : String(row[columns[field] as number] ?? '').trim());
  return rows.slice(options.header + 1).map((row, index) => {
    const problems: string[] = [];
    const date = readDate(cell(row, 'date'), options.dateOrder);
    if (!date) problems.push('Fecha no reconocida');
    let amount: number | null = null;
    if (columns.amount != null) amount = readNumber(cell(row, 'amount'), options.decimal);
    else if (columns.debit != null || columns.credit != null) {
      const debit = readNumber(cell(row, 'debit'), options.decimal);
      const credit = readNumber(cell(row, 'credit'), options.decimal);
      if (debit != null || credit != null) amount = Math.round(((credit ?? 0) - Math.abs(debit ?? 0)) * 100) / 100;
    }
    if (amount == null) problems.push('Importe no reconocido');
    else if (amount === 0) problems.push('Importe cero');
    const description = cell(row, 'description').slice(0, 200);
    if (!description) problems.push('Sin concepto');
    const currency = (cell(row, 'currency') || options.currency || '').toUpperCase() || null;
    if (currency && !/^[A-Z]{3}$/.test(currency)) problems.push('Divisa no reconocida');
    return {
      row: index + 1,
      date,
      description,
      amount,
      currency,
      externalId: cell(row, 'externalId') || null,
      category: cell(row, 'category') || null,
      signHint: amount == null || amount === 0 ? null : amount > 0 ? 'in' : 'out',
      problems,
    };
  });
}

/** Extractos en PDF/texto: líneas «fecha … concepto … importe» a filas (fecha, concepto, importe). */
export function rowsFromText(lines: string[]): string[][] {
  const out: string[][] = [['Fecha', 'Concepto', 'Importe']];
  const pattern = /^(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2})\s+(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\s+)?(.+?)\s+(-?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}-?|-?\d+[.,]\d{2}-?)(?:\s+-?\d{1,3}(?:[.,]\d{3})*[.,]\d{2})?\s*€?$/;
  for (const line of lines) {
    const match = line.trim().match(pattern);
    if (match) out.push([match[1], match[2].trim(), match[3]]);
  }
  return out;
}
