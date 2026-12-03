/**
 * MACROFASE 05 (G): exportaciones de informes. CSV sin fórmulas ejecutables, Excel con celdas de texto (nunca
 * fórmula) y PDF válido con la versión instalada de jsPDF, paginado y sin texto roto.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SAMPLE_REPORT } from './fixtures/report-sample.ts';
import { reportCsv, reportFileName, reportWorkbookSheets, safeText } from './report-export.ts';
import { buildReportPdf, pdfSafe, pdfValue } from './report-pdf.ts';

describe('M05 (G) — CSV y Excel', () => {
  it('neutraliza = + - @ tabulador y retorno al principio de un texto', () => {
    for (const bad of ['=1+1', '+cmd', '-2+3', '@SUM(A1)', '\tx', '\rx']) assert.ok(safeText(bad).startsWith("'"), bad);
    assert.equal(safeText('Vivienda'), 'Vivienda');
    assert.equal(safeText('Caf\u0000e'), 'Caf e');
  });
  it('el CSV no deja ninguna celda que empiece por un carácter de fórmula', () => {
    const csv = reportCsv(SAMPLE_REPORT);
    assert.ok(csv.startsWith('\ufeff'), 'BOM para Excel');
    const cells = csv.slice(1).split('\r\n').flatMap((line) => line.split(';')).map((cell) => cell.replace(/^"/, ''));
    const risky = cells.filter((cell) => /^[=+@\t\r]/.test(cell) || /^-[^\d]/.test(cell));
    assert.deepEqual(risky, []);
    assert.ok(csv.includes(`"'=HYPERLINK(""http://malo.example"",""pulsa"")"`));
    assert.ok(csv.includes('"Ocio; ""con comillas"""'), 'comillas y separador escapados');
  });
  it('los números negativos siguen siendo números (coma decimal)', () => {
    const csv = reportCsv(SAMPLE_REPORT);
    assert.ok(csv.includes(';-203,3;'));
    assert.ok(csv.includes(';1835,4;'));
  });
  it('el CSV lleva periodo, generación, bases y lo que falta', () => {
    const csv = reportCsv(SAMPLE_REPORT);
    for (const piece of ['Noviembre de 2026', '2026-12-02T10:00:00.000Z', 'Europe/Madrid', 'Registrado', 'Falta;1 movimientos sin cambio a euros']) assert.ok(csv.includes(piece), piece);
  });
  it('Excel: ninguna celda es fórmula; los textos peligrosos van neutralizados; importes como número', () => {
    const sheets = reportWorkbookSheets(SAMPLE_REPORT, null);
    assert.ok(sheets.length >= 4);
    const names = sheets.map((sheet) => sheet.sheet);
    assert.equal(new Set(names.map((name) => name.toLowerCase())).size, names.length);
    assert.ok(names.every((name) => name.length <= 31 && !/[[\]:*?/\\]/.test(name)));
    const cells = sheets.flatMap((sheet) => sheet.data.flat()).filter((cell): cell is { value: unknown; type?: unknown } => cell != null && typeof cell === 'object' && !(cell instanceof Date));
    assert.ok(!cells.some((cell) => String(cell.type) === 'Formula' || (cell.type as { name?: string } | undefined)?.name === 'Formula'));
    const texts = cells.filter((cell) => cell.type === String).map((cell) => String(cell.value));
    assert.ok(!texts.some((value) => /^[=+@\t\r]/.test(value) || /^-[^\d]/.test(value)), texts.filter((value) => /^[=+@-]/.test(value)).join(' | '));
    const amounts = cells.filter((cell) => cell.type === Number).map((cell) => cell.value);
    assert.ok(amounts.includes(1835.4));
  });
  it('nombre de archivo sin datos personales', () => {
    assert.equal(reportFileName(SAMPLE_REPORT, 'pdf'), 'Balance-Informe-mensual-2026-11-01_2026-11-30.pdf');
  });
});

describe('M05 (G) — PDF', () => {
  it('formato de cifras español y caracteres seguros', () => {
    assert.equal(pdfValue(1835.4, 'EUR'), '1.835,40 €');
    assert.equal(pdfValue(-203.3, 'EUR', true), '-203,30 €');
    assert.equal(pdfValue(26.6, '%'), '26,6 %');
    assert.equal(pdfValue(null, 'EUR'), '-');
    assert.equal(pdfSafe('ingresos − gasto → ★'), 'ingresos - gasto -> ');
  });
  it('se genera con la versión instalada de jsPDF: válido, con marca, paginado y sin UTF-16', async () => {
    const big = { ...SAMPLE_REPORT, sections: [...SAMPLE_REPORT.sections, ...Array.from({ length: 6 }, (_, n) => ({ ...SAMPLE_REPORT.sections[1], id: `extra-${n}`, title: `Apartado ${n}` }))] };
    const doc = await buildReportPdf(big);
    const bytes = Buffer.from(doc.output('arraybuffer'));
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.ok(doc.getNumberOfPages() >= 2, 'paginado');
    const text = bytes.toString('latin1');
    assert.ok(text.includes('Balance'));
    assert.ok(text.includes(`Página 1 de ${doc.getNumberOfPages()}`));
    assert.ok(!text.includes('þÿ'), 'sin texto pasado a UTF-16');
  });
});
