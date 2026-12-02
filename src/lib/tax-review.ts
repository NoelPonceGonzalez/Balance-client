/**
 * 5.F — Revisión del informe fiscal sin tocar su cálculo (FIFO y resultados se quedan como están). Añade:
 * resumen anual (ganancias y pérdidas por separado), inventario de lotes, detalle de ventas parciales,
 * retenciones conocidas, revisión de calidad, puntos españoles que piden revisión normativa y los metadatos que
 * todo informe exportado lleva: ejercicio, fecha de generación, moneda, cobertura, criterio y limitaciones.
 */
import { csvCell } from './csv-read';
import type { IncomeKind, TaxReport } from './tax-report';

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const sum = <T>(items: T[], pick: (item: T) => number) => round(items.reduce((acc, item) => acc + pick(item), 0));

export interface AnnualSummary {
  year: number;
  gains: number;
  losses: number;
  net: number;
  deferred: number;
  bySegment: { crypto: { gains: number; losses: number }; securities: { gains: number; losses: number } };
  income: Record<IncomeKind, number>;
  withholding: { known: number; rowsWithData: number; rows: number };
  /** Dividendos con retención apuntada: neto cobrado + retención (bruto estimado). */
  dividendsGrossEstimate: number | null;
  disposals: number;
  partialSales: number;
  openLots: number;
}

export function annualSummary(report: TaxReport): AnnualSummary {
  const real = report.disposals;
  const gainsOf = (items: typeof real) => sum(items.filter((item) => item.gain > 0), (item) => item.gain);
  const lossesOf = (items: typeof real) => sum(items.filter((item) => item.gain < 0), (item) => -item.gain);
  const income = { Intereses: 0, Staking: 0, Dividendos: 0, Recompensas: 0 } as Record<IncomeKind, number>;
  for (const item of report.incomes) income[item.kind] = round(income[item.kind] + item.eur);
  const dividends = report.incomes.filter((item) => item.kind === 'Dividendos');
  const known = sum(report.incomes, (item) => item.withholding ?? 0);
  const withData = report.incomes.reduce((acc, item) => acc + (item.withheldCount ?? 0), 0);
  return {
    year: report.year,
    gains: gainsOf(real),
    losses: lossesOf(real),
    net: sum(real, (item) => item.gain),
    deferred: sum(real, (item) => item.deferred),
    bySegment: {
      crypto: { gains: gainsOf(real.filter((item) => item.crypto)), losses: lossesOf(real.filter((item) => item.crypto)) },
      securities: { gains: gainsOf(real.filter((item) => !item.crypto)), losses: lossesOf(real.filter((item) => !item.crypto)) },
    },
    income,
    withholding: { known, rowsWithData: withData, rows: report.incomes.reduce((acc, item) => acc + item.count, 0) },
    dividendsGrossEstimate: dividends.some((item) => (item.withheldCount ?? 0) > 0) ? round(income.Dividendos + sum(dividends, (item) => item.withholding ?? 0)) : null,
    disposals: real.length,
    partialSales: real.filter((item) => (item.lots?.length ?? 0) > 1).length,
    openLots: report.openLots?.length ?? 0,
  };
}

export interface QualityIssue { level: 'blocker' | 'review' | 'info'; text: string }

/** Lo que impide fiarse de una cifra (blocker), lo que conviene mirar (review) y lo que conviene saber (info). */
export function qualityReview(report: TaxReport): QualityIssue[] {
  const out: QualityIssue[] = [];
  const unpriced = report.disposals.filter((item) => !item.priced);
  if (unpriced.length) out.push({ level: 'blocker', text: `${unpriced.length} transmisión${unpriced.length === 1 ? '' : 'es'} sin precio en euros: van a 0 € y hay que completarlas.` });
  const unpricedIncome = report.incomes.filter((item) => !item.priced);
  if (unpricedIncome.length) out.push({ level: 'blocker', text: `${unpricedIncome.length} grupo${unpricedIncome.length === 1 ? '' : 's'} de rendimientos sin precio: su importe está incompleto.` });
  const uncovered = report.disposals.filter((item) => item.uncovered > 0);
  if (uncovered.length) out.push({ level: 'review', text: `${uncovered.length} venta${uncovered.length === 1 ? '' : 's'} con unidades sin compra apuntada (coste 0 €): falta historial de compras.` });
  const zeroCost = report.disposals.filter((item) => item.cost === 0 && item.uncovered === 0 && item.kind !== 'Comisión');
  if (zeroCost.length) out.push({ level: 'review', text: `${zeroCost.length} venta${zeroCost.length === 1 ? '' : 's'} con coste 0 € (regalos, recompensas sin valor o apuntes incompletos).` });
  const dividends = report.incomes.filter((item) => item.kind === 'Dividendos');
  const noWithholding = dividends.filter((item) => (item.withheldCount ?? 0) < item.count);
  if (noWithholding.length) out.push({ level: 'info', text: 'Hay dividendos sin la retención apuntada: el informe no la conoce y no la inventa. Compruébala en el certificado del bróker.' });
  if (report.disposals.some((item) => item.deferred > 0)) out.push({ level: 'info', text: 'Hay pérdidas aplazadas por recompra (art. 33.5.f LIRPF): no restan este año.' });
  if (report.yearEnd.live) out.push({ level: 'info', text: 'El ejercicio no ha terminado: los saldos a 31 de diciembre son los de hoy.' });
  return out;
}

