/**
 * MACROFASE 06.5 (C/D): lectura de un plan compartido para dibujarlo. No reparte ni liquida: usa lo que ya calcula
 * el servidor por persona (`spent`, `contributed`, `share`, `net`).
 */
export type TripViewPerson = { id: string; spent: number; contributed: number; share: number; net: number };

const CENT = 0.005;
const TONES = 7;

/** Lo que una persona ha puesto de su bolsillo: gastos que pagó más lo que metió en el bote. */
export function paidOf(person: Pick<TripViewPerson, 'spent' | 'contributed'>): number {
  return (person.spent || 0) + (person.contributed || 0);
}

/**
 * Color estable por participante: tú, siempre la tinta; los demás, por su sitio en el grupo. No depende de los
 * importes, así que no cambia cuando alguien paga más (variables --trip-* de index.css, con variante oscura).
 */
export function tripTones(people: { id: string }[], userId: string): Map<string, { fill: string; you: boolean }> {
  const tones = new Map<string, { fill: string; you: boolean }>();
  let next = 0;
  for (const person of people) {
    if (person.id === userId) tones.set(person.id, { fill: 'var(--trip-you)', you: true });
    else {
      tones.set(person.id, { fill: `var(--trip-${(next % TONES) + 1})`, you: false });
      next += 1;
    }
  }
  return tones;
}

/** Saldo con signo: positivo, a recibir; negativo, a pagar. Lo que redondea a cero va sin signo. */
export function signedEur(value: number, format: (value: number) => string): string {
  if (Math.abs(value) < CENT) return format(0);
  return `${value > 0 ? '+' : '−'}${format(Math.abs(value))}`;
}

/** Quiénes salen en la leyenda corta: todos si caben; si no, tú y quienes más han pagado. */
export function legendPeople<T extends TripViewPerson>(people: T[], userId: string, max: number): { shown: T[]; rest: number } {
  const ranked = people.length <= max ? people : [...people].sort((a, b) => Number(b.id === userId) - Number(a.id === userId) || paidOf(b) - paidOf(a));
  const shown = ranked.slice(0, max);
  return { shown, rest: people.length - shown.length };
}

/**
 * M06.5.B (2): lo que cada persona tiene todavía pendiente en una liquidación, con signo (a recibir en positivo).
 * No reparte nada: suma los pagos que el servidor dejó pactados y que aún no están confirmados. Sirve para no
 * enseñar el saldo neto del reparto (ya pagado en parte) como si fuera lo que falta por pagar.
 */
export function pendingByPerson(settlements: { fromId: string; toId: string; amount: number; status: string }[] | undefined): Map<string, number> {
  const cents = new Map<string, number>();
  for (const row of settlements || []) {
    if (row.status === 'confirmed' || !(row.amount > 0)) continue;
    const value = Math.round(row.amount * 100);
    cents.set(String(row.toId), (cents.get(String(row.toId)) || 0) + value);
    cents.set(String(row.fromId), (cents.get(String(row.fromId)) || 0) - value);
  }
  return new Map([...cents].map(([id, value]) => [id, value / 100]));
}
