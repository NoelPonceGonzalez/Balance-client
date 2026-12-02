/**
 * 5.E (B.6) — Lectura de Excel (.xlsx) en el dispositivo. Solo valores: no evalúa fórmulas (usa el último valor
 * que guardó Excel y lo avisa), no ejecuta macros ni abre vínculos externos, no admite DOCTYPE (sin entidades externas).
 */
import { zipEntries, zipRead, type ZipEntry } from './zip-read';

export const XLSX_LIMITS = { rows: 20000, columns: 60, sheets: 30 };

export interface XlsxSheet { name: string; rows: string[][]; truncated: boolean }
export interface XlsxRead { sheets: XlsxSheet[]; warnings: string[] }

const decode = (text: string) => text
  .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const attr = (tag: string, name: string) => {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return match ? decode(match[1]) : null;
};

/** «AB12» → índice de columna 27. */
export function columnIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0].toUpperCase() || 'A';
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

/** Serial de Excel (sistema 1900) → fecha ISO. */
export function excelDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 80000) return null;
  const at = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
  return at.toISOString().slice(0, 10);
}

const DATE_FORMAT_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function dateStyles(styles: string): Set<number> {
  const custom = new Map<number, string>();
  for (const match of styles.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(attr(match[0], 'numFmtId'));
    custom.set(id, attr(match[0], 'formatCode') || '');
  }
  const out = new Set<number>();
  const xfs = styles.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] || '';
  let index = 0;
  for (const match of xfs.matchAll(/<xf\b[^>]*\/?>/g)) {
    const id = Number(attr(match[0], 'numFmtId') || 0);
    const code = custom.get(id)?.replace(/"[^"]*"|\[[^\]]*\]/g, '') || '';
    if (DATE_FORMAT_IDS.has(id) || (/[dy]/i.test(code) && !/[#0]/.test(code))) out.add(index);
    index += 1;
  }
  return out;
}

const text = async (data: Uint8Array, entry: ZipEntry | undefined) => (entry ? new TextDecoder().decode(await zipRead(data, entry)) : '');

export async function readXlsx(data: Uint8Array): Promise<XlsxRead> {
  const entries = zipEntries(data);
  const byName = new Map(entries.map((entry) => [entry.name.replace(/^\//, ''), entry]));
  const warnings: string[] = [];
  if (!byName.has('xl/workbook.xml')) throw new Error('No es un libro de Excel (.xlsx). Los .xls antiguos no se admiten: guárdalo como .xlsx o CSV.');
  if ([...byName.keys()].some((name) => /vbaProject\.bin$/i.test(name))) warnings.push('El libro tiene macros: no se ejecutan, solo se leen los valores.');
  if ([...byName.keys()].some((name) => /^xl\/externalLinks\//i.test(name))) warnings.push('El libro tiene vínculos externos: no se abren.');
  const workbook = await text(data, byName.get('xl/workbook.xml'));
  if (/<!DOCTYPE/i.test(workbook)) throw new Error('El libro tiene una estructura no admitida.');
  const rels = await text(data, byName.get('xl/_rels/workbook.xml.rels'));
  const targets = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(match[0], 'Id');
    const target = attr(match[0], 'Target');
    if (id && target && attr(match[0], 'TargetMode') !== 'External') targets.set(id, target.replace(/^\/?(xl\/)?/, 'xl/'));
  }
  const shared: string[] = [];
  const sharedXml = await text(data, byName.get('xl/sharedStrings.xml'));
  if (/<!DOCTYPE/i.test(sharedXml)) throw new Error('El libro tiene una estructura no admitida.');
  for (const match of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    shared.push(decode([...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((part) => part[1]).join('')));
  }
  const dates = dateStyles(await text(data, byName.get('xl/styles.xml')));
  const sheets: XlsxSheet[] = [];
  let formulas = 0;
  for (const match of [...workbook.matchAll(/<sheet\b[^>]*\/?>/g)].slice(0, XLSX_LIMITS.sheets)) {
    const name = attr(match[0], 'name') || `Hoja ${sheets.length + 1}`;
    const target = targets.get(attr(match[0], 'r:id') || '');
    const entry = target ? byName.get(target) : undefined;
    if (!entry) continue;
    const xml = await text(data, entry);
    if (/<!DOCTYPE/i.test(xml)) throw new Error('El libro tiene una estructura no admitida.');
    const rows: string[][] = [];
    let truncated = false;
    for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= XLSX_LIMITS.rows) { truncated = true; break; }
      const row: string[] = [];
      for (const cell of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = `<c${cell[1]}>`;
        const index = columnIndex(attr(tag, 'r') || String.fromCharCode(65 + row.length));
        if (index >= XLSX_LIMITS.columns) continue;
        const body = cell[2] || '';
        if (/<f\b/.test(body)) formulas += 1;
        const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        const type = attr(tag, 't');
        let value = '';
        if (type === 's') value = shared[Number(raw)] ?? '';
        else if (type === 'inlineStr') value = decode([...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((part) => part[1]).join(''));
        else if (raw != null) {
          value = decode(raw);
          if ((type == null || type === 'n') && dates.has(Number(attr(tag, 's') || -1))) value = excelDate(Number(value)) || value;
        }
        while (row.length < index) row.push('');
        row[index] = value;
      }
      if (row.some((value) => value.trim() !== '')) rows.push(row);
    }
    if (truncated) warnings.push(`«${name}»: solo se leen las primeras ${XLSX_LIMITS.rows} filas.`);
    sheets.push({ name, rows, truncated });
  }
  if (formulas) warnings.push(`${formulas} celda${formulas === 1 ? '' : 's'} con fórmula: se usa el último valor guardado por Excel, sin recalcular.`);
  if (!sheets.length) throw new Error('El libro no tiene hojas legibles.');
  return { sheets, warnings };
}
