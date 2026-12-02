/**
 * 5.C — Ayudas de presentación de Personal Finance (puras). Los cálculos los hace el servidor; aquí solo se elige qué
 * enseñar: claves de categoría, nombres de mes, el presupuesto que afecta a una categoría y cuánto quedaría.
 */
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Igual que el servidor: sin mayúsculas, acentos ni espacios de más. */
export function categoryKey(name: string | null | undefined): string {
  return (name || '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function monthName(month: string, withYear = true): string {
  const [y, m] = month.split('-').map(Number);
  const name = MONTHS[(m || 1) - 1] || month;
  return `${name[0].toUpperCase()}${name.slice(1)}${withYear ? ` de ${y}` : ''}`;
}

export function shiftMonth(month: string, steps: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + steps;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export interface CategoryRow {
  name: string;
  parent: string | null;
  kind: 'expense' | 'income' | 'both';
  archived: boolean;
  custom?: boolean;
  /** 5.D: la usa el fondo de emergencia. */
  essential?: boolean;
}

/** Categoría principal de un nombre (la madre si es subcategoría conocida). */
export function rootOf(name: string, categories: CategoryRow[]): string {
  const key = categoryKey(name);
  const node = categories.find((item) => categoryKey(item.name) === key);
  return node?.parent || name.trim();
}

/** Categorías que se ofrecen al apuntar: activas y del tipo que toca (sin duplicados). */
export function pickable(categories: CategoryRow[], kind: 'expense' | 'income'): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of categories) {
    if (item.archived || (item.kind !== kind && item.kind !== 'both')) continue;
    const key = categoryKey(item.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item.name);
  }
  return out;
}

export interface BudgetRow {
  id: string;
  category: string;
  amount: number;
  spent: number;
  remaining: number;
  used: number | null;
  over: boolean;
  overBy: number;
}

/** El presupuesto que cubre esa categoría (o su madre) y lo que quedaría tras gastar `extra`. */
export function budgetHint(category: string, budgets: BudgetRow[], categories: CategoryRow[], extra: number): { budget: BudgetRow; after: number } | null {
  if (!category.trim()) return null;
  const root = categoryKey(rootOf(category, categories));
  const budget = budgets.find((row) => categoryKey(rootOf(row.category, categories)) === root);
  if (!budget) return null;
  const spend = Number.isFinite(extra) && extra > 0 ? extra : 0;
  return { budget, after: Math.round((budget.remaining - spend) * 100) / 100 };
}

export const STATUS_LABEL: Record<string, string> = {
  expected: 'Previsto',
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  skipped: 'Omitido',
  cancelled: 'Cancelado',
};
