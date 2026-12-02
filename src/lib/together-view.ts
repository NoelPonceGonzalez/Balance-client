/**
 * 5.G — Ayudas puras de la pantalla de grupos: comprobar un reparto por importes o porcentajes antes de enviarlo
 * (la regla y los céntimos definitivos los pone el servidor) y textos de contexto.
 */
export type SplitMode = 'equal' | 'amounts' | 'percent';

export const CONTEXTS: { id: string; label: string }[] = [
  { id: 'couple', label: 'Pareja' }, { id: 'trip', label: 'Viaje' }, { id: 'friends', label: 'Amigos' }, { id: 'group', label: 'Grupo' },
  { id: 'home', label: 'Vivienda' }, { id: 'event', label: 'Evento' }, { id: 'goal', label: 'Objetivo común' },
];

const num = (raw: string) => {
  const value = Number(String(raw).replace(',', '.'));
  return Number.isFinite(value) ? value : NaN;
};

export interface SplitCheck { ok: boolean; sum: number; text: string; values: Record<string, number> }

export function checkSplit(mode: SplitMode, amount: number, parts: Record<string, string>): SplitCheck {
  if (mode === 'equal') return { ok: true, sum: amount, text: '', values: {} };
  const values: Record<string, number> = {};
  for (const [id, raw] of Object.entries(parts)) {
    if (String(raw).trim() === '') continue;
    const value = num(raw);
    if (Number.isNaN(value) || value < 0) return { ok: false, sum: 0, text: 'Cada parte tiene que ser un número positivo.', values };
    if (value > 0) values[id] = value;
  }
  const sum = Math.round(Object.values(values).reduce((acc, value) => acc + value, 0) * 100) / 100;
  if (!Object.keys(values).length) return { ok: false, sum, text: 'Pon la parte de al menos una persona.', values };
  if (mode === 'amounts') {
    const ok = Math.round(sum * 100) === Math.round(amount * 100);
    return { ok, sum, text: ok ? 'Las partes suman el gasto.' : `Las partes suman ${sum.toFixed(2)} € de ${amount.toFixed(2)} €.`, values };
  }
  const ok = Math.abs(sum - 100) < 1e-6;
  return { ok, sum, text: ok ? 'Los porcentajes suman 100 %.' : `Los porcentajes suman ${sum} % de 100 %.`, values };
}

/** Partes iniciales para editar un gasto ya repartido (importes o porcentajes guardados). */
export function partsFrom(mode: SplitMode, shares: { userId: string; amount: number; percent?: number }[] | undefined): Record<string, string> {
  if (!shares?.length || mode === 'equal') return {};
  return Object.fromEntries(shares.map((share) => [String(share.userId), String(mode === 'percent' ? share.percent ?? '' : share.amount)]));
}
