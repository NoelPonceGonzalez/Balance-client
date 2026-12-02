/**
 * 5.E (B.4–B.5) — Adaptadores de captura de carteras y diferencia frente a lo apuntado. Puro, en el dispositivo.
 * Un adaptador reconoce una plataforma por su texto y dice si la captura es COMPLETA (se ve el total de la cartera)
 * o PARCIAL (solo un trozo de la lista). La diferencia nunca borra: lo que no se ve en una captura parcial es
 * «no visible»; en una completa se sugiere revisar, y el usuario decide. Formatos sintéticos: no se han validado
 * con capturas reales de Trade Republic ni de OKX.
 */
import { fold, readWalletText, type PhotoAccount, type PhotoLine } from './read-wallet';

export interface CaptureAdapter {
  id: string;
  name: string;
  /** 0 = no es esta plataforma; mayor = más seguro. */
  score: (text: string) => number;
  /** La pantalla muestra el total de la cartera (la lista se puede tomar como completa si el total cuadra). */
  totalOf: (text: string) => number | null;
}

const money = (raw: string): number | null => {
  const clean = raw.replace(/[€$\s]/g, '');
  const match = clean.match(/^(\d{1,3}(?:[.,]\d{3})*|\d+)[.,](\d{2})$/);
  if (!match) return null;
  return Number(`${match[1].replace(/[.,]/g, '')}.${match[2]}`);
};

const totalAfter = (pattern: RegExp) => (text: string): number | null => {
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    if (!pattern.test(fold(lines[index]))) continue;
    const same = lines[index].match(/(\d[\d.,]*[.,]\d{2})\s*(€|eur|usd|\$)?\s*$/i);
    const next = lines[index + 1]?.match(/^\s*[€$]?\s*(\d[\d.,]*[.,]\d{2})/);
    const value = money((same || next)?.[1] || '');
    if (value != null) return value;
  }
  return null;
};

export const CAPTURE_ADAPTERS: CaptureAdapter[] = [
  {
    id: 'trade-republic',
    name: 'Trade Republic',
    score: (text) => (/trade\s*republic|traderepublic/i.test(text) ? 3 : /\b(cartera|portfolio)\b/i.test(text) && /\b(efectivo|cash)\b/i.test(text) && /\bpea\b|\bderivados\b/i.test(text) ? 1 : 0),
    totalOf: totalAfter(/^(cartera|portfolio|valor de la cartera|total)\b/),
  },
  {
    id: 'okx',
    name: 'OKX',
    score: (text) => (/\bokx\b|\b0kx\b/i.test(text) ? 3 : /\b(oksol|beth)\b/i.test(text) ? 2 : 0),
    totalOf: totalAfter(/^(valor total|total value|valor estimado|est(imated)? total|total assets|activos totales)\b/),
  },
];

/** Registro extensible: otra plataforma es un adaptador más, sin tocar el resto. */
export function registerAdapter(adapter: CaptureAdapter, list: CaptureAdapter[] = CAPTURE_ADAPTERS): CaptureAdapter[] {
  return [...list.filter((item) => item.id !== adapter.id), adapter];
}

export interface CaptureSnapshot {
  adapter: string | null;
  lines: PhotoLine[];
  total: number | null;
  /** Completa solo si se ve el total y la lista lo suma (±1 %). Sin total, siempre parcial. */
  complete: boolean;
}

export function readCapture(text: string, accounts: PhotoAccount[], adapters: CaptureAdapter[] = CAPTURE_ADAPTERS): CaptureSnapshot {
  const ranked = adapters.map((adapter) => ({ adapter, score: adapter.score(text) })).filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
  const adapter = ranked[0]?.adapter || null;
  const read = readWalletText(text, accounts);
  const total = adapter ? adapter.totalOf(text) : null;
  // La línea del total (p. ej. «1.250,00 EUR» bajo «Valor total») no es una posición.
  const lines = read.lines.filter((line) => !(total != null && Math.abs(line.amount - total) < 0.005 && /^(eur|usd|usdt|total|valor total|cartera|portfolio)$/i.test(fold(line.name))));
  const sum = lines.filter((line) => !line.cash || line.amount > 0).reduce((acc, line) => acc + line.amount, 0);
  const complete = total != null && total > 0 && Math.abs(sum - total) <= Math.max(1, total * 0.01);
  return { adapter: adapter?.id || null, lines, total, complete };
}

export interface BookPosition { id: string; name: string; value: number; quantity?: number | null }
export type DiffKind = 'new' | 'modified' | 'unchanged' | 'not_visible' | 'review_missing' | 'cash';
export interface DiffItem {
  kind: DiffKind;
  name: string;
  bookId: string | null;
  before: number | null;
  after: number | null;
  /** Qué podría explicar el cambio (no se aplica solo). */
  hint: 'possible_buy' | 'possible_sell' | 'market_move' | 'transfer_or_correction' | null;
}

const sameName = (a: string, b: string) => {
  const x = fold(a).replace(/[^a-z0-9]/g, '');
  const y = fold(b).replace(/[^a-z0-9]/g, '');
  return x === y || (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x)));
};

/**
 * Diferencia entre la captura y lo apuntado. `quantity` de la captura no siempre se ve: sin ella, un cambio de
 * valor puede ser mercado o compra/venta, y se marca como tal. Lo apuntado que no aparece:
 *  - captura parcial → not_visible (no dice nada);
 *  - captura completa → review_missing (quizá se vendió o se movió; el usuario confirma).
 */
export function captureDiff(snapshot: CaptureSnapshot, book: BookPosition[], quantities: Record<string, number> = {}): DiffItem[] {
  const out: DiffItem[] = [];
  const used = new Set<string>();
  for (const line of snapshot.lines) {
    if (line.cash) { out.push({ kind: 'cash', name: line.name, bookId: null, before: null, after: line.amount, hint: null }); continue; }
    const match = book.find((item) => !used.has(item.id) && sameName(item.name, line.name));
    if (!match) { out.push({ kind: 'new', name: line.name, bookId: null, before: null, after: line.amount, hint: 'possible_buy' }); continue; }
    used.add(match.id);
    const delta = Math.round((line.amount - match.value) * 100) / 100;
    if (Math.abs(delta) < 0.01) { out.push({ kind: 'unchanged', name: line.name, bookId: match.id, before: match.value, after: line.amount, hint: null }); continue; }
    const seen = quantities[line.name];
    let hint: DiffItem['hint'] = 'market_move';
    if (seen != null && match.quantity != null && Math.abs(seen - match.quantity) > 1e-9) hint = seen > match.quantity ? 'possible_buy' : 'possible_sell';
    else if (seen == null && Math.abs(delta) > Math.max(5, match.value * 0.25)) hint = 'transfer_or_correction';
    out.push({ kind: 'modified', name: line.name, bookId: match.id, before: match.value, after: line.amount, hint });
  }
  for (const item of book) {
    if (used.has(item.id)) continue;
    out.push({ kind: snapshot.complete ? 'review_missing' : 'not_visible', name: item.name, bookId: item.id, before: item.value, after: null, hint: snapshot.complete ? 'possible_sell' : null });
  }
  return out;
}
