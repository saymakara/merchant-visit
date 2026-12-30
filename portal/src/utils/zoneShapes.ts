/**
 * (30 Dec 2026) The territories on the map, in map units (whole numbers). Neighbours share the same corner points, so a point that is
 * dragged moves the border of both: no gap and no overlap can appear.
 */
import { toLatLng, toUnits } from './streetMap';

export type Pt = [number, number];
export type Ring = Pt[];
export interface Area { id: string; branch_id: string; name: string; rings: Ring[] }

export const areaFromDb = (z: { id: string; branch_id: string; name: string; rings: Array<Array<[number, number]>> }): Area => ({
  id: z.id, branch_id: z.branch_id, name: z.name, rings: z.rings.map((r) => r.map(([a, b]) => { const [x, y] = toUnits(a, b); return [Math.round(x), Math.round(y)]; })) });
export const ringsToDb = (a: Area): Array<Array<[number, number]>> => a.rings.map((r) => r.map(([x, y]) => { const p = toLatLng(x, y); return [p.lat, p.lng]; }));

const same = (a: Pt, b: Pt) => a[0] === b[0] && a[1] === b[1];
const inRing = (r: Ring, x: number, y: number) => {
  let on = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
  return on;
};
export const inArea = (a: Area, x: number, y: number) => a.rings.reduce((on, r) => (inRing(r, x, y) ? !on : on), false);
export const areaAt = (list: Area[], x: number, y: number) => list.find((a) => inArea(a, x, y));
const signed = (r: Ring) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export const centre = (a: Area): Pt => {
  const r = a.rings[0], s = signed(r) * 6; let x = 0, y = 0;
  r.forEach((p, i) => { const q = r[(i + 1) % r.length], c = p[0] * q[1] - q[0] * p[1]; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; });
  return [x / s, y / s];
};
export const sizeOf = (a: Area) => a.rings.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(signed(r)), 0);
export const pathOf = (a: Area) => a.rings.map((r) => `M${r.map((p) => p.join(' ')).join('L')}Z`).join('');

/** The outside border of a group: each side that is used once in the group. */
export function outline(group: Area[]): string {
  const once = new Map<string, [Pt, Pt]>();
  group.forEach((a) => a.rings.forEach((r) => r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], k = p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]) ? `${p}|${q}` : `${q}|${p}`;
    if (once.has(k)) once.delete(k); else once.set(k, [p, q]);
  })));
  const next = new Map<string, Pt[]>(); let d = '';
  once.forEach(([p, q]) => { next.set(`${p}`, [...(next.get(`${p}`) || []), q]); next.set(`${q}`, [...(next.get(`${q}`) || []), p]); });
  const take = (a: Pt, b: Pt) => { const l = next.get(`${a}`)!, i = l.findIndex((x) => same(x, b)); l.splice(i, 1); };
  for (const [start] of once.values()) {
    let at = start, l = next.get(`${at}`)!; if (!l.length) continue;
    d += `M${at.join(' ')}`;
    while ((l = next.get(`${at}`)!).length) { const to = l[0]; take(at, to); take(to, at); d += `L${to.join(' ')}`; at = to; }
    if (same(at, start)) d += 'Z';
  }
  return d;
}

/** Moves points (all areas that use them follow). */
export function movePoints(list: Area[], from: Pt[], dx: number, dy: number): Area[] {
  const keys = new Set(from.map(String)), hit = (r: Ring) => r.some((p) => keys.has(String(p)));
  return list.map((a) => (a.rings.some(hit) ? { ...a, rings: a.rings.map((r) => (hit(r) ? r.map((p): Pt => (keys.has(String(p)) ? [p[0] + dx, p[1] + dy] : p)) : r)) } : a));
}
/** A new point on the side p–q, in every area that has this side. */
export const addPoint = (list: Area[], p: Pt, q: Pt, at: Pt): Area[] => list.map((a) => {
  let done = false;
  const rings = a.rings.map((r) => { const i = r.findIndex((x, n) => { const y = r[(n + 1) % r.length]; return (same(x, p) && same(y, q)) || (same(x, q) && same(y, p)); }); if (i < 0) return r; done = true; return [...r.slice(0, i + 1), at, ...r.slice(i + 1)]; });
  return done ? { ...a, rings } : a;
});
/** null = a border needs at least 3 points */
export function dropPoint(list: Area[], p: Pt): Area[] | null {
  let bad = false;
  const out = list.map((a) => (a.rings.some((r) => r.some((x) => same(x, p))) ? { ...a, rings: a.rings.map((r) => { const n = r.filter((x) => !same(x, p)); if (n.length < 3) bad = true; return n; }) } : a));
  return bad ? null : out;
}

const turn = (a: Pt, b: Pt, c: Pt) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const between = (a: Pt, b: Pt, c: Pt) => Math.min(a[0], b[0]) <= c[0] && c[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= c[1] && c[1] <= Math.max(a[1], b[1]);
/** Two sides cross or touch, other than at a corner both use. */
export function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const ac = same(a, c), ad = same(a, d), bc = same(b, c), bd = same(b, d);
  if ((ac && bd) || (ad && bc)) return false;                    // the same side
  if (ac || ad || bc || bd) { const o = ac || ad ? a : b, p = o === a ? b : a, q = ac || bc ? d : c; return turn(o, p, q) === 0 && (between(o, p, q) || between(o, q, p)); }
  const t1 = turn(a, b, c), t2 = turn(a, b, d), t3 = turn(c, d, a), t4 = turn(c, d, b);
  return (t1 !== t2 && t3 !== t4) || (t1 === 0 && between(a, b, c)) || (t2 === 0 && between(a, b, d)) || (t3 === 0 && between(c, d, a)) || (t4 === 0 && between(c, d, b));
}
/** Is the map still sound after a change? Checks the changed areas against every border. */
export function sound(before: Area[], after: Area[]): boolean {
  const sides = (a: Area) => a.rings.flatMap((r) => r.map((p, i): [Pt, Pt] => [p, r[(i + 1) % r.length]]));
  const uniq = new Map<string, [Pt, Pt]>(); after.forEach((a) => sides(a).forEach(([p, q]) => uniq.set([String(p), String(q)].sort().join('|'), [p, q])));
  const every = [...uniq.values()], had = new Map(before.map((a) => [a.id, a]));
  return after.every((a) => {
    const old = had.get(a.id); if (!old || old === a) return true;
    if (a.rings.some((r, i) => { const s = signed(r); return new Set(r.map(String)).size !== r.length || Math.abs(s) < 100 || (old.rings[i] && Math.sign(signed(old.rings[i])) !== Math.sign(s)); })) return false;
    const was = new Set(old.rings.flatMap((r) => r.map((p, i) => [String(p), String(r[(i + 1) % r.length])].sort().join('|'))));
    return sides(a).filter(([p, q]) => !was.has([String(p), String(q)].sort().join('|'))).every(([p, q]) => {
      const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
      return !every.some(([c, d]) => Math.max(c[0], d[0]) >= x0 && Math.min(c[0], d[0]) <= x1 && Math.max(c[1], d[1]) >= y0 && Math.min(c[1], d[1]) <= y1 && crosses(p, q, c, d));
    });
  });
}
