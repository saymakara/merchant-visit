/**
 * (30 Dec 2026) The street map of Phnom Penh: our own copy of OpenStreetMap, kept in public/map. No outside map service is asked.
 * Files: gzip; pp-names (box, names, places), pp-main (water, parks, main roads), pp-small (small streets, read only when zoomed in).
 * One feature: kind (1 byte), name, number of points, then the points as differences (varint).
 * Map units: 0.00001 degree from the south-west corner; x to the east, y to the north.
 */
export interface MapView { /** map units in the middle */ x: number; y: number; /** pixels for one unit of x */ k: number }
export interface Feature { kind: number; name: string; pts: Int32Array; x0: number; y0: number; x1: number; y1: number; len: number }
export interface StreetData { main: Feature[]; small: Feature[]; places: Array<[number, string, number, number]> }

export const ORIGIN = { lng: 104.695, lat: 11.405, w: 36000, h: 33500 };
/** One unit of y is longer than one unit of x at this latitude. */
export const YK = 1.0137;
const UNIT_M = 1.0905;                                            // metres in one unit of x
export const toUnits = (lat: number, lng: number): [number, number] => [(lng - ORIGIN.lng) * 1e5, (lat - ORIGIN.lat) * 1e5];
export const toLatLng = (x: number, y: number): { lat: number; lng: number } => ({ lat: Math.round(y + ORIGIN.lat * 1e5) / 1e5, lng: Math.round(x + ORIGIN.lng * 1e5) / 1e5 });
export const metersPerPixel = (k: number) => UNIT_M / k;

