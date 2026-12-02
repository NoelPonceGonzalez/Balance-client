/**
 * 5.H — Entrada rápida (lógica pura). Un gasto o ingreso agrupado es UN movimiento normal con una fecha contable;
 * el periodo (semana, mes o fechas) solo dice qué resume. No reparte el importe por días, no crea tiques y no
 * repite nada solo: una plantilla rellena el formulario y el usuario guarda.
 * Las reglas del periodo son las del servidor (`server/src/domain/period.ts`); aquí se repiten para avisar antes
 * de enviar, pero manda el servidor.
 */
export type PeriodKind = 'week' | 'month' | 'custom';

export interface Period {
  kind: PeriodKind;
  from: string;
  to: string;
}

export type QuickType = 'income' | 'expense';

export interface QuickTemplate {
  id: string;
  label: string;
  type: QuickType;
  category: string;
  description: string;
  /** null = un día (sin periodo). */
  period: PeriodKind | null;
  accountId?: string;
  /** Importe canónico («82.4»). Las plantillas de serie no traen importe. */
  amount?: string;
  /** Periodo del movimiento del que sale «Repetir». */
  source?: Period | null;
}

export const CUSTOM_MAX_DAYS = 366;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

function parts(day: string): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y, m, d];
}

function fromUtc(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

function utc(day: string): number | null {
  if (!DAY.test(day)) return null;
  const [y, m, d] = parts(day);
  const at = Date.UTC(y, m - 1, d);
  const back = new Date(at);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? at : null;
}

/** Hoy en la hora del teléfono (no en UTC: a las 00:30 en Madrid sigue siendo hoy). */
export function localDay(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDays(day: string, days: number): string {
  const at = utc(day);
  return at == null ? day : fromUtc(at + days * 86_400_000);
}

export function dayCount(period: Pick<Period, 'from' | 'to'>): number | null {
  const a = utc(period.from);
  const b = utc(period.to);
  return a == null || b == null ? null : Math.round((b - a) / 86_400_000) + 1;
}

/** Semana de lunes a domingo que contiene ese día. */
export function weekOf(day: string): Period {
  const at = utc(day) ?? Date.now();
  const weekday = (new Date(at).getUTCDay() + 6) % 7;
  const from = fromUtc(at - weekday * 86_400_000);
  return { kind: 'week', from, to: addDays(from, 6) };
}

export function monthOf(day: string): Period {
  const [y, m] = parts(day);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const prefix = `${y}-${String(m).padStart(2, '0')}`;
  return { kind: 'month', from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, '0')}` };
}

export function periodFor(kind: PeriodKind, day: string): Period {
  if (kind === 'week') return weekOf(day);
  if (kind === 'month') return monthOf(day);
  return { kind: 'custom', from: day, to: day };
}

/** Periodo anterior o siguiente del mismo tipo (las fechas a medida se desplazan su propia longitud). */
export function shiftPeriod(period: Period, steps: number): Period {
  if (period.kind === 'week') return weekOf(addDays(period.from, steps * 7));
  if (period.kind === 'month') {
    const [y, m] = parts(period.from);
    const index = y * 12 + (m - 1) + steps;
    return monthOf(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`);
  }
  const length = dayCount(period) ?? 1;
  return { kind: 'custom', from: addDays(period.from, steps * length), to: addDays(period.to, steps * length) };
}

/** Mismas reglas que el servidor. Texto para el usuario o null si vale. */
export function periodProblem(period: Period, date: string): string | null {
  const days = dayCount(period);
  if (days == null) return 'Las fechas del periodo no son válidas.';
  if (days < 1) return 'El periodo tiene que empezar antes de terminar.';
  if (period.kind === 'week' && days !== 7) return 'Una semana son 7 días.';
  if (period.kind === 'month') {
    const month = monthOf(period.from);
    if (month.from !== period.from || month.to !== period.to) return 'El mes tiene que ir del día 1 al último día.';
  }
  if (period.kind === 'custom' && days > CUSTOM_MAX_DAYS) return 'El periodo no puede pasar de un año.';
  if (utc(date) == null) return 'La fecha contable no es válida.';
  if (date < period.from) return 'La fecha contable no puede ser anterior al inicio del periodo.';
  return null;
}

/**
 * Fecha contable por defecto: hoy si el periodo está en curso; su último día si ya terminó; su primer día si aún
 * no ha empezado. El usuario puede cambiarla (no antes del inicio del periodo).
 */
export function accountingDefault(period: Period, today: string): string {
  if (today < period.from) return period.from;
  if (today > period.to) return period.to;
  return today;
}

function dayMonth(day: string, withYear: boolean): string {
  const [y, m, d] = parts(day);
  return `${d} ${SHORT[m - 1]}${withYear ? ` ${y}` : ''}`;
}

/** «Semana del 23 al 29 nov», «Noviembre de 2026», «Del 3 al 15 nov». */
export function periodLabel(period: Period, today?: string): string {
  const [fy, fm, fd] = parts(period.from);
  const [ty, tm] = parts(period.to);
  if (period.kind === 'month') {
    const name = MONTHS[fm - 1];
    return `${name[0].toUpperCase()}${name.slice(1)} de ${fy}`;
  }
  const otherYear = today ? parts(today)[0] !== ty || fy !== ty : fy !== ty;
  const range = fm === tm && fy === ty
    ? `${fd} al ${dayMonth(period.to, otherYear)}`
    : `${dayMonth(period.from, fy !== ty)} al ${dayMonth(period.to, otherYear)}`;
  if (period.from === period.to) return dayMonth(period.from, otherYear);
  return period.kind === 'week' ? `Semana del ${range}` : `Del ${range}`;
}

