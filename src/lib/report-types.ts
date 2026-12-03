/**
 * MACROFASE 05 (G) — Forma de un informe (copia de tipos del servidor: server/src/ai/reports/types.ts es la fuente). La misma estructura sirve para la pantalla, el PDF, el Excel y el CSV, y para
 * los resúmenes (H): cada cifra lleva un id estable, su unidad y si es registrada, prevista, estimada o del momento.
 * Los % van ya multiplicados por 100. `value: null` = no se sabe (nunca un cero inventado).
 */
export type ReportKind = 'weekly' | 'monthly' | 'annual' | 'investments' | 'custom';

export const REPORT_SCHEMA = 'balance.report.v1';

/** confirmed: registrado en el libro · forecast: previsto · estimate: estimación identificada · current: a fecha de generación. */
export type ReportBasis = 'confirmed' | 'forecast' | 'estimate' | 'current';
export type ReportUnit = 'EUR' | '%' | 'count' | 'date' | 'text' | 'days';

export interface ReportFact {
  id: string;
  label: string;
  value: number | string | null;
  unit: ReportUnit;
  basis: ReportBasis;
  /** Mismo dato del periodo anterior comparable (si lo hay). */
  previous?: number | null;
  delta?: number | null;
  note?: string;
}

export interface ReportColumn {
  key: string;
  label: string;
  unit: ReportUnit;
}

export interface ReportTable {
  columns: ReportColumn[];
  rows: Record<string, number | string | null>[];
}

export interface ReportChart {
  id: string;
  type: 'bars' | 'line' | 'share';
  title: string;
  unit: 'EUR' | '%';
  series: { key: string; label: string }[];
  points: { label: string; values: Record<string, number | null> }[];
}

export interface ReportSection {
  id: string;
  title: string;
  status: 'ok' | 'empty' | 'insufficient';
  basis: ReportBasis;
  facts: ReportFact[];
  table?: ReportTable;
  chart?: ReportChart;
  notes: string[];
}

/** Frase determinista del resumen (H): siempre apoyada en cifras del propio informe. */
export interface ReportStatement {
  id: string;
  text: string;
  /** ids de las cifras en que se apoya (todas existen en el informe). */
  facts: string[];
  tone: 'neutral' | 'positive' | 'attention';
}

export interface ReportContent {
  schema: typeof REPORT_SCHEMA;
  version: string;
  kind: ReportKind;
  title: string;
  period: { from: string; to: string; label: string; days: number; partial: boolean; elapsedDays: number; timezone: string; previous: { from: string; to: string; label: string } | null };
  generatedAt: string;
  asOf: string;
  currency: 'EUR';
  sections: ReportSection[];
  statements: ReportStatement[];
  meta: {
    sources: string[];
    coverage: { complete: boolean; missing: string[]; unknownMoves: number; uncategorized: number };
    limitations: string[];
    basisNote: string;
    disclaimer: string | null;
  };
}
