/**
 * M06.5.B (5): texto de las tarjetas del «Resumen» de Inteligencia. Los títulos y etiquetas llegan del servidor
 * pensados para el asistente («Ahorro de 2026-12»); aquí solo se presentan: el mes en palabras y, si dos datos de una
 * misma tarjeta comparten etiqueta (importe y porcentaje), el porcentaje se marca. No cambia ningún dato.
 */
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function humanTitle(title: string): string {
  return title.replace(/\b(20\d{2})-(0[1-9]|1[0-2])\b(?!-\d)/g, (_, year: string, month: string) => `${MONTHS[Number(month) - 1]} de ${year}`);
}

export function factLabels(facts: { label: string; unit?: string }[]): string[] {
  const seen = new Map<string, number>();
  for (const fact of facts) seen.set(fact.label, (seen.get(fact.label) || 0) + 1);
  return facts.map((fact) => ((seen.get(fact.label) || 0) > 1 && fact.unit === '%' ? `${fact.label} (%)` : fact.label));
}
