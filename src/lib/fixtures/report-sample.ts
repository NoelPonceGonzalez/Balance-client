/** MACROFASE 05 (G) — Informe sintético (inventado) para probar exportaciones y PDF. Incluye textos maliciosos. */
import type { ReportContent } from '../report-types';

export const SAMPLE_REPORT: ReportContent = {
  schema: 'balance.report.v1',
  version: 'reports-2026-12-03',
  kind: 'monthly',
  title: 'Informe mensual',
  period: { from: '2026-11-01', to: '2026-11-30', label: 'Noviembre de 2026', days: 30, partial: false, elapsedDays: 30, timezone: 'Europe/Madrid', previous: { from: '2026-10-01', to: '2026-10-31', label: 'Octubre de 2026' } },
  generatedAt: '2026-12-02T10:00:00.000Z',
  asOf: '2026-12-02',
  currency: 'EUR',
  statements: [
    { id: 'spending', text: 'El gasto fue de 1.835 €, un 12,4 % más que en el periodo anterior.', facts: ['summary.spending'], tone: 'attention' },
    { id: 'savings', text: 'Ahorraste 665 € (el 26,6 % de tus ingresos).', facts: ['summary.savings', 'summary.savingsRate'], tone: 'positive' },
  ],
  sections: [
    {
      id: 'summary', title: 'Resumen', status: 'ok', basis: 'confirmed',
      facts: [
        { id: 'summary.income', label: 'Ingresos', value: 2500, unit: 'EUR', basis: 'confirmed', previous: 2500, delta: 0 },
        { id: 'summary.spending', label: 'Gasto (neto de devoluciones)', value: 1835.4, unit: 'EUR', basis: 'confirmed', previous: 1632.1, delta: 203.3 },
        { id: 'summary.savings', label: 'Ahorro (ingresos − gasto)', value: 664.6, unit: 'EUR', basis: 'confirmed', previous: 867.9, delta: -203.3 },
        { id: 'summary.savingsRate', label: 'Tasa de ahorro', value: 26.6, unit: '%', basis: 'confirmed', previous: 34.7, delta: -8.1 },
      ],
      notes: ['Por la fecha contable de cada movimiento.'],
    },
    {
      id: 'categories', title: 'Gasto por categoría', status: 'ok', basis: 'confirmed',
      facts: [{ id: 'categories.top', label: 'Categoría con más gasto', value: 'Vivienda', unit: 'text', basis: 'confirmed' }],
      table: {
        columns: [{ key: 'category', label: 'Categoría', unit: 'text' }, { key: 'eur', label: 'Gasto', unit: 'EUR' }, { key: 'share', label: '% del gasto', unit: '%' }, { key: 'delta', label: 'Diferencia', unit: 'EUR' }],
        rows: [
          { category: 'Vivienda', eur: 850, share: 46.3, delta: 0 },
          { category: '=HYPERLINK("http://malo.example","pulsa")', eur: 120, share: 6.5, delta: 20 },
          { category: '+cmd|calc', eur: 50, share: 2.7, delta: -5 },
          { category: '@SUM(A1:A9)', eur: 10, share: 0.5, delta: null },
          { category: 'Ocio; "con comillas"', eur: 5.5, share: 0.3, delta: 1 },
        ],
      },
      chart: { id: 'categories', type: 'share', title: 'Gasto por categoría', unit: 'EUR', series: [{ key: 'eur', label: 'Gasto' }], points: [{ label: 'Vivienda', values: { eur: 850 } }, { label: 'Otras', values: { eur: 185.5 } }] },
      notes: [],
    },
    {
      id: 'evolution', title: 'Evolución', status: 'ok', basis: 'confirmed', facts: [],
      table: { columns: [{ key: 'period', label: 'Periodo', unit: 'text' }, { key: 'income', label: 'Ingresos', unit: 'EUR' }, { key: 'spending', label: 'Gasto', unit: 'EUR' }], rows: [{ period: 'Octubre de 2026', income: 2500, spending: 1632.1 }, { period: 'Noviembre de 2026', income: 2500, spending: 1835.4 }] },
      chart: { id: 'evolution', type: 'bars', title: 'Ingresos y gasto', unit: 'EUR', series: [{ key: 'income', label: 'Ingresos' }, { key: 'spending', label: 'Gasto' }], points: [{ label: 'Octubre de 2026', values: { income: 2500, spending: 1632.1 } }, { label: 'Noviembre de 2026', values: { income: 2500, spending: 1835.4 } }] },
      notes: [],
    },
    {
      id: 'wealth', title: 'Patrimonio neto', status: 'ok', basis: 'confirmed',
      facts: [{ id: 'wealth.start', label: 'Al empezar', value: 25000, unit: 'EUR', basis: 'confirmed' }, { id: 'wealth.end', label: 'Al terminar', value: 25700, unit: 'EUR', basis: 'confirmed' }],
      chart: { id: 'wealth', type: 'line', title: 'Patrimonio neto', unit: 'EUR', series: [{ key: 'net', label: 'Patrimonio neto' }], points: [{ label: '2026-11-01', values: { net: 25000 } }, { label: '2026-11-15', values: { net: 25300 } }, { label: '2026-11-30', values: { net: 25700 } }] },
      notes: ['La variación incluye cambios de valor de mercado.'],
    },
    { id: 'goals', title: 'Objetivos', status: 'empty', basis: 'current', facts: [], notes: ['No hay objetivos de ahorro.'] },
  ],
  meta: {
    sources: ['Movimientos registrados (libro)', 'Categorías'],
    coverage: { complete: false, missing: ['1 movimientos sin cambio a euros'], unknownMoves: 1, uncategorized: 0 },
    limitations: ['Solo lo registrado en Balance.'],
    basisNote: 'Registrado: está en el libro.',
    disclaimer: null,
  },
};
