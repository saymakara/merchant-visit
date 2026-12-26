/** (27 Dec 2026) Reads the first sheet of an .xlsx file as rows of text (blank rows left out). No library: the file is a zip of XML parts. */
const MAX_PART = 20_000_000;   // one unpacked part; a task list is far smaller

async function unzip(bytes: Uint8Array): Promise<(name: string) => Promise<string>> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not an Excel file');
  const parts = new Map<string, { method: number; size: number; at: number }>();
  for (let i = 0, p = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const n = v.getUint16(p + 28, true);
    parts.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + n)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const e = parts.get(name);
    if (!e) return '';
    const from = e.at + 30 + v.getUint16(e.at + 26, true) + v.getUint16(e.at + 28, true);
    const data = bytes.slice(from, from + e.size);
    if (e.method === 0) return new TextDecoder().decode(data);
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const dec = new TextDecoder();
    let text = '', total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + dec.decode();
      total += value.length;
      if (total > MAX_PART) { void reader.cancel(); throw new Error('the file is too large'); }
      text += dec.decode(value, { stream: true });
    }
  };
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const tags = (n: Document | Element, name: string) => [...n.getElementsByTagNameNS('*', name)];
/** The text of a cell or shared string; the reading aids Excel keeps beside Asian text (rPh) are left out. */
const textOf = (n: Element) => tags(n, 't').filter((t) => (t.parentNode as Element | null)?.localName !== 'rPh').map((t) => t.textContent || '').join('');
const colOf = (ref: string) => [...ref.replace(/[^A-Z]/g, '')].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;

export async function readXlsxRows(file: Blob): Promise<string[][]> {
  const part = await unzip(new Uint8Array(await file.arrayBuffer()));
  const sheet = tags(xml(await part('xl/workbook.xml')), 'sheet')[0];
  const id = sheet && [...sheet.attributes].find((a) => a.localName === 'id' && a.name !== 'sheetId')?.value;
  const target = tags(xml(await part('xl/_rels/workbook.xml.rels')), 'Relationship').find((r) => r.getAttribute('Id') === id)?.getAttribute('Target');
  if (!target) throw new Error('no sheet found');
  const shared = tags(xml((await part('xl/sharedStrings.xml')) || '<sst/>'), 'si').map(textOf);
  return tags(xml(await part(target.startsWith('/') ? target.slice(1) : `xl/${target}`)), 'row').map((r) => {
    const out: string[] = [];
    tags(r, 'c').forEach((c, i) => {
      const t = c.getAttribute('t'), raw = tags(c, 'v')[0]?.textContent || '';
      const at = c.getAttribute('r') ? colOf(c.getAttribute('r')!) : i;
      if (at < 0 || at > 200) return;
      out[at] = (t === 's' ? shared[Number(raw)] || '' : t === 'inlineStr' ? textOf(c) : t === 'e' ? '' : raw).replace(/\s+/g, ' ').trim();
    });
    return Array.from(out, (x) => x || '');
  }).filter((r) => r.some(Boolean));
}