/** Etiqueta corta para la fila del movimiento. */
export function periodTag(period: Period): string {
  if (period.kind === 'month') return `Mes de ${MONTHS[parts(period.from)[1] - 1]}`;
  const from = parts(period.from);
  const to = parts(period.to);
  const range = from[1] === to[1] ? `${from[2]}–${to[2]} ${SHORT[to[1] - 1]}` : `${dayMonth(period.from, false)} – ${dayMonth(period.to, false)}`;
  return period.kind === 'week' ? `Semana ${range}` : range;
}

/** Lo que el servidor guarda en `period` (o null): solo se acepta la forma completa. */
export function readPeriod(raw: unknown): Period | null {
  const value = raw as Partial<Period> | null | undefined;
  if (!value || (value.kind !== 'week' && value.kind !== 'month' && value.kind !== 'custom')) return null;
  if (typeof value.from !== 'string' || typeof value.to !== 'string') return null;
  return { kind: value.kind, from: value.from, to: value.to };
}

/** Plantillas de serie: rellenan el formulario, nunca guardan nada. Categorías de `CATEGORIES`. */
export const QUICK_PRESETS: QuickTemplate[] = [
  { id: 'compra-semana', label: 'Compra de la semana', type: 'expense', category: 'Alimentación', description: 'Compra de la semana', period: 'week' },
  { id: 'gasolina-mes', label: 'Gasolina del mes', type: 'expense', category: 'Transporte', description: 'Gasolina', period: 'month' },
  { id: 'ocio-semana', label: 'Ocio de la semana', type: 'expense', category: 'Ocio', description: 'Ocio', period: 'week' },
  { id: 'gasto-dia', label: 'Gasto suelto', type: 'expense', category: '', description: '', period: null },
  { id: 'ingreso-mes', label: 'Ingresos del mes', type: 'income', category: 'Otros', description: 'Ingresos varios', period: 'month' },
];

interface RecentRow {
  _id?: string;
  id?: string;
  type: string;
  amount: number;
  date: string;
  category?: string | null;
  description?: string | null;
  accountId: unknown;
  period?: unknown;
}

const norm = (text: string | null | undefined) => (text || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * «Repetir»: los últimos agrupados distintos (por tipo, cuenta, categoría, periodo y concepto), del más nuevo al más
 * antiguo. Cada uno rellena el formulario con el periodo actual; guardar es una operación nueva con su propia clave.
 */
export function recentTemplates(rows: RecentRow[], max = 4): QuickTemplate[] {
  const seen = new Set<string>();
  const out: QuickTemplate[] = [];
  const sorted = [...rows].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const row of sorted) {
    if (row.type !== 'income' && row.type !== 'expense') continue;
    const period = readPeriod(row.period);
    if (!period) continue;
    const accountId = String(row.accountId || '');
    const key = [row.type, accountId, norm(row.category), period.kind, norm(row.description)].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `repetir:${String(row._id || row.id || key)}`,
      label: (row.description || '').trim() || (row.category || '').trim() || (row.type === 'income' ? 'Ingreso' : 'Gasto'),
      type: row.type,
      category: row.category || '',
      description: row.description || '',
      period: period.kind,
      accountId,
      amount: Number.isFinite(row.amount) && row.amount > 0 ? String(row.amount) : undefined,
      source: period,
    });
    if (out.length >= max) break;
  }
  return out;
}

/** Periodo con el que se abre una plantilla: el que contiene hoy; uno a medida, el siguiente al de origen. */
export function templatePeriod(template: QuickTemplate, today: string): Period | null {
  if (!template.period) return null;
  if (template.period === 'custom') {
    if (template.source) return shiftPeriod(template.source, 1);
    return { kind: 'custom', from: addDays(today, -6), to: today };
  }
  return periodFor(template.period, today);
}

export interface OverlapRow {
  id: string;
  date: string;
  amount: number;
  currency: string;
  description: string;
  period: Period | null;
}

export interface Overlaps {
  grouped: OverlapRow[];
  single: { count: number; total: number; items: OverlapRow[] };
}

/**
 * 5.H.5 — Tres casos distintos:
 *   - exact: duplicado exacto (lo dice el servidor con 409 `duplicate` al guardar; aquí no se adivina).
 *   - grouped: otro agrupado de la misma cuenta, tipo y categoría cubre parte de este periodo → podría contarse dos veces.
 *   - singles: ya hay apuntes sueltos de esa categoría dentro del periodo → el agrupado los repetiría si los incluye.
 *   - none: nada se cruza (repetición legítima: otro periodo, otra categoría u otra cuenta).
 * Nunca bloquea ni toca lo anterior: el usuario confirma y sigue.
 */
export function overlapLevel(overlaps: Overlaps | null): 'none' | 'grouped' | 'singles' {
  if (!overlaps) return 'none';
  if (overlaps.grouped.length > 0) return 'grouped';
  if (overlaps.single.count > 0) return 'singles';
  return 'none';
}
