/**
 * 5.E (B.7) — Lectura de extractos en PDF en el dispositivo. Clasifica antes de leer:
 *  - text: hay texto extraíble (operadores Tj/TJ en flujos sin filtro o FlateDecode).
 *  - scanned: solo imágenes; necesita OCR (se avisa, no se inventa).
 *  - protected: cifrado; no se intenta abrir.
 *  - incompatible: no es PDF, o su texto no se puede decodificar (fuentes con codificación propia).
 * No ejecuta nada: JavaScript, acciones y adjuntos del PDF se ignoran (y se avisa).
 */
export const PDF_LIMITS = { bytes: 10 * 1024 * 1024, streams: 400, inflated: 30 * 1024 * 1024 };

export type PdfKind = 'text' | 'scanned' | 'protected' | 'incompatible';
export interface PdfRead { kind: PdfKind; lines: string[]; warnings: string[] }

const latin1 = (data: Uint8Array) => {
  let out = '';
  for (let at = 0; at < data.length; at += 8192) out += String.fromCharCode(...data.subarray(at, at + 8192));
  return out;
};

async function inflate(raw: Uint8Array, limit: number): Promise<Uint8Array | null> {
  try {
    const reader = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
    return out;
  } catch {
    return null;
  }
}

function unescape(literal: string): string {
  return literal.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_, code: string) => {
    if (/^[0-7]/.test(code)) return String.fromCharCode(Number.parseInt(code, 8));
    if (code === 'n') return '\n';
    if (code === 'r' || code === 't' || code === 'b' || code === 'f') return ' ';
    if (/^\r?\n$/.test(code)) return '';
    return code;
  });
}

/** Texto de un flujo de contenido: cadenas de Tj/TJ/'/" y saltos en Td, TD, T*, Tm y ET. */
export function contentText(content: string): { lines: string[]; hexOnly: boolean } {
  const lines: string[] = [];
  let current = '';
  let literals = 0;
  let hex = 0;
  const token = /\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>|\[|\]|-?\d*\.?\d+|\/[^\s/[\]()<>]+|[A-Za-z'"*]+/g;
  for (const match of content.matchAll(token)) {
    const part = match[0];
    if (part.startsWith('(')) { current += unescape(part.slice(1, -1)); literals += 1; continue; }
    if (part.startsWith('<') && part.length > 2) { hex += 1; continue; }
    if (/^-\d{3,}/.test(part)) { current += ' '; continue; }
    if (part === 'Td' || part === 'TD' || part === 'T*' || part === 'Tm' || part === 'ET' || part === "'" || part === '"') {
      if (current.trim()) lines.push(current.replace(/\s+/g, ' ').trim());
      current = '';
    }
  }
  if (current.trim()) lines.push(current.replace(/\s+/g, ' ').trim());
  return { lines, hexOnly: literals === 0 && hex > 0 };
}

export async function readPdf(data: Uint8Array): Promise<PdfRead> {
  const warnings: string[] = [];
  if (data.length > PDF_LIMITS.bytes) throw new Error('El PDF es demasiado grande (máximo 10 MB).');
  const raw = latin1(data);
  if (!raw.slice(0, 1024).includes('%PDF-')) return { kind: 'incompatible', lines: [], warnings: ['No es un PDF.'] };
  if (/\/Encrypt\s/.test(raw)) return { kind: 'protected', lines: [], warnings: ['El PDF está protegido: quita la protección o exporta el extracto en CSV.'] };
  if (/\/(JavaScript|JS|Launch|EmbeddedFile)\b/.test(raw)) warnings.push('El PDF trae contenido activo o adjuntos: se ignoran.');
  const lines: string[] = [];
  let images = 0;
  let undecodable = 0;
  let streams = 0;
  let inflated = 0;
  const pattern = /<<((?:(?!>>\s*stream)[\s\S]){0,2000})>>\s*stream\r?\n/g;
  for (let match = pattern.exec(raw); match; match = pattern.exec(raw)) {
    streams += 1;
    if (streams > PDF_LIMITS.streams) { warnings.push('El PDF tiene demasiadas partes: se lee solo el principio.'); break; }
    const dict = match[1];
    const start = match.index + match[0].length;
    const length = Number(dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1]);
    const end = Number.isFinite(length) && length > 0 ? start + length : raw.indexOf('endstream', start);
    if (end < start) continue;
    pattern.lastIndex = end;
    if (/\/Subtype\s*\/Image/.test(dict)) { images += 1; continue; }
    if (/\/Type\s*\/(XRef|ObjStm|Metadata)|\/Subtype\s*\/(Type1C|CIDFontType0C|OpenType|XML)|\/Length1|\/Length2/.test(dict)) continue;
    let bytes: Uint8Array | null = data.subarray(start, end);
    const filter = dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1] || '';
    if (/FlateDecode/.test(filter) && !/DCTDecode|JPXDecode|CCITT|JBIG2|LZW|ASCII/.test(filter.replace(/FlateDecode/, ''))) {
      bytes = await inflate(bytes, PDF_LIMITS.inflated - inflated);
      if (!bytes) continue;
      inflated += bytes.length;
    } else if (filter) continue;
    const content = latin1(bytes);
    if (!/\b(BT|Tj|TJ)\b/.test(content)) continue;
    const read = contentText(content);
    if (read.hexOnly) undecodable += 1;
    lines.push(...read.lines);
  }
  const readable = lines.filter((line) => /[A-Za-zÁÉÍÓÚáéíóúñÑ0-9]/.test(line));
  if (readable.length) return { kind: 'text', lines: readable, warnings };
  if (undecodable) return { kind: 'incompatible', lines: [], warnings: [...warnings, 'El texto del PDF usa una codificación que no se puede leer aquí: exporta el extracto en CSV o Excel.'] };
  if (images) return { kind: 'scanned', lines: [], warnings: [...warnings, 'Es un PDF escaneado (solo imagen): haz una foto del documento o exporta el extracto en CSV.'] };
  return { kind: 'incompatible', lines: [], warnings: [...warnings, 'No se ha encontrado texto en el PDF.'] };
}
