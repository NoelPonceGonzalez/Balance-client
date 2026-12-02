/** Archivos sintéticos para las pruebas de importación (5.E). No contienen datos reales. */
const enc = new TextEncoder();

async function deflate(data: Uint8Array, format: 'deflate' | 'deflate-raw'): Promise<Uint8Array> {
  const buffer = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer();
  return new Uint8Array(buffer);
}

/** ZIP mínimo (sin CRC, que el lector no usa) con entradas guardadas o comprimidas. */
export async function makeZip(files: { name: string; text: string; deflate?: boolean; encrypted?: boolean }[]): Promise<Uint8Array> {
  const parts: number[] = [];
  const central: number[] = [];
  const push16 = (target: number[], value: number) => target.push(value & 0xff, (value >> 8) & 0xff);
  const push32 = (target: number[], value: number) => target.push(value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >>> 24) & 0xff);
  for (const file of files) {
    const name = enc.encode(file.name);
    const plain = enc.encode(file.text);
    const body = file.deflate ? await deflate(plain, 'deflate-raw') : plain;
    const offset = parts.length;
    const flags = file.encrypted ? 1 : 0;
    const method = file.deflate ? 8 : 0;
    push32(parts, 0x04034b50); push16(parts, 20); push16(parts, flags); push16(parts, method); push32(parts, 0);
    push32(parts, 0); push32(parts, body.length); push32(parts, plain.length); push16(parts, name.length); push16(parts, 0);
    parts.push(...name, ...body);
    push32(central, 0x02014b50); push16(central, 20); push16(central, 20); push16(central, flags); push16(central, method); push32(central, 0);
    push32(central, 0); push32(central, body.length); push32(central, plain.length); push16(central, name.length);
    push16(central, 0); push16(central, 0); push16(central, 0); push16(central, 0); push32(central, 0); push32(central, offset);
    central.push(...name);
  }
  const dirOffset = parts.length;
  const end: number[] = [];
  push32(end, 0x06054b50); push16(end, 0); push16(end, 0); push16(end, files.length); push16(end, files.length);
  push32(end, central.length); push32(end, dirOffset); push16(end, 0);
  return new Uint8Array([...parts, ...central, ...end]);
}

/** Libro .xlsx sintético con una hoja (cadenas compartidas, número, fecha con estilo, fórmula) y opciones peligrosas. */
export async function makeXlsx(options: { macros?: boolean; external?: boolean; doctype?: boolean } = {}): Promise<Uint8Array> {
  const workbook = `${options.doctype ? '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>' : ''}<workbook><sheets><sheet name="Movimientos" sheetId="1" r:id="rId1"/><sheet name="Notas &amp; otros" sheetId="2" r:id="rId2"/></sheets></workbook>`;
  const rels = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId9" Target="http://evil" TargetMode="External"/></Relationships>';
  const shared = '<sst><si><t>Fecha</t></si><si><t>Concepto</t></si><si><t>Importe</t></si><si><r><t>Super</t></r><r><t xml:space="preserve"> &amp; más</t></r></si></sst>';
  const styles = '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>';
  const sheet1 = '<worksheet><sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>'
    + '<row r="2"><c r="A2" s="1"><v>46327</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>-45.2</v></c></row>'
    + '<row r="3"><c r="A3" s="1"><v>46328</v></c><c r="B3" t="inlineStr"><is><t>Nómina</t></is></c><c r="C3"><f>1000*2</f><v>2000</v></c></row>'
    + '<row r="4"><c r="AB4" t="str"><v>lejos</v></c></row>'
    + '</sheetData></worksheet>';
  const sheet2 = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>nota</t></is></c></row></sheetData></worksheet>';
  const files = [
    { name: 'xl/workbook.xml', text: workbook, deflate: true },
    { name: 'xl/_rels/workbook.xml.rels', text: rels },
    { name: 'xl/sharedStrings.xml', text: shared, deflate: true },
    { name: 'xl/styles.xml', text: styles },
    { name: 'xl/worksheets/sheet1.xml', text: sheet1, deflate: true },
    { name: 'xl/worksheets/sheet2.xml', text: sheet2 },
  ];
  if (options.macros) files.push({ name: 'xl/vbaProject.bin', text: 'Sub AutoOpen() Shell "calc" End Sub' });
  if (options.external) files.push({ name: 'xl/externalLinks/externalLink1.xml', text: '<externalLink/>' });
  return makeZip(files);
}

const latin = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);

/** PDF sintético: con texto (con o sin FlateDecode), escaneado, cifrado, con JS o con texto solo hexadecimal. */
export async function makePdf(kind: 'text' | 'flate' | 'scanned' | 'encrypted' | 'javascript' | 'hex'): Promise<Uint8Array> {
  const content = 'BT /F1 10 Tf 50 700 Td (Extracto noviembre) Tj 0 -14 Td (01/11/2026 COMPRA MERCADONA -45,20) Tj 0 -14 Td [(02/11/2026 N) 20 (\\323MINA) -300 (2.000,00)] TJ ET';
  const head = '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n';
  if (kind === 'flate') {
    const body = await deflate(latin(content), 'deflate');
    const before = latin(`${head}4 0 obj << /Length ${body.length} /Filter /FlateDecode >>\nstream\n`);
    const after = latin('\nendstream endobj\ntrailer << /Root 1 0 R >>\n%%EOF');
    return new Uint8Array([...before, ...body, ...after]);
  }
  const stream = (dict: string, data: string) => `<< /Length ${data.length} ${dict}>>\nstream\n${data}\nendstream`;
  const bodies: Record<string, string> = {
    text: `${head}4 0 obj ${stream('', content)} endobj\ntrailer << /Root 1 0 R >>\n%%EOF`,
    scanned: `${head}5 0 obj ${stream('/Type /XObject /Subtype /Image /Width 10 /Height 10 /Filter /DCTDecode ', '\xff\xd8\xff\xe0JFIF')} endobj\n4 0 obj ${stream('', 'q 600 0 0 800 0 0 cm /Im0 Do Q')} endobj\n%%EOF`,
    encrypted: `${head}trailer << /Root 1 0 R /Encrypt 9 0 R >>\n%%EOF`,
    javascript: `${head}6 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj\n4 0 obj ${stream('', content)} endobj\n%%EOF`,
    hex: `${head}4 0 obj ${stream('', 'BT /F1 10 Tf <0012003400560078> Tj ET')} endobj\n%%EOF`,
  };
  return latin(bodies[kind]);
}
