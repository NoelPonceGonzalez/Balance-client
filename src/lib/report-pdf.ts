/**
 * MACROFASE 05 (G) — PDF de un informe con la identidad de Balance (balanza, tipografía, tinta), paginado y con sus
 * gráficas dibujadas en vectorial. Se genera en el dispositivo; no se sube ni se comparte. No toca el PDF de la Renta.
 */
import type { jsPDF as JsPdf } from 'jspdf';
import type { CellInput } from 'jspdf-autotable';
import { BASIS_LABEL } from './report-export';
import type { ReportChart, ReportContent, ReportFact, ReportSection, ReportUnit } from './report-types';

type Rgb = [number, number, number];
const INK: Rgb = [10, 10, 10];
const BODY: Rgb = [39, 39, 42];
const MUTED: Rgb = [113, 113, 122];
const FAINT: Rgb = [161, 161, 170];
const LINE: Rgb = [228, 228, 231];
const SOFT: Rgb = [212, 212, 216];
const GAIN: Rgb = [21, 128, 61];
const LOSS: Rgb = [185, 28, 28];
const WARN: Rgb = [146, 64, 14];
const WARN_BG: Rgb = [255, 251, 235];

/** Número español con punto de miles también en cuatro cifras y guion normal (las fuentes del PDF no tienen otros). */
export function grouped(value: number, decimals: number): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [whole, fraction = ''] = fixed.split('.');
  return `${value < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${fraction ? `,${fraction}` : ''}`;
}

export function pdfValue(value: number | string | null | undefined, unit: ReportUnit, signed = false): string {
  if (value == null || value === '') return '-';
  if (typeof value === 'string') {
    if (unit === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
    return value;
  }
  if (!Number.isFinite(value)) return '-';
  const sign = signed && value > 0.004 ? '+' : '';
  if (unit === 'EUR') return `${sign}${grouped(Math.round(value * 100) / 100, 2)} €`;
  if (unit === '%') return `${sign}${grouped(value, 1)} %`;
  if (unit === 'days') return `${grouped(value, 0)} días`;
  return `${sign}${grouped(value, Number.isInteger(value) ? 0 : 2)}`;
}

function drawScale(doc: JsPdf, x: number, y: number, width: number, ink: Rgb = INK) {
  const s = width / 26;
  const px = (value: number) => x + (value - 3) * s;
  const py = (value: number) => y + (value - 4) * s;
  doc.setDrawColor(...ink);
  doc.setLineWidth(1.6 * s);
  doc.setLineCap('round');
  doc.setLineJoin('round');
  doc.line(px(16), py(6.5), px(16), py(25));
  doc.line(px(12), py(25), px(20), py(25));
  doc.line(px(5.5), py(9.5), px(26.5), py(9.5));
  for (const hang of [8, 24]) {
    doc.line(px(hang), py(9.5), px(hang - 2.6), py(16));
    doc.line(px(hang), py(9.5), px(hang + 2.6), py(16));
    doc.lines([[0.8 * s, 1.3 * s, 4.4 * s, 1.3 * s, 5.2 * s, 0]], px(hang - 2.6), py(16), [1, 1], 'S', false);
  }
  doc.setLineCap('butt');
}

/** Caracteres fuera de la fuente estándar: se sustituyen (si no, jsPDF pasa la frase a UTF-16 y sale ilegible). */
export function pdfSafe(value: string): string {
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0xfeff || code === 0x202f || code === 0x00a0 || code === 0x2009) out += ' ';
    else if (code === 0x2212) out += '-';
    else if (code === 0x2192) out += '->';
    else if (code <= 255 || code === 0x20ac || code === 0x2013 || code === 0x2014 || code === 0x2018 || code === 0x2019 || code === 0x201c || code === 0x201d || code === 0x2022 || code === 0x2026) out += char;
    else out += ' ';
  }
  return out.replace(/ {2,}/g, ' ');
}

const heroIds = ['summary.income', 'summary.spending', 'summary.savings', 'portfolio.value', 'portfolio.unrealized', 'performance.twr', 'wealth.end'];

function heroFacts(report: ReportContent): ReportFact[] {
  const all = new Map(report.sections.flatMap((section) => section.facts.map((fact) => [fact.id, fact] as const)));
  return heroIds.map((id) => all.get(id)).filter((fact): fact is ReportFact => fact != null).slice(0, 3);
}

