/**
 * MACROFASE 05 (C.3) — Sugerencias de categoría para entradas nuevas. Una petición por concepto (con espera
 * corta y caché en memoria de la sesión), sin bloquear nada: si falla o tarda, no se enseña sugerencia.
 */
import { api } from './api';

export interface CategorySuggestion {
  category: string | null;
  source: 'rule' | 'exact' | 'personal' | 'general' | 'ai' | null;
  confidence: 'alta' | 'media' | 'baja' | null;
  reason: string;
  alternatives: string[];
}

export interface SuggestInput {
  description: string;
  amount?: number | null;
  direction: 'out' | 'in';
  kind?: string | null;
}

const memory = new Map<string, CategorySuggestion>();

export function suggestKey(input: SuggestInput): string {
  return `${input.direction}|${input.kind || ''}|${input.description.trim().toLowerCase()}|${input.amount == null ? '' : Math.round(input.amount)}`;
}

/** ¿Merece la pena pedir sugerencia? Concepto con algo reconocible y sin categoría puesta. */
export function wantsSuggestion(description: string, category: string): boolean {
  return !category.trim() && description.replace(/[^\p{L}]/gu, '').length >= 3;
}

export async function suggestCategories(items: SuggestInput[], signal?: AbortSignal): Promise<CategorySuggestion[]> {
  const pending = items.filter((item) => !memory.has(suggestKey(item)));
  if (pending.length) {
    // Uno solo (mientras se escribe): GET, que no vacía las cachés de lectura. Varios (importación): POST.
    const one = pending.length === 1 ? pending[0] : null;
    const query = one ? new URLSearchParams({ description: one.description.slice(0, 300), direction: one.direction, ...(one.kind ? { kind: one.kind } : {}), ...(one.amount != null ? { amount: String(one.amount) } : {}) }) : null;
    const out = query
      ? await api<{ suggestions: CategorySuggestion[] }>(`/api/ai/auto/classify?${query.toString()}`, { signal })
      : await api<{ suggestions: CategorySuggestion[] }>('/api/ai/auto/classify', { method: 'POST', body: JSON.stringify({ items: pending }), signal });
    pending.forEach((item, index) => memory.set(suggestKey(item), out.suggestions[index]));
    if (memory.size > 500) memory.delete(memory.keys().next().value as string);
  }
  return items.map((item) => memory.get(suggestKey(item)) as CategorySuggestion);
}

/** Tras cambiar de usuario o crear una regla, lo recordado deja de valer. */
export function forgetSuggestions(): void {
  memory.clear();
}

export async function rememberCategory(description: string, category: string, direction: 'out' | 'in'): Promise<void> {
  await api('/api/ai/auto/rules', { method: 'POST', body: JSON.stringify({ description, category, direction, origin: 'correction' }) });
  forgetSuggestions();
}

export const SOURCE_TEXT: Record<NonNullable<CategorySuggestion['source']>, string> = {
  rule: 'tu regla',
  exact: 'como siempre',
  personal: 'lo más habitual',
  general: 'por el comercio',
  ai: 'sugerida por IA',
};
