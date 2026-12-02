/**
 * 5.E (B.8) — Pasos puros del flujo de importación: huella del archivo, tipo de archivo, decodificación de texto,
 * filas candidatas (solo las que el usuario dejó incluidas y con tipo elegido) y reparto en lotes atómicos.
 */
import type { ImportRow } from './import-map';

export const IMPORT_BATCH_MAX = 500;
export type FileKind = 'csv' | 'xlsx' | 'pdf' | 'other';

/** Por extensión y por los primeros bytes (no por lo que diga el nombre solo). */
export function fileKindOf(name: string, head: Uint8Array): FileKind {
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return 'pdf';
  if (head[0] === 0x50 && head[1] === 0x4b) return /\.xlsx$/i.test(name) || !/\.(docx|pptx|zip)$/i.test(name) ? 'xlsx' : 'other';
  if (/\.(csv|txt|tsv)$/i.test(name)) return 'csv';
  return 'other';
}

/** UTF-8 si es válido; si no, Windows-1252 (exportaciones de bancos españoles). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Huella del archivo: SHA-256 si el navegador lo ofrece (HTTPS); si no, FNV-1a de 128 bits. Nunca el contenido. */
export async function fileHash(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const digest = await subtle.digest('SHA-256', bytes as BufferSource);
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    } catch {
      /* contexto no seguro */
    }
  }
  const seeds = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  return seeds.map((seed, lane) => {
    let hash = seed >>> 0;
    for (let index = lane; index < bytes.length + lane; index += 1) hash = Math.imul(hash ^ bytes[index % Math.max(1, bytes.length)], 16777619) >>> 0;
    return (hash ^ bytes.length).toString(16).padStart(8, '0');
  }).join('');
}

export interface RowChoice { include: boolean; type: 'income' | 'expense' | null; confirm: boolean }

export interface Candidate { row: number; date: string; amount: number; type: 'income' | 'expense'; description: string; currency: string; category: string; externalId: string | null }

/** Elección explícita para todas: el usuario pulsa «según el signo»; nunca se aplica sola. */
export function typesFromSign(rows: ImportRow[], choices: Record<number, RowChoice>): Record<number, RowChoice> {
  const next = { ...choices };
  for (const row of rows) {
    if (row.signHint) next[row.row] = { ...(next[row.row] || { include: true, confirm: false, type: null }), type: row.signHint === 'in' ? 'income' : 'expense' };
  }
  return next;
}

export interface ReadyCheck { candidates: Candidate[]; excluded: number; missingType: number[]; withProblems: number[] }

export function candidatesOf(rows: ImportRow[], choices: Record<number, RowChoice>, currency: string): ReadyCheck {
  const candidates: Candidate[] = [];
  const missingType: number[] = [];
  const withProblems: number[] = [];
  let excluded = 0;
  for (const row of rows) {
    const choice = choices[row.row];
    if (!choice?.include) { excluded += 1; continue; }
    if (row.problems.length || row.date == null || row.amount == null) { withProblems.push(row.row); continue; }
    if (!choice.type) { missingType.push(row.row); continue; }
    candidates.push({ row: row.row, date: row.date, amount: Math.abs(row.amount), type: choice.type, description: row.description, currency: row.currency || currency, category: row.category || '', externalId: row.externalId });
  }
  return { candidates, excluded, missingType, withProblems };
}

/** Lotes de como mucho `size` filas, en orden. Cada lote es atómico por separado. */
export function partition<T>(items: T[], size = IMPORT_BATCH_MAX): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += size) out.push(items.slice(at, at + size));
  return out;
}

export function totals(candidates: Candidate[]): { income: number; expense: number } {
  const sum = (type: Candidate['type']) => Math.round(candidates.filter((item) => item.type === type).reduce((acc, item) => acc + item.amount, 0) * 100) / 100;
  return { income: sum('income'), expense: sum('expense') };
}