const V = '?v=1';
async function read(file: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}map/${file}${V}`);
  if (!r.ok) throw new Error('The street map could not be read.');
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export function decode(b: Uint8Array, names: string[]): Feature[] {
  const out: Feature[] = [];
  let i = 0;
  const num = () => { let v = 0, m = 1, c: number; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  while (i < b.length) {
    const kind = b[i++], name = names[num()] || '', n = num(), pts = new Int32Array(n * 2);
    let x = 0, y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, len = 0;
    for (let j = 0; j < n; j++) {
      const dx = num(), dy = num();
      x += dx; y += dy; if (j) len += Math.hypot(dx, dy);
      pts[j * 2] = x; pts[j * 2 + 1] = y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    out.push({ kind, name, pts, x0, y0, x1, y1, len });
  }
  return out;
}

let names: Promise<{ names: string[]; places: StreetData['places'] }> | null = null, main: Promise<StreetData> | null = null, small: Promise<Feature[]> | null = null;
const readNames = () => (names ||= read('pp-names.bin').then((b) => JSON.parse(new TextDecoder().decode(b))));
export const loadStreets = (): Promise<StreetData> => (main ||= Promise.all([readNames(), read('pp-main.bin')])
  .then(([n, b]) => ({ main: decode(b, n.names), small: [], places: n.places })).catch((e) => { main = null; names = null; throw e; }));
export const loadSmallStreets = (): Promise<Feature[]> => (small ||= Promise.all([readNames(), read('pp-small.bin')]).then(([n, b]) => decode(b, n.names)).catch((e) => { small = null; throw e; }));

/** Real width in metres, smallest width in pixels, shown from this many pixels a metre, colours. Kind = road class of the files. */
const ROAD: Record<number, { m: number; min: number; from: number; fill: string; edge: string; label: number }> = {
  0: { m: 24, min: 2.6, from: 0, fill: '#f6cf97', edge: '#dfb071', label: 0.075 }, 1: { m: 20, min: 2.2, from: 0, fill: '#f9dfa9', edge: '#e2c07f', label: 0.09 },
  2: { m: 16, min: 1.6, from: 0, fill: '#fcedc4', edge: '#dfcf9c', label: 0.11 }, 3: { m: 11, min: 1, from: 0.03, fill: '#ffffff', edge: '#d6d3ca', label: 0.16 },
  4: { m: 7, min: 0.7, from: 0.065, fill: '#ffffff', edge: '#dcd9d0', label: 0.32 }, 5: { m: 4.5, min: 0.6, from: 0.2, fill: '#ffffff', edge: '#e2dfd7', label: 0.7 }, 6: { m: 2, min: 0.6, from: 0.45, fill: '#e6dcc9', edge: '', label: 9 },
};
export const SMALL_FROM = 0.055;
const LAND = '#f3f1ea', WATER = '#c4deeb', PARK = '#d8e9cd', PUBLIC = '#ece4d6';
const FONT = '"Plus Jakarta Sans", Battambang, system-ui, sans-serif';
type Box = [number, number, number, number];

/** Draws the map on the canvas (sizes in CSS pixels). `soft` = a little paler, under the zone colours. */
export function drawStreets(c: CanvasRenderingContext2D, w: number, h: number, v: MapView, data: StreetData, districts = true): void {
  const { k } = v, ky = k * YK, s = 1 / metersPerPixel(k);        // s: pixels a metre
  const X = (x: number) => (x - v.x) * k + w / 2, Y = (y: number) => h / 2 - (y - v.y) * ky;
  const pad = 20 / k, vx0 = v.x - w / 2 / k - pad, vx1 = v.x + w / 2 / k + pad, vy0 = v.y - h / 2 / ky - pad, vy1 = v.y + h / 2 / ky + pad;
  const seen = (f: Feature) => f.x1 >= vx0 && f.x0 <= vx1 && f.y1 >= vy0 && f.y0 <= vy1;
  c.fillStyle = LAND; c.fillRect(0, 0, w, h);
  const line = (f: Feature) => { const p = f.pts; c.moveTo(X(p[0]), Y(p[1])); for (let i = 2; i < p.length; i += 2) c.lineTo(X(p[i]), Y(p[i + 1])); };
  const roads: Record<number, Feature[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [], 8: [] }, areas: Record<number, Feature[]> = { 20: [], 22: [], 24: [] };
  const sort = (list: Feature[]) => { for (const f of list) { if (!seen(f)) continue; if (f.kind < 9) roads[f.kind].push(f); else areas[f.kind & ~1].push(f); } };
  sort(data.main); if (s >= SMALL_FROM) sort(data.small);
  // an area and its holes follow each other in the files: filled together with the even-odd rule
  const fill = (list: Feature[], color: string) => { c.beginPath(); for (const f of list) if ((f.x1 - f.x0) * k > 2) { line(f); c.closePath(); } c.fillStyle = color; c.fill('evenodd'); };
  if (s > 0.08) fill(areas[24], PUBLIC);
  fill(areas[22], PARK); fill(areas[20], WATER);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const stroke = (list: Feature[], width: number, color: string) => { if (!list.length) return; c.beginPath(); list.forEach(line); c.lineWidth = width; c.strokeStyle = color; c.stroke(); };
  stroke(roads[8], Math.max(0.8, 6 * s), WATER);
  const on = [6, 5, 4, 3, 2, 1, 0].filter((n) => s >= ROAD[n].from), wide = (n: number) => Math.max(ROAD[n].min, ROAD[n].m * s);
  for (const n of on) if (ROAD[n].edge && wide(n) > 1.4) stroke(roads[n], wide(n) + Math.min(2, 0.6 + wide(n) * 0.12), ROAD[n].edge); else if (ROAD[n].edge) stroke(roads[n], wide(n), ROAD[n].edge);
  for (const n of on) if (wide(n) > 1.4) stroke(roads[n], wide(n), ROAD[n].fill); else if (!ROAD[n].edge) { c.setLineDash([3, 3]); stroke(roads[n], 1, '#cdbf9f'); c.setLineDash([]); }
  if (roads[7].length) { stroke(roads[7], Math.max(1.2, 3 * s), '#b9b6ae'); }
  const boxes: Box[] = [], free = (b: Box) => !boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  const text = (t: string, color: string, halo: string) => { c.lineWidth = 3; c.strokeStyle = halo; c.strokeText(t, 0, 0); c.fillStyle = color; c.fillText(t, 0, 0); };
  const flat = (t: string, x: number, y: number, size: number, weight: number, color: string, halo = 'rgba(255,255,255,.85)') => {
    c.font = `${weight} ${size}px ${FONT}`;
    const tw = c.measureText(t).width / 2 + 4, b: Box = [x - tw, y - size * 0.7, x + tw, y + size * 0.7];
    if (x < -tw || x > w + tw || y < 0 || y > h || !free(b)) return;
    boxes.push(b); c.save(); c.translate(x, y); text(t, color, halo); c.restore();
  };
  // under the zones the city view shows the zone names instead of the districts
  if (districts || s > 0.14) for (const [rank, t, x, y] of data.places) {
    const from = [0, 0.012, 0.03, 0.07, 0.11, 0.2][rank], to = [0.05, 0.3, 0.6, 2, 2, 2][rank];
    if (s >= from && s <= to) flat(t, X(x), Y(y), [16, 12.5, 12, 11.5, 11, 11][rank], rank < 2 ? 600 : 500, rank < 2 ? '#5b6675' : '#7b8592');
  }
  const once = new Map<string, Array<[number, number]>>();
  const far = (t: string, x: number, y: number, d: number) => { const had = once.get(t) || []; if (had.some((p) => Math.hypot(p[0] - x, p[1] - y) < d)) return false; had.push([x, y]); once.set(t, had); return true; };
  for (const [kind, color] of [[20, '#5f8ba3'], [22, '#5f8a56'], [24, '#8d7b5c']] as Array<[number, string]>) for (const f of areas[kind]) {
    if (!f.name || (f.kind & 1)) continue;
    // the part that is on the screen: a river is named where it is seen
    const cx = X((Math.max(f.x0, vx0) + Math.min(f.x1, vx1)) / 2), cy = Y((Math.max(f.y0, vy0) + Math.min(f.y1, vy1)) / 2), size = Math.min((f.x1 - f.x0) * k, (f.y1 - f.y0) * ky);
    if (size < (kind === 20 ? 46 : 60)) continue;
    if (kind === 20 && size > 90) { const p = insideOf(f, vx0, vy0, vx1, vy1); if (p && far(f.name, X(p[0]), Y(p[1]), 500)) flat(f.name, X(p[0]), Y(p[1]), 12, 500, color, 'rgba(196,222,235,.9)'); continue; }
    if (far(f.name, cx, cy, 200)) flat(f.name, cx, cy, 10.5, 500, color);
  }
  for (const n of [0, 1, 2, 3, 4, 5]) {
    if (s < ROAD[n].label) continue;
    c.font = `500 ${n < 3 ? 11 : 10.5}px ${FONT}`;
    for (const f of roads[n]) {
      if (!f.name || f.len * k < 60) continue;
      const tw = c.measureText(f.name).width, at = straightPart(f, tw / k, vx0, vy0, vx1, vy1);
      if (!at) continue;
      const x = X(at[0]), y = Y(at[1]); let a = -Math.atan2(at[3] * YK, at[2]);
      if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
      const ex = Math.abs(Math.cos(a)) * tw / 2 + 6, ey = Math.abs(Math.sin(a)) * tw / 2 + 6, b: Box = [x - ex, y - ey, x + ex, y + ey];
      if (x < 0 || x > w || y < 0 || y > h || !free(b) || !far(f.name, x, y, 260)) continue;
      boxes.push(b); c.save(); c.translate(x, y); c.rotate(a); text(f.name, '#5e6470', 'rgba(255,255,255,.9)'); c.restore();
    }
  }
}

/** The middle of the longest nearly straight part on the screen, long enough for the name: [x, y, dx, dy]. */
function straightPart(f: Feature, need: number, x0: number, y0: number, x1: number, y1: number): [number, number, number, number] | null {
  const p = f.pts; let best: [number, number, number, number] | null = null, most = need * 1.05, i = 0;
  while (i < p.length - 2) {
    const a0 = Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]); let j = i + 2;
    while (j < p.length - 2) { let d = Math.abs(Math.atan2(p[j + 3] - p[j + 1], p[j + 2] - p[j]) - a0); if (d > Math.PI) d = 2 * Math.PI - d; if (d > 0.22) break; j += 2; }
    const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], len = Math.hypot(dx, dy);
    if (len > most) {
      // cut to the screen in small steps, then take the middle
      let lo = 2, hi = -1; for (let n = 0; n <= 20; n++) { const x = p[i] + (dx * n) / 20, y = p[i + 1] + (dy * n) / 20; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { lo = Math.min(lo, n / 20); hi = n / 20; } }
      if ((hi - lo) * len > need) { const t = (lo + hi) / 2; best = [p[i] + dx * t, p[i + 1] + dy * t, dx, dy]; most = len; }
    }
    i = j;
  }
  return best;
}

/** A point inside a large water area that is on the screen (the widest place on a few cross lines). */
function insideOf(f: Feature, x0: number, y0: number, x1: number, y1: number): [number, number] | null {
  let best: [number, number] | null = null, wide = 0; const p = f.pts, n = p.length;
  for (let r = 1; r < 8; r++) {
    const y = y0 + ((y1 - y0) * r) / 8, xs: number[] = [];
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y)) xs.push(p[i] + ((y - p[i + 1]) / (p[j + 1] - p[i + 1])) * (p[j] - p[i]));
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.max(xs[i], x0), b = Math.min(xs[i + 1], x1); if (b - a > wide) { wide = b - a; best = [(a + b) / 2, y]; } }
  }
  return best;
}
