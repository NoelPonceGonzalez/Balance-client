/**
 * 5.E (B.5) — Lectura de CSV en el dispositivo. Puro: detecta BOM, separador y comillas (RFC 4180, saltos de línea
 * dentro de comillas y "" escapadas). No interpreta importes ni tipos: eso es import-map, con la revisión del usuario.
 */
export const CSV_LIMITS = { bytes: 5 * 1024 * 1024, rows: 20000, columns: 60 };

export interface CsvRead {
  delimiter: string;
  rows: string[][];
  /** Se cortó por límite de filas: nunca se importa a medias sin decirlo. */
  truncated: boolean;
  warnings: string[];
}

const CANDIDATES = [';', ',', '\t', '|'];

function split(text: string, delimiter: string, maxRows: number): { rows: string[][]; truncated: boolean; unclosed: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let truncated = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') { cell += '"'; index += 1; } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell.trim() === '') { quoted = true; cell = ''; continue; }
    if (char === delimiter) { row.push(cell); cell = ''; continue; }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell); cell = '';
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      if (rows.length >= maxRows) { truncated = index < text.length - 1; break; }
      continue;
    }
    cell += char;
  }
  if (!truncated && (cell !== '' || row.length)) {
    row.push(cell);
    if (row.some((value) => value.trim() !== '')) rows.push(row);
  }
  return { rows, truncated, unclosed: quoted };
}

/** El separador cuyo número de columnas es más estable (y mayor que 1) en las primeras filas. */
export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 20000);
  let best = ';';
  let bestScore = -1;
  for (const delimiter of CANDIDATES) {
    const { rows } = split(sample, delimiter, 30);
    if (!rows.length) continue;
    const counts = rows.map((row) => row.length);
    const mode = counts.sort((a, b) => counts.filter((v) => v === b).length - counts.filter((v) => v === a).length)[0];
    if (mode < 2) continue;
    const stable = rows.filter((row) => row.length === mode).length / rows.length;
    const score = stable * 100 + mode;
    if (score > bestScore) { best = delimiter; bestScore = score; }
  }
  return best;
}

export function readCsv(input: string, options: { delimiter?: string } = {}): CsvRead {
  const warnings: string[] = [];
  if (input.length > CSV_LIMITS.bytes) throw new Error('El archivo es demasiado grande (máximo 5 MB).');
  const text = input.replace(/^﻿/, '');
  if (/\u0000/.test(text.slice(0, 2000))) throw new Error('No parece un archivo de texto (CSV).');
  const delimiter = options.delimiter || detectDelimiter(text);
  const { rows, truncated, unclosed } = split(text, delimiter, CSV_LIMITS.rows);
  if (unclosed) warnings.push('Hay unas comillas sin cerrar: la última fila puede estar incompleta.');
  if (truncated) warnings.push(`Solo se leen las primeras ${CSV_LIMITS.rows} filas.`);
  if (rows.some((row) => row.length > CSV_LIMITS.columns)) throw new Error(`Demasiadas columnas (máximo ${CSV_LIMITS.columns}).`);
  const widths = new Set(rows.map((row) => row.length));
  if (widths.size > 1) warnings.push('No todas las filas tienen las mismas columnas: revisa la vista previa.');
  return { delimiter, rows, truncated, warnings };
}

/**
 * Exportación: una celda que empieza por = + - @ (o tabulador / retorno) la ejecutaría una hoja de cálculo como
 * fórmula. Se antepone un apóstrofo, salvo a los números de verdad (−12,50 sigue siendo un número).
 */
export function csvSafe(value: string): string {
  if (/^[=+\-@\t\r]/.test(value) && !/^[-+]?\d+(?:[.,]\d+)*$/.test(value.trim())) return `'${value}`;
  return value;
}

/** Celda CSV con comillas cuando hace falta y protegida frente a fórmulas. */
export function csvCell(value: string | number | null | undefined, delimiter = ';'): string {
  const text = csvSafe(value == null ? '' : String(value));
  return /["\r\n]/.test(text) || text.includes(delimiter) ? `"${text.replace(/"/g, '""')}"` : text;
}