export async function buildReportPdf(report: ReportContent): Promise<JsPdf> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const writeText = doc.text.bind(doc);
  const splitText = doc.splitTextToSize.bind(doc);
  doc.text = ((text: string | string[], x: number, y: number, options?: unknown) => writeText((Array.isArray(text) ? text.map((item) => pdfSafe(item)) : pdfSafe(text)) as string, x, y, options as never)) as typeof doc.text;
  doc.splitTextToSize = ((text: string, size: number) => splitText(pdfSafe(text), size)) as typeof doc.splitTextToSize;
  doc.setProperties({ title: pdfSafe(`${report.title} · ${report.period.label}`), author: 'Balance', subject: pdfSafe(report.period.label), creator: 'Balance' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 48;
  const inner = width - margin * 2;
  const top = 106;
  const bottom = height - 64;
  const made = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short', timeZone: report.period.timezone || 'Europe/Madrid' }).format(new Date(report.generatedAt));

  const tracked = (text: string, x: number, y: number, space: number, align: 'left' | 'right' = 'left') => {
    const full = doc.getTextWidth(text) + space * (text.length - 1);
    doc.text(text, align === 'right' ? x - full : x, y, { charSpace: space });
  };
  const headed = new Set<number>();
  const header = () => {
    const page = doc.getCurrentPageInfo().pageNumber;
    if (headed.has(page)) return;
    headed.add(page);
    drawScale(doc, margin + 2, 32, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...INK);
    tracked('BALANCE', margin - 1, 66, 1.6);
    doc.setTextColor(...MUTED);
    tracked(report.title.toUpperCase(), width - margin, 48, 1.2, 'right');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(report.period.label, width - margin, 62, { align: 'right' });
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.8);
    doc.line(margin, 78, width - margin, 78);
  };
  let y = top;
  const newPage = () => {
    doc.addPage();
    header();
    y = top;
  };
  const room = (needed: number) => {
    if (y + needed > bottom) newPage();
  };
  const paragraph = (text: string, size = 8.5, color: Rgb = MUTED, indent = 0) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, inner - indent) as string[];
    room(lines.length * (size + 3) + 4);
    doc.text(lines, margin + indent, y);
    y += lines.length * (size + 3) + 4;
  };

  header();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(...INK);
  doc.text(report.title, margin, y + 12);
  y += 32;
  paragraph(`${report.period.label}. Generado el ${made}. Cifras en euros.${report.period.partial ? ' Periodo en curso: faltan los días que aún no han pasado.' : ''}`, 9.5);
  y += 6;

  if (report.meta.disclaimer) {
    doc.setFillColor(...WARN_BG);
    doc.roundedRect(margin, y, inner, 26, 6, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...WARN);
    doc.text(report.meta.disclaimer, margin + 12, y + 16.5);
    y += 38;
  }

  const hero = heroFacts(report);
  if (hero.length) {
    const heroHeight = 84;
    doc.setFillColor(...INK);
    doc.roundedRect(margin, y, inner, heroHeight, 12, 12, 'F');
    const column = inner / hero.length;
    hero.forEach((fact, index) => {
      const x = margin + index * column + 18;
      if (index > 0) {
        doc.setDrawColor(63, 63, 70);
        doc.setLineWidth(0.6);
        doc.line(margin + index * column, y + 16, margin + index * column, y + heroHeight - 16);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...FAINT);
      tracked(fact.label.toUpperCase().slice(0, 34), x, y + 24, 0.8);
      doc.setFontSize(18);
      doc.setTextColor(255, 255, 255);
      doc.text(pdfValue(fact.value, fact.unit), x, y + 50);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...FAINT);
      const sub = fact.previous != null && fact.delta != null ? `Anterior ${pdfValue(fact.previous, fact.unit)} (${pdfValue(fact.delta, fact.unit, true)})` : BASIS_LABEL[fact.basis];
      doc.text(sub, x, y + 67);
    });
    y += heroHeight + 26;
  }

  if (report.statements.length) {
    heading('En resumen');
    for (const statement of report.statements) {
      doc.setFontSize(9.5);
      const lines = doc.splitTextToSize(statement.text, inner - 14) as string[];
      room(lines.length * 13 + 4);
      doc.setFillColor(...(statement.tone === 'attention' ? WARN : statement.tone === 'positive' ? GAIN : INK));
      doc.circle(margin + 2.5, y - 3, 1.6, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...BODY);
      doc.text(lines, margin + 12, y);
      y += lines.length * 13 + 4;
    }
    y += 12;
  }

  function heading(title: string, aside?: string) {
    room(90);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...INK);
    doc.text(title, margin, y);
    if (aside) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      doc.text(aside, width - margin, y, { align: 'right' });
    }
    y += 16;
  }

  const table = (headRow: string[], body: CellInput[][], right: number[]) => {
    autoTable(doc, {
      startY: y,
      head: [headRow.map((title) => title.toUpperCase())],
      body,
      margin: { left: margin, right: margin, top, bottom: 64 },
      theme: 'plain',
      styles: { font: 'helvetica', fontSize: 8.5, textColor: BODY, cellPadding: { top: 5.5, bottom: 5.5, left: 0, right: 8 }, lineColor: LINE, lineWidth: { bottom: 0.5 }, valign: 'middle', overflow: 'linebreak' },
      headStyles: { fontStyle: 'bold', fontSize: 6.5, textColor: MUTED, lineColor: INK, lineWidth: { bottom: 0.8 }, cellPadding: { top: 4, bottom: 5, left: 0, right: 8 } },
      didParseCell: (data) => {
        data.cell.styles.halign = right.includes(data.column.index) ? 'right' : 'left';
      },
      didDrawPage: () => header(),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  };

  const tinted = (value: number | null | undefined, unit: ReportUnit): CellInput => {
    if (value == null) return '-';
    return { content: pdfValue(value, unit, true), styles: { textColor: value < -0.004 ? LOSS : INK } };
  };

  const chart = (spec: ReportChart) => {
    const series = spec.series.slice(0, 2);
    const points = spec.points.filter((point) => series.some((item) => point.values[item.key] != null));
    if (points.length < 2 && spec.type !== 'share') return;
    if (!points.length) return;
    const boxHeight = spec.type === 'share' ? Math.min(points.length, 8) * 18 + 10 : 120;
    room(boxHeight + 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(spec.title.toUpperCase(), margin, y);
    y += 10;
    if (spec.type === 'share') {
      const rows = points.slice(0, 8);
      const max = Math.max(...rows.map((point) => Math.abs(point.values[series[0].key] ?? 0)), 1);
      const labelWidth = 130;
      for (const point of rows) {
        const value = point.values[series[0].key] ?? 0;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...BODY);
        doc.text((doc.splitTextToSize(point.label, labelWidth - 6) as string[])[0] || '', margin, y + 8);
        doc.setFillColor(...SOFT);
        doc.rect(margin + labelWidth, y + 2, inner - labelWidth - 80, 7, 'F');
        doc.setFillColor(...INK);
        doc.rect(margin + labelWidth, y + 2, Math.max(1, ((inner - labelWidth - 80) * Math.abs(value)) / max), 7, 'F');
        doc.text(pdfValue(value, spec.unit === '%' ? '%' : 'EUR'), width - margin, y + 8, { align: 'right' });
        y += 18;
      }
      y += 8;
      return;
    }
    const values = points.flatMap((point) => series.map((item) => point.values[item.key])).filter((value): value is number => value != null && Number.isFinite(value));
    const min = spec.type === 'bars' ? Math.min(0, ...values) : Math.min(...values);
    const max = Math.max(...values, spec.type === 'bars' ? 0 : -Infinity);
    const span = max - min || 1;
    const plotTop = y;
    const plotHeight = 92;
    const yOf = (value: number) => plotTop + plotHeight - ((value - min) / span) * plotHeight;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.5);
    doc.line(margin, plotTop + plotHeight, width - margin, plotTop + plotHeight);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(pdfValue(max, 'EUR'), width - margin, plotTop - 2, { align: 'right' });
    if (spec.type === 'bars') {
      const slot = inner / points.length;
      const barWidth = Math.max(2, Math.min(16, (slot - 6) / series.length));
      points.forEach((point, index) => {
        series.forEach((item, s) => {
          const value = point.values[item.key];
          if (value == null) return;
          const top = yOf(Math.max(0, value));
          const bottomY = yOf(Math.min(0, value));
          doc.setFillColor(...(s === 0 ? FAINT : INK));
          doc.rect(margin + index * slot + (slot - barWidth * series.length) / 2 + s * barWidth, top, barWidth - 1, Math.max(0.5, bottomY - top), 'F');
        });
        if (points.length <= 12 || index % Math.ceil(points.length / 12) === 0) {
          doc.text((point.label.split(' de ')[0] || point.label).slice(0, 10), margin + index * slot + slot / 2, plotTop + plotHeight + 9, { align: 'center' });
        }
      });
    } else {
      const step = inner / Math.max(1, points.length - 1);
      doc.setDrawColor(...INK);
      doc.setLineWidth(1.2);
      let previous: [number, number] | null = null;
      points.forEach((point, index) => {
        const value = point.values[series[0].key];
        if (value == null) { previous = null; return; }
        const at: [number, number] = [margin + index * step, yOf(value)];
        if (previous) doc.line(previous[0], previous[1], at[0], at[1]);
        previous = at;
      });
      doc.text(pdfValue(min, 'EUR'), width - margin, plotTop + plotHeight - 3, { align: 'right' });
      doc.text(points[0].label, margin, plotTop + plotHeight + 9);
      doc.text(points[points.length - 1].label, width - margin, plotTop + plotHeight + 9, { align: 'right' });
    }
    // Leyenda
    let x = margin;
    const legendY = plotTop + plotHeight + 20;
    series.forEach((item, s) => {
      doc.setFillColor(...(spec.type === 'line' || s === 1 ? INK : FAINT));
      doc.rect(x, legendY - 5, 7, 5, 'F');
      doc.setTextColor(...BODY);
      doc.text(item.label, x + 10, legendY);
      x += doc.getTextWidth(item.label) + 26;
    });
    y = legendY + 14;
  };

  const section = (item: ReportSection) => {
    const empty = item.status !== 'ok' && !item.facts.length && !item.table?.rows.length;
    heading(item.title, item.status === 'insufficient' ? 'Datos insuficientes' : BASIS_LABEL[item.basis]);
    if (empty) {
      paragraph(item.notes[0] || 'Sin datos en este periodo.', 9, MUTED);
      for (const note of item.notes.slice(1)) paragraph(note, 7.5, FAINT);
      y += 8;
      return;
    }
    if (item.facts.length) {
      const withPrevious = item.facts.some((fact) => fact.previous !== undefined);
      table(
        withPrevious ? ['Dato', 'Valor', 'Anterior', 'Diferencia', 'Base'] : ['Dato', 'Valor', 'Base'],
        item.facts.map((fact) => (withPrevious
          ? [fact.label, { content: pdfValue(fact.value, fact.unit), styles: { fontStyle: 'bold', textColor: INK } }, pdfValue(fact.previous ?? null, fact.unit), tinted(fact.delta ?? null, fact.unit), BASIS_LABEL[fact.basis]]
          : [fact.label, { content: pdfValue(fact.value, fact.unit), styles: { fontStyle: 'bold', textColor: INK } }, BASIS_LABEL[fact.basis]])),
        withPrevious ? [1, 2, 3] : [1],
      );
    }
    if (item.chart) chart(item.chart);
    if (item.table?.rows.length) {
      const columns = item.table.columns;
      const right = columns.map((column, index) => (column.unit === 'text' || column.unit === 'date' ? -1 : index)).filter((index) => index >= 0);
      table(columns.map((column) => column.label), item.table.rows.slice(0, 60).map((row) => columns.map((column) => (column.key === 'delta' ? tinted(row[column.key] as number | null, column.unit) : pdfValue(row[column.key] ?? null, column.unit)))), right);
      if (item.table.rows.length > 60) paragraph(`Se muestran 60 de ${item.table.rows.length} filas. El Excel y el CSV las llevan todas.`, 7.5, FAINT);
    }
    for (const note of item.notes) paragraph(note, 7.5, MUTED);
    y += 14;
  };

  for (const item of report.sections) section(item);

  heading('Sobre este informe');
  paragraph(report.meta.basisNote, 8, BODY);
  paragraph(`Fuentes: ${report.meta.sources.join(' · ')}.`, 8, BODY);
  for (const item of report.meta.limitations) paragraph(`· ${item}`, 8, MUTED);
  if (report.meta.coverage.missing.length) {
    paragraph('Datos que faltan:', 8, WARN);
    for (const item of report.meta.coverage.missing) paragraph(`· ${item}`, 8, WARN, 8);
  }
  paragraph(`Versión del cálculo: ${report.version}. Zona horaria: ${report.period.timezone}.`, 7, FAINT);

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.5);
    doc.line(margin, height - 46, width - margin, height - 46);
    drawScale(doc, margin, height - 36, 11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK);
    doc.text('Balance', margin + 16, height - 28);
    const brand = doc.getTextWidth('Balance');
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text('·  Informe informativo. No es asesoramiento financiero ni una declaración fiscal.', margin + 16 + brand + 5, height - 28);
    doc.text(`Página ${page} de ${pages}`, width - margin, height - 28, { align: 'right' });
  }
  return doc;
}

export async function downloadReportPdf(report: ReportContent, fileName: string): Promise<void> {
  const doc = await buildReportPdf(report);
  doc.save(fileName);
}