/** Puntos con criterio español que el informe aplica pero que piden revisión normativa o del asesor. */
export const NORMATIVE_FLAGS: string[] = [
  'Recompra en dos meses aplicada también a cripto (la DGT no la ha extendido expresamente).',
  'Staking e intereses de plataformas tratados como capital mobiliario (casilla 0027); hay criterios que los tratan como ganancia patrimonial.',
  'Cambios entre formas del mismo activo (ETH y WBETH) tratados como no transmisión; sin consulta vinculante específica.',
  'Escala del ahorro y límite del 25 % de compensación según la normativa vigente al preparar el informe: comprobar la del ejercicio.',
  'Deducción por doble imposición internacional de dividendos: no se calcula; solo se muestran las retenciones apuntadas.',
  'Umbrales de los modelos 720 y 721 (50.000 €): informativos; la obligación depende de la situación completa.',
];

export interface ReportMeta {
  year: number;
  generatedAt: string;
  currency: 'EUR';
  criterion: string;
  coverage: { movements: number; disposals: number; priced: number; pricedShare: number | null; incomes: number };
  limitations: string[];
}

export function reportMeta(report: TaxReport, generatedAt: Date = new Date()): ReportMeta {
  const priced = report.disposals.filter((item) => item.priced).length;
  return {
    year: report.year,
    generatedAt: generatedAt.toISOString(),
    currency: 'EUR',
    criterion: 'FIFO por activo sumando todas las cuentas (art. 37.2 LIRPF); valores en euros de la propia operación o, si no los trae, el precio histórico de la hora.',
    coverage: { movements: report.lines.length, disposals: report.disposals.length, priced, pricedShare: report.disposals.length ? round(priced / report.disposals.length) : null, incomes: report.incomes.length },
    limitations: [
      'Solo incluye lo apuntado en Balance: cuentas, nóminas y operaciones fuera de la app no están.',
      'No es una declaración ni asesoramiento fiscal: la cifra final la da Renta Web con todos tus datos.',
      'Las pérdidas de años anteriores salen del historial de Balance y solo valen si se declararon.',
      'Retenciones: solo las apuntadas; no se calcula la deducción por doble imposición.',
      ...(report.yearEnd.live ? ['Ejercicio en curso: cifras provisionales.'] : []),
    ],
  };
}

/** CSV del informe con cabecera de metadatos y secciones; celdas protegidas frente a fórmulas. */
export function taxCsv(report: TaxReport, meta: ReportMeta = reportMeta(report)): string {
  const rows: (string | number | null)[][] = [];
  const blank = () => rows.push([]);
  const summary = annualSummary(report);
  rows.push(['Balance · Informe fiscal', `Ejercicio ${meta.year}`]);
  rows.push(['Generado', meta.generatedAt]);
  rows.push(['Moneda', meta.currency]);
  rows.push(['Criterio', meta.criterion]);
  rows.push(['Cobertura', `${meta.coverage.disposals} transmisiones (${meta.coverage.priced} con precio), ${meta.coverage.incomes} grupos de rendimientos, ${meta.coverage.movements} apuntes del año`]);
  for (const item of meta.limitations) rows.push(['Limitación', item]);
  for (const item of NORMATIVE_FLAGS) rows.push(['Revisión normativa', item]);
  blank();
  rows.push(['Resumen', 'Ganancias', 'Pérdidas', 'Neto', 'Pérdida aplazada']);
  rows.push(['Total', summary.gains, summary.losses, summary.net, summary.deferred]);
  rows.push(['Cripto', summary.bySegment.crypto.gains, summary.bySegment.crypto.losses, null, null]);
  rows.push(['Acciones y ETF', summary.bySegment.securities.gains, summary.bySegment.securities.losses, null, null]);
  blank();
  rows.push(['Transmisiones', 'Fecha', 'Activo', 'Tipo', 'Cantidad', 'Valor de transmisión', 'Coste FIFO', 'Resultado', 'Pérdida aplazada', 'Lotes (fecha:cantidad:coste)', 'Con precio']);
  for (const item of report.disposals) {
    rows.push(['', item.date, item.asset, item.kind, item.quantity, item.proceeds, item.cost, item.gain, item.deferred, (item.lots || []).map((lot) => `${lot.date}:${lot.quantity}:${lot.cost}`).join(' | '), item.priced ? 'sí' : 'no']);
  }
  blank();
  rows.push(['Rendimientos', 'Mes', 'Tipo', 'Activo', 'Cobros', 'Importe (EUR)', 'Retención conocida', 'Cobros con retención', 'Con precio']);
  for (const item of report.incomes) rows.push(['', item.month, item.kind, item.asset, item.count, item.eur, item.withholding ?? 0, item.withheldCount ?? 0, item.priced ? 'sí' : 'no']);
  blank();
  rows.push(['Lotes abiertos a 31/12', 'Activo', 'Fecha de compra', 'Cantidad', 'Coste unitario', 'Coste']);
  for (const lot of report.openLots || []) rows.push(['', lot.asset, lot.date, lot.quantity, round(lot.unitCost * 100) / 100, lot.cost]);
  blank();
  for (const issue of qualityReview(report)) rows.push(['Calidad', issue.level, issue.text]);
  const number = (value: string | number | null) => (typeof value === 'number' ? String(value).replace('.', ',') : value);
  return `﻿${rows.map((row) => row.map((cell) => csvCell(number(cell))).join(';')).join('\r\n')}\r\n`;
}
