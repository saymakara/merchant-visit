/** (25 Dec 2026) Market area coordinates: reading pasted corners and Google My Maps KML files, and simple checks on a shape. */
export type LatLng = [number, number];

const round = (n: number) => Math.round(n * 1e6) / 1e6;
/** Six decimals, a number beyond 90 is the longitude, repeated corners (also the closing one) left out. */
function clean(pts: LatLng[]): LatLng[] {
  const out: LatLng[] = [];
  pts.forEach(([a, b]) => {
    const p: LatLng = Math.abs(a) > 90 ? [round(b), round(a)] : [round(a), round(b)], l = out[out.length - 1];
    if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p);
  });
  const f = out[0], l = out[out.length - 1];
  if (out.length > 1 && f[0] === l[0] && f[1] === l[1]) out.pop();
  return out;
}

/** One corner per line ("11.5694, 104.9211"), or the coordinates of a KML shape. A line that cannot be read is an error, never skipped. */
export function parseCorners(text: string): { ring: LatLng[]; error: string } {
  const pts: LatLng[] = [];
  const lines = String(text || '').split(/[\n;]+/).map((l) => l.trim()).filter(Boolean)
    .flatMap((l) => (/^\S+,\S+(\s+\S+,\S+)+$/.test(l) ? l.split(/\s+/) : [l]));
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^[[(]?\s*(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*(?:,\s*-?\d+(?:\.\d+)?)?\s*[\])]?,?$/);
    if (!m) return { ring: [], error: `Line ${i + 1} is not a coordinate: "${lines[i].slice(0, 40)}". Write latitude, longitude.` };
    pts.push([Number(m[1]), Number(m[2])]);
  }
  const ring = clean(pts);
  return { ring, error: lines.length && ring.length < 3 ? 'Add at least 3 corners.' : '' };
}
export const cornersText = (ring?: LatLng[] | null) => (ring || []).map(([a, b]) => `${a.toFixed(6)}, ${b.toFixed(6)}`).join('\n');

export interface KmlShape { name: string; ring: LatLng[] }
/** The shapes (polygons) of a KML file with their names. Points and lines are counted, not used. */
export function parseKml(xml: string): { shapes: KmlShape[]; skipped: number; error: string } {
  const bad = (error: string) => ({ shapes: [], skipped: 0, error });
  if (xml.startsWith('PK')) return bad('This is a KMZ file. In Google My Maps choose Export to KML/KMZ and tick "Export as KML instead of KMZ".');
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.getElementsByTagNameNS('*', 'kml').length) return bad('This file is not a KML file.');
  const kids = (el: Element, tag: string) => [...el.getElementsByTagNameNS('*', tag)];
  const shapes: KmlShape[] = [];
  let skipped = 0;
  kids(doc.documentElement, 'Placemark').forEach((p) => {
    const name = [...p.children].find((c) => c.localName === 'name')?.textContent?.trim() || 'No name';
    const polys = kids(p, 'Polygon');
    if (!polys.length) skipped++;
    polys.forEach((g, i) => {
      const at = kids(g, 'outerBoundaryIs')[0]?.getElementsByTagNameNS('*', 'coordinates')[0]?.textContent || '';
      const pts = at.trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((t) => t.length >= 2 && t.slice(0, 2).every(Number.isFinite));
      shapes.push({ name: polys.length > 1 ? `${name} (${i + 1})` : name, ring: clean(pts.map((t): LatLng => [t[1], t[0]])) });   // KML writes longitude first
    });
  });
  if (!shapes.length) return bad('No market shape was found in this file. Draw each market as a closed shape, not as a point or a line.');
  return shapes.length > 300 ? bad('This file has more than 300 shapes.') : { shapes, skipped, error: '' };
}

const key = (s?: string | null) => String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
/** The one market whose name, Khmer name or Tag is the shape's name (capitals, spaces, signs and the word "Market" do not matter). */
export function matchMarket<T extends { name: string; name_kh: string | null; tag: string }>(name: string, markets: T[]): T | null {
  const short = (s?: string | null) => key(s).replace(/market$/, ''), only = (l: T[]) => (l.length === 1 ? l[0] : null), k = key(name);
  if (!k) return null;
  return only(markets.filter((m) => [m.name, m.name_kh, m.tag].some((x) => key(x) === k))) || (short(name) ? only(markets.filter((m) => short(m.name) === short(name))) : null);
}

const metres = (p: LatLng): [number, number] => [p[1] * 109070, p[0] * 110600];
/** Middle of the shape's frame */
export function middle(ring: LatLng[]): LatLng {
  const a = ring.map((p) => p[0]), b = ring.map((p) => p[1]);
  return [(Math.min(...a) + Math.max(...a)) / 2, (Math.min(...b) + Math.max(...b)) / 2];
}
export function distanceKm(a: LatLng, b: LatLng): number {
  const [x, y] = metres(a), [u, v] = metres(b);
  return Math.hypot(x - u, y - v) / 1000;
}
function inside(p: LatLng, ring: LatLng[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [d, e] = ring[j];
    if ((a > p[0]) !== (d > p[0]) && p[1] < ((e - b) * (p[0] - a)) / (d - a) + b) c = !c;
  }
  return c;
}
/** Do two shapes share ground? (a side crosses, or one lies in the other) */
export function overlaps(a: LatLng[], b: LatLng[]): boolean {
  const side = (p: LatLng, q: LatLng, r: LatLng) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    const p = a[i], q = a[(i + 1) % a.length], r = b[j], s = b[(j + 1) % b.length];
    if (side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0) return true;
  }
  return inside(a[0], b) || inside(b[0], a) || inside(middle(a), b) && inside(middle(a), a);
}
