/**
 * MACROFASE 05 (G) — Exportar un informe en el propio dispositivo: CSV y Excel. No se sube a ningún sitio, no hay
 * enlaces públicos ni correo. Protección contra fórmulas: un texto que empieza por = + - @ tabulador o retorno se
 * escribe con un apóstrofo delante (CSV) y en Excel todas las celdas de texto van como texto, nunca como fórmula.
 */
import type { Cell, Row, Sheet } from 'write-excel-file/browser';
import { brandMarkPng } from './brand-mark';
import type { ReportBasis, ReportContent, ReportKind, ReportSection, ReportUnit } from './report-types';

export const BASIS_LABEL: Record<ReportBasis, string> = {
  confirmed: 'Registrado',
  forecast: 'Previsto',
  estimate: 'Estimación',
  current: 'A fecha de generación',
};

export const KIND_LABEL: Record<ReportKind, string> = {
  weekly: 'Semanal',
  monthly: 'Mensual',
  annual: 'Anual',
  investments: 'Inversiones',
  custom: 'Personalizado',
};

const DANGEROUS = /^[=+\-@\t\r]/;

/** Texto seguro para hojas de cálculo: neutraliza las fórmulas (OWASP «CSV injection»). */
export function safeText(value: string): string {
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ');
  return DANGEROUS.test(clean) ? `'${clean}` : clean;
}

