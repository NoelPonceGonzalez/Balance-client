/**
 * 5.E (B.6) — Lector ZIP mínimo para .xlsx, en el dispositivo y sin dependencias. Solo «store» y «deflate»;
 * rechaza cifrado, ZIP64 y archivos que se inflan por encima del límite (bombas ZIP). No escribe nada en disco.
 */
export const ZIP_LIMITS = { bytes: 10 * 1024 * 1024, entries: 2000, inflated: 40 * 1024 * 1024, entry: 25 * 1024 * 1024 };

export interface ZipEntry { name: string; method: number; compressed: number; size: number; offset: number; encrypted: boolean }

const u16 = (data: Uint8Array, at: number) => data[at] | (data[at + 1] << 8);
const u32 = (data: Uint8Array, at: number) => (data[at] | (data[at + 1] << 8) | (data[at + 2] << 16) | (data[at + 3] << 24)) >>> 0;

export function zipEntries(data: Uint8Array): ZipEntry[] {
  if (data.length > ZIP_LIMITS.bytes) throw new Error('El archivo es demasiado grande (máximo 10 MB).');
  let end = -1;
  for (let at = data.length - 22; at >= Math.max(0, data.length - 22 - 65535); at -= 1) {
    if (u32(data, at) === 0x06054b50) { end = at; break; }
  }
  if (end < 0) throw new Error('No es un archivo Excel (.xlsx) válido.');
  const count = u16(data, end + 10);
  const dirOffset = u32(data, end + 16);
  if (count === 0xffff || dirOffset === 0xffffffff) throw new Error('Formato ZIP64 no admitido.');
  if (count > ZIP_LIMITS.entries) throw new Error('El archivo tiene demasiadas partes.');
  const entries: ZipEntry[] = [];
  let at = dirOffset;
  const decoder = new TextDecoder();
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > data.length || u32(data, at) !== 0x02014b50) throw new Error('El archivo está dañado.');
    const flags = u16(data, at + 8);
    const nameLength = u16(data, at + 28);
    const extra = u16(data, at + 30);
    const comment = u16(data, at + 32);
    entries.push({
      name: decoder.decode(data.subarray(at + 46, at + 46 + nameLength)),
      method: u16(data, at + 10),
      compressed: u32(data, at + 20),
      size: u32(data, at + 24),
      offset: u32(data, at + 42),
      encrypted: (flags & 1) === 1,
    });
    at += 46 + nameLength + extra + comment;
  }
  const declared = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (declared > ZIP_LIMITS.inflated) throw new Error('El contenido descomprimido supera el límite.');
  return entries;
}

async function inflate(raw: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { await reader.cancel(); throw new Error('El contenido descomprimido supera el límite.'); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}

export async function zipRead(data: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.encrypted) throw new Error('El archivo está protegido con contraseña.');
  if (entry.size > ZIP_LIMITS.entry) throw new Error('Una hoja es demasiado grande.');
  const at = entry.offset;
  if (u32(data, at) !== 0x04034b50) throw new Error('El archivo está dañado.');
  const start = at + 30 + u16(data, at + 26) + u16(data, at + 28);
  const raw = data.subarray(start, start + entry.compressed);
  if (entry.method === 0) return raw;
  if (entry.method === 8) return inflate(raw, Math.min(ZIP_LIMITS.entry, entry.size + 1024));
  throw new Error('Compresión no admitida.');
}