/** Número con coma decimal (Excel en español), sin miles: así se abre como número. */
function csvNumber(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

function csvField(value: string | number | null | undefined): string {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? csvNumber(value) : '';
  const text = safeText(value);
  return /[";\n\r]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

function unitText(unit: ReportUnit): string {
  return unit === 'EUR' ? '€' : unit === '%' ? '%' : unit === 'days' ? 'días' : '';
}

export function reportFileName(report: ReportContent, ext: string): string {
  const kind = KIND_LABEL[report.kind].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  return `Balance-Informe-${kind}-${report.period.from}${report.period.from === report.period.to ? '' : `_${report.period.to}`}.${ext}`;
}

/** Un CSV con todo el informe: cabecera, frases, cifras y cada tabla. Separador «;» y BOM para Excel. */
export function reportCsv(report: ReportContent): string {
  const lines: string[] = [];
  const row = (...cells: (string | number | null | undefined)[]) => lines.push(cells.map(csvField).join(';'));
  row('Balance', report.title);
  row('Periodo', report.period.label);
  row('Desde', report.period.from);
  row('Hasta', report.period.to);
  row('Generado', report.generatedAt);
  row('Zona horaria', report.period.timezone);
  row('Moneda', report.currency);
  if (report.meta.disclaimer) row('Aviso', report.meta.disclaimer);
  lines.push('');
  if (report.statements.length) {
    row('Resumen');
    for (const statement of report.statements) row(statement.text);
    lines.push('');
  }
  row('Apartado', 'Dato', 'Valor', 'Unidad', 'Base', 'Periodo anterior', 'Diferencia', 'Nota');
  for (const section of report.sections) {
    for (const fact of section.facts) {
      row(section.title, fact.label, fact.value, unitText(fact.unit), BASIS_LABEL[fact.basis], fact.previous ?? null, fact.delta ?? null, fact.note ?? '');
    }
  }
  for (const section of report.sections) {
    if (!section.table?.rows.length) continue;
    lines.push('');
    row(section.title);
    row(...section.table.columns.map((column) => `${column.label}${column.unit === 'EUR' ? ' (€)' : column.unit === '%' ? ' (%)' : ''}`));
    for (const item of section.table.rows) row(...section.table.columns.map((column) => item[column.key] ?? null));
  }
  lines.push('');
  row('Fuentes', report.meta.sources.join(' · '));
  row('Bases', report.meta.basisNote);
  for (const item of report.meta.coverage.missing) row('Falta', item);
  for (const item of report.meta.limitations) row('Limitación', item);
  return `\ufeff${lines.join('\r\n')}\r\n`;
}

/* ───────────── Excel ───────────── */

const INK = '#0A0A0A';
const MUTED = '#71717A';
const EUR = '#,##0.00 "€"';
const EUR_SIGNED = '+#,##0.00 "€";-#,##0.00 "€";0.00 "€"';
const PCT = '0.0 "%"';
const DATE = 'dd/mm/yyyy';

type CellObject = Exclude<Cell, null | undefined | string | number | boolean | Date>;

function text(value: string, extra: Partial<CellObject> = {}): CellObject {
  return { value: safeText(value), type: String, ...extra } as CellObject;
}

function valueCell(value: string | number | null | undefined, unit: ReportUnit, signed = false): Cell {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    if (unit === 'EUR') return { value: Math.round(value * 100) / 100, type: Number, format: signed ? EUR_SIGNED : EUR };
    if (unit === '%') return { value, type: Number, format: PCT };
    return { value, type: Number };
  }
  if (unit === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return { value: new Date(Date.UTC(y, m - 1, d)), type: Date, format: DATE };
  }
  return text(value);
}

function head(titles: string[]): Row {
  return titles.map((title) => text(title, { fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: INK, alignVertical: 'center', height: 24 }));
}

/** Nombre de hoja válido en Excel (≤ 31, sin []:*?/\) y único. */
function sheetName(title: string, used: Set<string>): string {
  const base = title.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Hoja';
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${base.slice(0, 26)} ${n}`;
  used.add(name.toLowerCase());
  return name;
}

function factsRows(sections: ReportSection[]): Row[] {
  const rows: Row[] = [head(['Apartado', 'Dato', 'Valor', 'Base', 'Periodo anterior', 'Diferencia', 'Nota'])];
  for (const section of sections) {
    for (const fact of section.facts) {
      rows.push([
        text(section.title), text(fact.label), valueCell(fact.value, fact.unit), text(BASIS_LABEL[fact.basis]),
        valueCell(fact.previous ?? null, fact.unit), valueCell(fact.delta ?? null, fact.unit, true), fact.note ? text(fact.note) : null,
      ]);
    }
  }
  return rows;
}

export function reportWorkbookSheets(report: ReportContent, mark: Blob | null = null): Sheet<Blob>[] {
  const used = new Set<string>();
  const summary: Row[] = [
    [null],
    [null, text(report.title, { fontWeight: 'bold', fontSize: 18, textColor: INK, height: 30 })],
    [null, text(report.period.label, { textColor: MUTED })],
    [null, text(`Generado: ${report.generatedAt.replace('T', ' ').slice(0, 16)} (UTC) · Zona: ${report.period.timezone} · Euros`, { textColor: MUTED, fontSize: 9 })],
    ...(report.meta.disclaimer ? [[null, text(report.meta.disclaimer, { fontWeight: 'bold', textColor: INK })] as Row] : []),
    [null],
    ...report.statements.map((statement) => [null, text(`• ${statement.text}`)] as Row),
    [null],
  ];
  const sheets: Sheet<Blob>[] = [
    {
      sheet: sheetName('Resumen', used),
      data: summary,
      columns: [{ width: 4 }, { width: 110 }],
      showGridLines: false,
      images: mark ? [{ content: mark, contentType: 'image/png', width: 30, height: 27, dpi: 96, anchor: { row: 1, column: 1 }, offsetX: 4, offsetY: 4, title: 'Balance' }] : undefined,
    },
    { sheet: sheetName('Cifras', used), data: factsRows(report.sections), stickyRowsCount: 1, columns: [{ width: 28 }, { width: 40 }, { width: 18 }, { width: 22 }, { width: 18 }, { width: 18 }, { width: 30 }], showGridLines: false },
  ];
  for (const section of report.sections) {
    const table = section.table;
    if (!table?.rows.length) continue;
    sheets.push({
      sheet: sheetName(section.title, used),
      data: [head(table.columns.map((column) => column.label)), ...table.rows.map((item) => table.columns.map((column) => valueCell(item[column.key] ?? null, column.unit, column.key === 'delta')))],
      stickyRowsCount: 1,
      columns: table.columns.map((column) => ({ width: column.unit === 'text' ? 34 : 18 })),
      showGridLines: false,
    });
  }
  const notes: Row[] = [
    head(['Notas del informe']),
    text(`Fuentes: ${report.meta.sources.join(' · ')}`),
    text(report.meta.basisNote),
    ...report.meta.limitations.map((item) => text(`Limitación: ${item}`)),
    ...report.meta.coverage.missing.map((item) => text(`Falta: ${item}`)),
    ...report.sections.flatMap((section) => section.notes.map((note) => text(`${section.title}: ${note}`))),
  ].map((item) => (Array.isArray(item) ? item : [item]));
  sheets.push({ sheet: sheetName('Notas', used), data: notes, columns: [{ width: 120 }], showGridLines: false });
  return sheets;
}

/** Descarga en el dispositivo (sin subir nada). */
export async function downloadReportWorkbook(report: ReportContent): Promise<void> {
  const [{ default: writeXlsxFile }, mark] = await Promise.all([import('write-excel-file/browser'), brandMarkPng(136)]);
  await writeXlsxFile(reportWorkbookSheets(report, mark?.blob ?? null), { fontFamily: 'Calibri', fontSize: 11 }).toFile(reportFileName(report, 'xlsx'));
}

export function downloadReportCsv(report: ReportContent): void {
  const blob = new Blob([reportCsv(report)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = reportFileName(report, 'csv');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
