/** (30 Dec 2026) The Map tab: zones, branches, markets and booths on a real street map, who goes where on a day, and (Admin) the borders. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeft, ChevronLeft, ChevronRight, ExternalLink, MapPinPlus, Spline, Undo2, X } from 'lucide-react';
import { fetchRmMap, findSpots, saveZones, undoZones, type RmMapBooth, type RmMapData, type RmMapMarket, type RmMove, type RmStaff } from '../../services/resourceService';
import { branchCode, branchLabel, branchShort, dutyOf, leaveLabel, restDay, type Roster } from '../../utils/resourcePlan';
import { dayLong, rangeLong } from '../../utils/reportPeriods';
import { toUnits } from '../../utils/streetMap';
import { addPoint, areaAt, areaFromDb, centre, dropPoint, inArea, movePoints, outline, pathOf, ringsToDb, sizeOf, sound, type Area, type Pt } from '../../utils/zoneShapes';
import { addDaysYmd } from '../../utils/time';
import { BusyLabel, btnLight, btnPrimary } from '../MaterialsUi';
import { MapCanvas, type MapDraw, type MapHandle } from './MapCanvas';
import { MoveForm, PlacePanel, type MoveDraft, type PlaceDraft, type PlaceKind } from './MapForms';
import { Empty, Seg, card, muted } from './rmUi';

type Layer = 'zones' | 'branches' | 'markets' | 'booths' | 'moves';
const C = { branch: '#23618b', low: '#d1912b', rest: '#8b9aab', market: '#1f9a7c', booth: '#c98a1b', move: '#2f7fb5' } as const;
const LAYERS: Array<{ id: Layer; label: string }> = [{ id: 'zones', label: 'Zones' }, { id: 'branches', label: 'Branches' }, { id: 'markets', label: 'Markets' }, { id: 'booths', label: 'Booths' }, { id: 'moves', label: 'Staff movement' }];
const FILL = ['#6f9fd8', '#e0a070', '#6fbf9a', '#9d8fd6', '#d9bd55', '#5fb7c4', '#d98aa0', '#a9bf5f', '#8c9fb5'], LINE = ['#3f6fa8', '#a8683a', '#3a8a66', '#6b5cab', '#97801f', '#2c8593', '#a5556e', '#71882d', '#5a6d84'];
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const monday = (d: string) => addDaysYmd(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
const gmap = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;

let keptData: RmMapData | null = null, keptLayers: Record<Layer, boolean> = { zones: true, branches: true, markets: true, booths: true, moves: true }, keptStyle: 'streets' | 'plain' = 'streets';

type Trip = { s: RmStaff; from: string; kind: 'booth' | 'market' | 'help'; to: string; name: string; hours: string; move?: RmMove };
/** Who is away from their own branch on this day, and where. */
function tripsOf(roster: Roster, day: string): Trip[] {
  const out: Trip[] = [];
  roster.page.staff.forEach((s) => {
    if (!s.branch_id || roster.awayOf(s.id, day)?.part === 'FULL') return;
    const l = roster.shiftOf(s.id, day), m = roster.moveOf(s.id, day);
    if (l && (l.kind === 'booth' || l.kind === 'market')) out.push({ s, from: roster.branchOn(s, day), kind: l.kind, to: `${l.kind}|${l.id || l.name}`, name: l.name, hours: l.hours });
    if (m) out.push({ s, from: s.branch_id, kind: 'help', to: m.to_branch, name: roster.branchById.get(m.to_branch)?.name || m.to_branch, hours: '', move: m });
  });
  return out;
}
type Pick = { kind: 'branch' | 'market' | 'booth'; id: string };

export const MapViewTab: React.FC<{ roster: Roster; day: string; setDay: (d: string) => void; again: number; onSaved: (text: string) => void; triggerToast?: (m: string) => void }> = ({ roster, day, setDay, again, onSaved, triggerToast }) => {
  const { page } = roster, rest = restDay(day);
  const [data, setDataRaw] = useState<RmMapData | null>(keptData), [state, setState] = useState<'wait' | 'ok' | 'none' | 'error'>(keptData ? 'ok' : 'wait'), [error, setError] = useState('');
  const setData = (d: RmMapData) => { keptData = d; setDataRaw(d); };
  const load = useCallback(async () => {
    try { const d = await fetchRmMap(); if (!d) { setState('none'); return; } setData(d); setState('ok'); return d; }
    catch (e: any) { setError(String(e?.message || e)); setState((s) => (s === 'ok' ? s : 'error')); }
  }, []);
  useEffect(() => {
    let on = true;
    void load().then(async (d) => {                               // new Google short links are read once, a few at a time
      if (!d?.can_edit || !d.to_find) return;
      let any = 0; for (let n = 0; n < 8 && on; n++) { const r = await findSpots().catch(() => null); if (!r) break; any += r.found; if (!r.left) break; }
      if (on && any) void load();
    });
    return () => { on = false; };
  }, [load, again]);

  const [layers, setLayersRaw] = useState(keptLayers), [style, setStyleRaw] = useState(keptStyle);
  const setLayers = (l: typeof layers) => { keptLayers = l; setLayersRaw(l); }, setStyle = (s: typeof style) => { keptStyle = s; setStyleRaw(s); };
  const [pick, setPick] = useState<Pick | null>(null), [move, setMove] = useState<MoveDraft | null>(null), [place, setPlace] = useState<PlaceDraft | null>(null), [placeKind, setPlaceKind] = useState<PlaceKind>('market'), [missing, setMissing] = useState(false);
  const map = useRef<MapHandle>(null), svg = useRef<SVGSVGElement>(null);

  // zones: the saved borders, or the ones being edited
  const saved = useMemo(() => (data?.zones || []).map(areaFromDb), [data]);
  const [edit, setEdit] = useState<{ areas: Area[]; past: Area[][]; sel: string | null; pt: Pt | null; note: string } | null>(null), [busy, setBusy] = useState(false);
  const areas = edit?.areas || saved;
  const leads = useMemo(() => page.zone_leads || [], [page.zone_leads]);
  const leadOf = useMemo(() => { const m = new Map<string, number>(); leads.forEach((z, i) => z.branch_ids.forEach((b) => m.set(b, i))); return m; }, [leads]);
  const zones = useMemo(() => {
    const by = new Map<number, Area[]>(); areas.forEach((a) => { const i = leadOf.get(a.branch_id) ?? -1; by.set(i, [...(by.get(i) || []), a]); });
    return [...by].map(([i, list]) => {
      const total = list.reduce((n, a) => n + sizeOf(a), 0), c = list.reduce((p, a) => { const q = centre(a), n = sizeOf(a) / total; return [p[0] + q[0] * n, p[1] + q[1] * n] as Pt; }, [0, 0] as Pt);
      const big = [...list].sort((a, b) => sizeOf(b) - sizeOf(a))[0];
      return { i, name: i < 0 ? 'No Zone-Lead' : leads[i].name, fill: FILL[(i + 9) % 9], line: LINE[(i + 9) % 9], inner: list.map((a) => ({ id: a.id, d: pathOf(a) })), d: outline(list), at: list.some((a) => inArea(a, c[0], c[1])) ? c : centre(big) };
    });
  }, [areas, leadOf, leads]);

  // the day
  const trips = useMemo(() => tripsOf(roster, day), [roster, day]);
  const week = useMemo(() => { const m = monday(day); return Array.from({ length: 7 }, (_, i) => { const d = addDaysYmd(m, i); return { d, n: tripsOf(roster, d).length, rest: restDay(d) }; }); }, [roster, day]);
  const branches = useMemo(() => roster.branches.filter((b) => b.lat != null && b.lng != null && b.id !== 'OP_HALL').map((b) => { const [x, y] = toUnits(b.lat!, b.lng!); return { b, x, y, c: roster.cover(b.id, day) }; }), [roster, day]);
  const lined = useMemo(() => new Set(page.lines.filter((l) => l.start <= day && l.end >= day).map((l) => `${l.kind}|${l.id}`)), [page.lines, day]);
  const units = (p: { lat: number | null; lng: number | null }): Pt | null => (p.lat == null || p.lng == null ? null : toUnits(p.lat, p.lng));
  const markets = useMemo(() => (data?.markets || []).map((m) => ({ m, at: units(m), on: lined.has(`market|${m.id}`) })), [data, lined]);
  const booths = useMemo(() => (data?.booths || []).filter((b) => b.start <= day && b.end >= day).map((m) => ({ m, at: units(m), on: true })), [data, day]);
  const noPlace = useMemo(() => [...(data?.booths || []).filter((b) => b.lat == null && b.end >= page.today).map((row) => ({ kind: 'booth' as const, row: row as RmMapBooth | RmMapMarket })), ...(data?.markets || []).filter((m) => m.lat == null).map((row) => ({ kind: 'market' as const, row: row as RmMapBooth | RmMapMarket }))], [data, page.today]);
  const short = branches.filter((x) => x.c.short);
  const groups = useMemo(() => { const m = new Map<string, Trip[]>(); trips.forEach((t) => { const k = t.kind === 'help' ? `help|${t.to}` : t.to; m.set(k, [...(m.get(k) || []), t]); }); return [...m.values()].sort((a, b) => 'bmh'.indexOf(a[0].kind[0]) - 'bmh'.indexOf(b[0].kind[0]) || a[0].name.localeCompare(b[0].name)); }, [trips]);
  const from = (id: string) => branchShort(roster.branchById.get(id)?.name || id);

  const done = (text: string) => { setMove(null); setPlace(null); onSaved(text); void load(); };
  const go = (at: Pt | null, k = 0.35) => { if (at) map.current?.go(at[0], at[1], k); };

  // editing the borders
  const drag = useRef<{ from: Pt; pts: Pt[]; base: Area[]; moved: boolean; point: Pt | null } | null>(null);
  const spot = (e: React.PointerEvent, d: MapDraw): Pt => { const r = svg.current!.getBoundingClientRect(); return d.at(e.clientX - r.left, e.clientY - r.top); };
  const grab = (e: React.PointerEvent, d: MapDraw, pts: Pt[], point: Pt | null, base = areas) => { if (e.button) return; e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); drag.current = { from: spot(e, d), pts, base, moved: false, point }; };
  const pull = (e: React.PointerEvent, d: MapDraw) => {
    const g = drag.current; if (!g) return; const p = spot(e, d), dx = Math.round(p[0] - g.from[0]), dy = Math.round(p[1] - g.from[1]);
    if (!g.moved && Math.hypot(dx, dy) * d.view.k < 4) return; g.moved = true;
    setEdit((x) => x && { ...x, areas: movePoints(g.base, g.pts, dx, dy), pt: g.point && [g.point[0] + dx, g.point[1] + dy], note: '' });
  };
  const drop = () => {
    const g = drag.current; drag.current = null; if (!g) return;
    setEdit((x) => { if (!x) return x; if (!g.moved) return { ...x, areas: g.base, pt: g.point }; return sound(g.base, x.areas) ? { ...x, past: [...x.past, g.base] } : { ...x, areas: g.base, pt: null, note: 'That would cross another border, so it was put back.' }; });
  };
  const removePoint = () => setEdit((x) => {
    if (!x?.pt) return x; const n = dropPoint(x.areas, x.pt);
    return n && sound(x.areas, n) ? { ...x, areas: n, past: [...x.past, x.areas], pt: null, note: '' } : { ...x, note: 'This point is needed for the border.' };
  });
  const changed = edit ? edit.areas.filter((a) => { const s = saved.find((z) => z.id === a.id); return s && pathOf(s) !== pathOf(a); }) : [];
  const areaName = (a: Area) => (a.name ? `${a.name} (${a.id})` : branchLabel(roster.branchById.get(a.branch_id)?.name || a.id, a.branch_id));
  const zoneJob = async (job: () => Promise<unknown>, text: string) => { setBusy(true); try { await job(); const d = await load(); if (d) setEdit(null); triggerToast?.(text); } catch (e: any) { setEdit((x) => x && { ...x, note: String(e?.message || e) }); } finally { setBusy(false); } };

  // on a phone the panel is below the map: bring the map back into view when a place is set or the borders are changed
  const top = useRef<HTMLElement>(null), working = !!edit || !!place;
  useEffect(() => { if (working && innerWidth < 1280) top.current?.scrollIntoView({ block: 'center' }); }, [working]);

  const onMap = (x: number, y: number) => {
    if (edit) { const a = areaAt(edit.areas, x, y); setEdit({ ...edit, sel: a?.id || null, pt: null, note: '' }); return; }
    if (place) { setPlace({ ...place, at: [Math.round(x), Math.round(y)] }); return; }
    setPick(null);
  };

  if (state !== 'ok' || !data) return (
    <section className={`${card} !rounded-3xl`}>{state === 'wait' ? <div className="p-7" aria-label="Loading"><div className="skeleton h-[60vh] rounded-2xl" /></div>
      : <Empty title={state === 'none' ? 'The map is not switched on yet' : 'The map could not be read'} text={state === 'none' ? 'The database part of the map is not installed yet (SQL 93).' : error}>{state === 'error' && <button type="button" className="mt-2 text-sm font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => void load()}>Try again</button>}</Empty>}</section>
  );

  const paint = (d: MapDraw) => {
    const z = d.view.k, sel = edit?.sel ? areas.find((a) => a.id === edit.sel) : null;
    const spots = spread(branches.map((x) => ({ key: x.b.id, x: d.X(x.x), y: d.Y(x.y) }))), sp = new Map(spots.map((s) => [s.key, s]));
    const inView = (p: { x: number; y: number }) => p.x > -60 && p.x < d.w + 60 && p.y > -40 && p.y < d.h + 40;
    const dest = (t: Trip) => { if (t.kind === 'help') return sp.get(t.to); const [k, id] = t.to.split('|'), at = (k === 'booth' ? booths : markets).find((x) => String(x.m.id) === id)?.at; return at ? { x: d.X(at[0]), y: d.Y(at[1]) } : undefined; };
    const lines = new Map<string, { a: { x: number; y: number }; b: { x: number; y: number }; kind: Trip['kind']; n: number }>();
    if (layers.moves && !edit) trips.forEach((t) => { const a = sp.get(t.from), b = dest(t); if (!a || !b) return; const k = `${t.from}>${t.kind}|${t.to}`, had = lines.get(k); if (had) had.n++; else lines.set(k, { a, b, kind: t.kind, n: 1 }); });
    // names keep clear of the markers and of each other
    const phone = d.w < 600, taken: Box[] = [[d.w - 60, d.h - 165, d.w, d.h], [0, d.h - 32, d.w, d.h], ...spots.map((p) => around(p.x, p.y, 28, 28)), ...(edit ? [] : [...markets.filter((m) => m.on), ...booths].flatMap((m) => (m.at ? [around(d.X(m.at[0]), d.Y(m.at[1]), 24, 24)] : [])))];
    const dots: Box[] = layers.markets && !edit ? markets.flatMap(({ at }) => (at ? [around(d.X(at[0]), d.Y(at[1]), 12, 12)] : [])) : [], hits = (b: Box, l: Box[]) => l.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    const label = (t: string, x: number, y: number, size: number, tries: Array<[number, number]>, must = true, clear = false) => {
      const w = t.length * size * 0.57 + 4, h = size * 1.15, free = tries.map(([a, b]) => ({ x: x + a * (w / 2 + 17), y: y + b })).map((q) => ({ q, box: around(q.x, q.y, w, h) }));
      const open = free.filter((f) => (!phone || (f.box[0] > 0 && f.box[2] < d.w)) && !hits(f.box, taken)), got = (clear && open.find((f) => !hits(f.box, dots))) || open[0] || (must ? free[0] : null);
      if (got) taken.push(got.box); return got ? { x: got.q.x - x, y: got.q.y - y + size * 0.36 } : null;
    };
    const SIDES: Array<[number, number]> = [[0, 23], [1, 0], [-1, 0], [0, -23]];
    const boothAt = new Map(booths.flatMap(({ m, at }) => (at && !edit && layers.booths ? [[m.id, label(m.name, d.X(at[0]), d.Y(at[1]), 11.5, SIDES, !phone)] as const] : [])));
    const marketAt = new Map(markets.flatMap(({ m, at, on }) => (at && !edit && layers.markets && on ? [[m.id, label(m.name, d.X(at[0]), d.Y(at[1]), 11.5, SIDES, !phone)] as const] : [])));
    const branchAt = new Map(branches.flatMap(({ b }) => { const p = sp.get(b.id)!; return layers.branches && z > 0.02 && inView(p) ? [[b.id, label(z > 0.11 ? branchLabel(b.name, b.id) : branchCode(b.id), p.x, p.y, 11, SIDES, false)] as const] : []; }));
    if (z > 0.11 && layers.markets && !edit) markets.forEach(({ m, at, on }) => { if (!at || on) return; const x = d.X(at[0]), y = d.Y(at[1]); if (inView({ x, y })) marketAt.set(m.id, label(m.name, x, y, 11.5, [[0, 16], [0.85, 0], [-0.85, 0], [0, -16]], z > 0.6)); });
    const zoneAt = new Map(layers.zones && !edit && z > 0.018 ? zones.map((n) => { const u = Math.max(20, 700 * z); return [n.i, label(n.name, d.X(n.at[0]), d.Y(n.at[1]), 13, RING.map(([a, b]): [number, number] => [(a * u) / (n.name.length * 3.7 + 19), b * u]), false, true)] as const; }) : []);
    const own = (e: React.SyntheticEvent) => e.stopPropagation();
    const mark = (p: Pick, name: string, x: number, y: number, body: React.ReactNode) => (
      <g key={`${p.kind}${p.id}`} transform={`translate(${x} ${y})`} role="button" tabIndex={edit || place ? -1 : 0} aria-label={name} className={edit || place ? 'pointer-events-none' : 'cursor-pointer outline-none [&:focus-visible>.ring]:opacity-100'}
        onClick={(e) => { own(e); setPick(p); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(p); } }}>{body}</g>);
    const txt = (t: string, x: number, y: number, fill: string, anchor: 'middle' | 'start' = 'middle', size = 11.5, weight = 600) => <text x={x} y={y} textAnchor={anchor} fontSize={size} fontWeight={weight} fill={fill} stroke="#fff" strokeWidth={3.5} strokeLinejoin="round" paintOrder="stroke">{t}</text>;
    const at1 = (l: { x: number; y: number } | null | undefined, t: string, fill: string, size = 11.5) => l && txt(t, l.x, l.y, fill, 'middle', size);
    return (
      <svg ref={svg} width={d.w} height={d.h} className="absolute inset-0">
        {layers.zones || edit ? (
          <>
            <g transform={d.transform}>
              {zones.map((n) => <g key={n.i}>{n.inner.map((a) => <path key={a.id} d={a.d} fillRule="evenodd" fill={n.fill} fillOpacity={style === 'plain' ? 0.32 : 0.17} stroke={n.line} strokeOpacity={0.55} strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />)}</g>)}
              {zones.map((n) => <path key={n.i} d={n.d} fill="none" stroke={n.line} strokeWidth={2.4} strokeOpacity={0.85} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
              {sel && <path d={pathOf(sel)} fillRule="evenodd" data-map-own="" className="cursor-move" style={{ touchAction: 'none' }} fill="#2f7fb5" fillOpacity={0.16} stroke="#1c5f8d" strokeWidth={3} vectorEffect="non-scaling-stroke"
                onPointerDown={(e) => grab(e, d, sel.rings.flat(), null)} onPointerMove={(e) => pull(e, d)} onPointerUp={drop} onPointerCancel={drop} />}
            </g>
            {zones.map((n) => { const l = zoneAt.get(n.i); return l && <g key={n.i} className="pointer-events-none">{txt(n.name, d.X(n.at[0]) + l.x, d.Y(n.at[1]) + l.y, n.line, 'middle', 13)}</g>; })}
          </>
        ) : null}
        <g className="pointer-events-none">{[...lines.values()].map((l, i) => <Arrow key={i} {...l} />)}</g>
        {layers.markets && !edit && markets.map(({ m, at, on }) => { if (!at) return null; const p = { x: d.X(at[0]), y: d.Y(at[1]) }; if (!inView(p)) return null; const r = on ? 8 : z > 0.09 ? 5.5 : 3.6;
          return mark({ kind: 'market', id: String(m.id) }, `Market ${m.name}`, p.x, p.y, <><circle r={14} fill="transparent" /><rect x={-r} y={-r} width={r * 2} height={r * 2} rx={r / 2.4} fill={C.market} stroke="#fff" strokeWidth={on ? 2.5 : 1.5} />{at1(marketAt.get(m.id), m.name, '#14705a')}</>); })}
        {layers.branches && branches.map(({ b, c }) => { const p = sp.get(b.id)!; if (!inView(p)) return null; const col = rest ? C.rest : c.short ? C.low : C.branch;
          return mark({ kind: 'branch', id: b.id }, `Branch ${branchLabel(b.name, b.id)}, ${c.here} of ${c.total} staff at the branch`, p.x, p.y, <><circle className="ring opacity-0" r={18} fill="none" stroke={col} strokeWidth={3} strokeOpacity={0.35} /><circle r={12.5} fill={col} stroke="#fff" strokeWidth={2.5} /><text y={4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">{rest ? c.total : c.here}</text>{at1(branchAt.get(b.id), z > 0.11 ? branchLabel(b.name, b.id) : branchCode(b.id), '#2b3a4a', 11)}</>); })}
        {layers.booths && !edit && booths.map(({ m, at }) => { if (!at) return null; const p = { x: d.X(at[0]), y: d.Y(at[1]) }; if (!inView(p)) return null;
          return mark({ kind: 'booth', id: String(m.id) }, `Booth ${m.name}`, p.x, p.y, <><circle r={15} fill="transparent" /><rect x={-8.5} y={-8.5} width={17} height={17} rx={2.5} transform="rotate(45)" fill={C.booth} stroke="#fff" strokeWidth={2.5} />{at1(boothAt.get(m.id), m.name, '#8a5c0c')}</>); })}
        {place?.at && <g className="pointer-events-none" transform={`translate(${d.X(place.at[0])} ${d.Y(place.at[1])})`}><ellipse rx={7} ry={3} fill="#0f2a3d" opacity={0.2} /><path d="M0 0C-3-9-13-14-13-25a13 13 0 0 1 26 0C13-14 3-9 0 0Z" fill={(place.fix?.kind || placeKind) === 'market' ? C.market : C.booth} stroke="#fff" strokeWidth={2} /><circle cy={-25} r={4.5} fill="#fff" /></g>}
        {sel && edit && <Handles area={sel} d={d} pt={edit.pt} grab={grab} pull={(e) => pull(e, d)} drop={drop} add={(e, p, q, at) => { const n = addPoint(areas, p, q, at); setEdit({ ...edit, areas: n, pt: at }); grab(e, d, [at], at, n); }} />}
      </svg>
    );
  };

  const chip = (on: boolean) => `inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs sm:text-[13px] font-medium cursor-pointer transition whitespace-nowrap ${on ? 'bg-white border-slate-300 text-slate-800' : 'bg-slate-50 border-slate-200 text-slate-400'}`;
  const icon = (l: Layer, on: boolean) => { const c = on ? undefined : '#cbd5e1'; return l === 'zones' ? <i className="w-3 h-3 rounded-[4px] border-2" style={{ borderColor: c || '#6b5cab', background: on ? '#e5e0f5' : 'transparent' }} /> : l === 'branches' ? <i className="w-3 h-3 rounded-full" style={{ background: c || C.branch }} /> : l === 'markets' ? <i className="w-3 h-3 rounded-[4px]" style={{ background: c || C.market }} /> : l === 'booths' ? <i className="w-2.5 h-2.5 rotate-45 rounded-[2px]" style={{ background: c || C.booth }} /> : <i className="w-4 border-t-2 border-dashed" style={{ borderColor: c || C.move }} />; };
  const step = 'w-9 h-9 shrink-0 grid place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const canEdit = data.can_edit, free = !edit && !place;

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} !rounded-2xl p-2.5 sm:p-3 flex items-center gap-1.5 sm:gap-3`} aria-label="Day">
        <button type="button" className={step} aria-label="Week before" disabled={addDaysYmd(day, -7) < page.from} onClick={() => setDay(addDaysYmd(day, -7))}><ChevronLeft className="w-4 h-4" /></button>
        <div className="flex-1 grid grid-cols-7 gap-1 min-w-0">
          {week.map((w) => (
            <button key={w.d} type="button" aria-pressed={w.d === day} aria-label={`${dayLong(w.d)}, ${w.n} staff moved`} disabled={w.d < page.from || w.d > page.to} onClick={() => setDay(w.d)}
              className={`rounded-xl py-1.5 sm:py-2 flex flex-col items-center gap-0.5 cursor-pointer transition min-w-0 ${w.d === day ? 'bg-[#e4f0f8] text-[#23618b]' : w.rest ? 'text-slate-400 hover:bg-slate-50' : 'text-slate-600 hover:bg-slate-50'}`}>
              <span className="text-xs">{w.d === page.today ? 'Today' : DAY.format(new Date(`${w.d}T00:00:00Z`))}</span><span className="font-figure text-base sm:text-lg font-semibold leading-tight">{Number(w.d.slice(8))}</span>
              <span className="text-[11px] whitespace-nowrap"><span className="sm:hidden">{w.n || '–'}</span><span className="max-sm:hidden">{w.n ? `${w.n} moved` : 'No moves'}</span></span>
            </button>
          ))}
        </div>
        <button type="button" className={step} aria-label="Next week" disabled={addDaysYmd(day, 7) > page.to} onClick={() => setDay(addDaysYmd(day, 7))}><ChevronRight className="w-4 h-4" /></button>
      </section>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <section ref={top} className={`${card} !rounded-2xl overflow-hidden`} aria-label="Map">
          <div className="p-3 flex flex-wrap items-center gap-2 border-b border-slate-100">
            {LAYERS.map((l) => <button key={l.id} type="button" aria-pressed={layers[l.id]} disabled={!!edit} className={`${chip(layers[l.id])} disabled:opacity-60`} onClick={() => setLayers({ ...layers, [l.id]: !layers[l.id] })}>{icon(l.id, layers[l.id])}{l.label}</button>)}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Seg id="style" name="Map style" value={style} onChange={setStyle} items={[{ id: 'streets', label: 'Streets' }, { id: 'plain', label: 'Plain' }]} />
              {canEdit && <button type="button" className={btnLight} disabled={!free} onClick={() => setMove({ day })}><ArrowRightLeft className="w-4 h-4" aria-hidden />Temporary move</button>}
              {canEdit && <button type="button" className={btnLight} disabled={!free} onClick={() => { setPick(null); setPlace({ at: null }); setPlaceKind('market'); }}><MapPinPlus className="w-4 h-4" aria-hidden />Add place</button>}
              {canEdit && saved.length > 0 && <button type="button" className={btnLight} disabled={!free} onClick={() => { setPick(null); setEdit({ areas: saved, past: [], sel: null, pt: null, note: '' }); }}><Spline className="w-4 h-4" aria-hidden />Edit zones</button>}
            </div>
          </div>
          <MapCanvas ref={map} streets={style === 'streets'} districts={!layers.zones && !edit} label="Map of Phnom Penh. Arrow keys move it, plus and minus zoom." cursor={place ? 'crosshair' : undefined} onClick={onMap} className="h-[58vh] min-h-[380px] xl:h-[720px] xl:max-h-[calc(100vh-150px)]">
            {(d) => <>{paint(d)}{((place && !place.at) || (edit && !edit.sel)) && <p className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-white border border-slate-200 shadow-sm px-3.5 py-1.5 text-xs font-medium text-slate-700 pointer-events-none">{place ? 'Click the map to set the location' : 'Click a branch territory'}</p>}{pick && free && <PickCard key={`${pick.kind}${pick.id}`} pick={pick} roster={roster} day={day} data={data} trips={trips} lead={(id) => { const i = leadOf.get(id); return i == null ? '' : leads[i].name; }} canEdit={canEdit} onClose={() => setPick(null)}
              onMove={(to) => setMove({ to, day })} onFix={(kind, row) => { setPick(null); setPlace({ fix: { kind, row }, at: row.lat == null ? null : (toUnits(row.lat, row.lng!).map(Math.round) as Pt) }); }} />}</>}
          </MapCanvas>
          <p className={`px-4 py-2.5 text-xs ${muted} border-t border-slate-100`}>{edit ? 'Drag a point, drag a small dot to add a point, or drag inside the zone to move all of it.' : `Number in the circle: ${rest ? 'staff of the branch (no working day)' : 'staff at the branch that day'}.${rest ? '' : ` Amber: fewer than ${page.limits.min_staff}.`} The arrows show the plan, not live positions.`}</p>
        </section>

        <section className={`${card} !rounded-2xl p-5 xl:max-h-[calc(100vh-60px)] xl:overflow-y-auto custom-scrollbar`} aria-label={edit ? 'Edit zones' : place ? 'Place' : 'Changes on this day'}>
          {edit ? (
            <div className="flex flex-col gap-4">
              <div><h3 className="text-base font-semibold">Edit zones</h3><p className="text-sm text-slate-500">{edit.sel ? 'The border of the neighbour follows, so there is no gap.' : 'Click a branch territory on the map.'}</p></div>
              {edit.sel && <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-3 text-sm"><p className="font-medium text-slate-800">{areaName(areas.find((a) => a.id === edit.sel)!)}</p><p className="text-slate-500">{(sizeOf(areas.find((a) => a.id === edit.sel)!) * 1.0905 * 1.1055 / 1e6).toFixed(2)} km²</p></div>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnLight} disabled={!edit.past.length || busy} onClick={() => setEdit({ ...edit, areas: edit.past[edit.past.length - 1], past: edit.past.slice(0, -1), pt: null, note: '' })}><Undo2 className="w-4 h-4" aria-hidden />Undo</button>
                <button type="button" className={btnLight} disabled={!edit.pt || busy} onClick={removePoint}>Remove point</button>
              </div>
              {edit.note && <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">{edit.note}</p>}
              <div><p className="text-xs font-semibold text-slate-600 mb-1">Changed</p>{changed.length ? <ul className="text-sm text-slate-700">{changed.map((a) => <li key={a.id}>{areaName(a)}</li>)}</ul> : <p className="text-sm text-slate-500">Nothing yet.</p>}</div>
              <div className="flex justify-end gap-2"><button type="button" className={btnLight} disabled={busy} onClick={() => setEdit(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || !changed.length} onClick={() => void zoneJob(() => saveZones(data.zones_at, changed.map((a) => ({ id: a.id, rings: ringsToDb(a) }))), 'Zones saved')}><BusyLabel busy={busy}>Save zones</BusyLabel></button></div>
              {data.can_undo && !changed.length && <div className="border-t border-slate-100 pt-4 flex flex-col items-start gap-2"><p className="text-sm text-slate-500">Last change{data.last_edit?.by ? ` by ${data.last_edit.by.replace(/\s*\([^)]*\)$/, '')}` : ''}.</p><button type="button" className={btnLight} disabled={busy} onClick={() => void zoneJob(undoZones, 'The earlier zones are back')}>Put back the zones before it</button></div>}
            </div>
          ) : place ? (
            <PlacePanel key={place.fix ? `${place.fix.kind}${place.fix.row.id}` : 'new'} roster={roster} areas={saved} draft={place} day={day < page.today ? page.today : day} onKind={setPlaceKind} onClose={() => setPlace(null)} onSaved={done} setAt={(at, show) => { setPlace((p) => p && { ...p, at }); if (show) go(at, 0.4); }} />
          ) : (
            <div className="flex flex-col gap-4">
              <div><div className="flex items-baseline justify-between gap-2"><h3 className="text-base font-semibold">Changes on this day</h3>{trips.length > 0 && <span className={`text-sm ${muted}`}>{trips.length} staff</span>}</div><p className={`text-sm ${muted}`}>{dayLong(day)}{rest ? `, ${rest}` : ''}</p></div>
              {!groups.length ? <p className="text-sm text-slate-500">Everyone is at their own branch.</p> : (
                <ul className="divide-y divide-slate-100 -my-1">{groups.map((g) => { const t = g[0], [k, id] = t.to.split('|'), at = t.kind === 'help' ? branches.find((b) => b.b.id === t.to) : null, row = t.kind === 'help' ? null : (k === 'booth' ? booths : markets).find((x) => String(x.m.id) === id), p: Pt | null = at ? [at.x, at.y] : row?.at || null;
                  return (
                    <li key={`${t.kind}${t.to}`} className="py-3 flex gap-3">
                      <span className="mt-1.5 w-4 shrink-0 grid place-items-center h-3">{icon(t.kind === 'booth' ? 'booths' : t.kind === 'market' ? 'markets' : 'moves', true)}</span>
                      <div className="min-w-0 flex-1">
                        <button type="button" disabled={!p} onClick={() => { go(p); if (row) setPick({ kind: k as 'booth' | 'market', id }); else setPick({ kind: 'branch', id: t.to }); }} className="text-left text-sm font-medium text-slate-800 enabled:hover:underline enabled:cursor-pointer">{t.kind === 'help' ? `Helping ${branchShort(t.name)}` : t.name}</button>
                        {g.map((x) => <p key={x.s.id} className="text-[13px] text-slate-500 flex justify-between gap-2"><span className="min-w-0">{x.s.name} from {from(x.from)}{x.move && x.move.start !== x.move.end ? `, ${rangeLong(x.move.start, x.move.end)}` : ''}</span>{x.move && canEdit && <button type="button" className="shrink-0 self-start font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => setMove({ row: x.move })}>Edit</button>}</p>)}
                        {!p && t.kind !== 'help' && <p className="text-[13px] text-[#8a5c0c]">No location on the map yet{row && canEdit ? <>. <button type="button" className="font-semibold hover:underline cursor-pointer" onClick={() => setPlace({ fix: { kind: k as PlaceKind, row: row.m }, at: null })}>Set location</button></> : ''}</p>}
                      </div>
                    </li>); })}</ul>)}
              {short.length > 0 && <div className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm"><p className="font-semibold">{short.length === 1 ? '1 branch has' : `${short.length} branches have`} fewer than {page.limits.min_staff} staff</p>{short.map(({ b, x, y, c }) => <button key={b.id} type="button" className="block text-left hover:underline cursor-pointer" onClick={() => { go([x, y]); setPick({ kind: 'branch', id: b.id }); }}>{branchLabel(b.name, b.id)}: {c.here} of {c.total}</button>)}</div>}
              {canEdit && noPlace.length > 0 && (
                <div className="border-t border-slate-100 pt-3"><button type="button" aria-expanded={missing} className="w-full flex items-center justify-between text-sm font-medium text-slate-700 cursor-pointer" onClick={() => setMissing(!missing)}><span>{noPlace.length} {noPlace.length === 1 ? 'place has' : 'places have'} no location</span><ChevronRight className={`w-4 h-4 text-slate-400 transition ${missing ? 'rotate-90' : ''}`} aria-hidden /></button>
                  {missing && <ul className="mt-2 divide-y divide-slate-100 max-h-72 overflow-y-auto custom-scrollbar">{noPlace.map((x) => <li key={`${x.kind}${x.row.id}`} className="py-2 flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate text-slate-700">{x.row.name}<span className="text-slate-400"> {x.kind}</span></span><button type="button" className="shrink-0 text-xs font-semibold text-[#23618b] hover:underline cursor-pointer pr-1" onClick={() => setPlace({ fix: x, at: null })}>Set location</button></li>)}</ul>}</div>)}
            </div>
          )}
        </section>
      </div>
      {move && <MoveForm key={move.row?.id || 'new'} roster={roster} draft={move} onClose={() => setMove(null)} onSaved={done} />}
    </div>
  );
};

type Box = [number, number, number, number];
const around = (x: number, y: number, w: number, h: number): Box => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
/** where a zone name is tried: the middle first, then further out */
const RING: Array<[number, number]> = [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [1, -1], [-1, 1], [0, -2], [0, 2], [-2, 0], [2, 0]];
/** Branches that lie on top of each other are moved a little apart. */
function spread<T extends { x: number; y: number }>(list: T[]): T[] {
  const out = list.map((p) => ({ ...p }));
  for (let r = 0; r < 6; r++) for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j]; let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy); if (d >= 27) continue;
    if (d < 0.5) { dx = 1; dy = 0; } else { dx /= d; dy /= d; } const m = (27 - d) / 2; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m;
  }
  return out;
}

const Arrow: React.FC<{ a: { x: number; y: number }; b: { x: number; y: number }; kind: Trip['kind']; n: number }> = ({ a, b, kind, n }) => {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d < 34) return null;
  const col = kind === 'booth' ? C.booth : kind === 'market' ? C.market : C.move, bend = Math.min(60, d * 0.18), cx = (a.x + b.x) / 2 - (dy / d) * bend, cy = (a.y + b.y) / 2 + (dx / d) * bend;
  const cut = (p: { x: number; y: number }, r: number) => { const l = Math.hypot(cx - p.x, cy - p.y) || 1; return { x: p.x + ((cx - p.x) / l) * r, y: p.y + ((cy - p.y) / l) * r }; };
  const s = cut(a, 15), e = cut(b, 17), t = Math.atan2(b.y - cy, b.x - cx), path = `M${s.x} ${s.y}Q${cx} ${cy} ${e.x} ${e.y}`, mx = (a.x + 2 * cx + b.x) / 4, my = (a.y + 2 * cy + b.y) / 4;
  return (
    <g fill="none" strokeLinecap="round"><path d={path} stroke="#fff" strokeWidth={5.5} strokeOpacity={0.85} /><path d={path} stroke={col} strokeWidth={2.6} strokeDasharray={kind === 'help' ? '7 6' : undefined} />
      <path d="M0 0L-10-5.5L-7.5 0L-10 5.5Z" fill={col} stroke="#fff" strokeWidth={1} transform={`translate(${e.x + Math.cos(t) * 4} ${e.y + Math.sin(t) * 4}) rotate(${(t * 180) / Math.PI})`} />
      {n > 1 && <g transform={`translate(${mx} ${my})`}><circle r={9} fill="#fff" stroke={col} strokeWidth={1.5} /><text y={3.8} textAnchor="middle" fontSize={11} fontWeight={600} fill={col} stroke="none">{n}</text></g>}</g>);
};

const Handles: React.FC<{ area: Area; d: MapDraw; pt: Pt | null; grab: (e: React.PointerEvent, d: MapDraw, pts: Pt[], point: Pt | null) => void; pull: (e: React.PointerEvent) => void; drop: () => void; add: (e: React.PointerEvent, p: Pt, q: Pt, at: Pt) => void }> = ({ area, d, pt, grab, pull, drop, add }) => {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, hit = touch ? 18 : 11;
  const ev = { onPointerMove: pull, onPointerUp: drop, onPointerCancel: drop };
  return <>{area.rings.map((r, ri) => { let last: { x: number; y: number } | null = null;
    return <g key={ri}>
      {r.map((p, i) => { const q = r[(i + 1) % r.length], x0 = d.X(p[0]), y0 = d.Y(p[1]), x1 = d.X(q[0]), y1 = d.Y(q[1]); if (Math.hypot(x1 - x0, y1 - y0) < 46) return null; const x = (x0 + x1) / 2, y = (y0 + y1) / 2; if (x < 0 || y < 0 || x > d.w || y > d.h) return null;
        return <g key={`m${i}`} data-map-own="" className="cursor-copy" style={{ touchAction: 'none' }} onPointerDown={(e) => add(e, p, q, [Math.round((p[0] + q[0]) / 2), Math.round((p[1] + q[1]) / 2)])} {...ev}><circle cx={x} cy={y} r={hit - 1} fill="transparent" /><circle cx={x} cy={y} r={3.8} fill="#fff" fillOpacity={0.9} stroke="#1c5f8d" strokeWidth={1.4} /></g>; })}
      {r.map((p, i) => { const x = d.X(p[0]), y = d.Y(p[1]), on = !!pt && pt[0] === p[0] && pt[1] === p[1]; if (!on && last && Math.hypot(x - last.x, y - last.y) < 13) return null; last = { x, y }; if (x < -10 || y < -10 || x > d.w + 10 || y > d.h + 10) return null;
        return <g key={i} data-map-own="" data-point="" className="cursor-grab" style={{ touchAction: 'none' }} onPointerDown={(e) => grab(e, d, [p], p)} {...ev}><circle cx={x} cy={y} r={hit} fill="transparent" /><circle cx={x} cy={y} r={on ? 7.5 : 6} fill={on ? '#1c5f8d' : '#fff'} stroke={on ? '#fff' : '#1c5f8d'} strokeWidth={2.4} /></g>; })}
    </g>; })}</>;
};

const PickCard: React.FC<{ pick: Pick; roster: Roster; day: string; data: RmMapData; trips: Trip[]; lead: (branchId: string) => string; canEdit: boolean; onClose: () => void; onMove: (to: string) => void; onFix: (kind: PlaceKind, row: RmMapMarket | RmMapBooth) => void }> = ({ pick, roster, day, data, trips, lead, canEdit, onClose, onMove, onFix }) => {
  const b = pick.kind === 'branch' ? roster.branchById.get(pick.id) : null, row = pick.kind === 'market' ? data.markets.find((m) => String(m.id) === pick.id) : pick.kind === 'booth' ? data.booths.find((m) => String(m.id) === pick.id) : null;
  if (!b && !row) return null;
  const going = trips.filter((t) => t.to === `${pick.kind}|${pick.id}`), lat = b?.lat ?? row?.lat, lng = b?.lng ?? row?.lng;
  const where = (s: RmStaff) => { const a = roster.awayOf(s.id, day), l = roster.shiftOf(s.id, day), m = roster.moveOf(s.id, day); return a ? `${leaveLabel(a.kind)}${a.part === 'FULL' ? '' : a.part === 'AM' ? ', morning' : ', afternoon'}` : l ? `${dutyOf(l.kind).label}` : m && m.to_branch === pick.id ? `Helps from ${branchShort(roster.branchById.get(s.branch_id || '')?.name || '')}` : restDay(day) ? '' : 'At branch'; };
  const gone = b ? roster.page.staff.filter((s) => s.branch_id === b.id && roster.branchOn(s, day) !== b.id) : [];
  const bo = pick.kind === 'booth' ? (row as RmMapBooth) : null, mk = pick.kind === 'market' ? (row as RmMapMarket) : null, l = 'inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#23618b] hover:underline cursor-pointer';
  return (
    <div data-map-card className="absolute left-3 top-3 w-[min(300px,calc(100%-24px))] max-h-[calc(100%-70px)] overflow-y-auto custom-scrollbar rounded-2xl border border-slate-200 bg-white shadow-lg p-4 flex flex-col gap-3 select-text cursor-default" role="dialog" aria-label={b ? b.name : row!.name}>
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-semibold text-slate-800">{b ? branchLabel(b.name, b.id) : row!.name}</p>
        <p className="text-xs text-slate-500">{b ? (lead(b.id) ? `Zone-Lead ${lead(b.id)}` : 'No Zone-Lead') : bo ? `Booth, ${rangeLong(bo.start, bo.end)}${bo.hours ? `, ${bo.hours}` : ''}` : `Market${mk?.branch_id ? `, ${branchLabel(roster.branchById.get(mk.branch_id)?.name || mk.branch_id, mk.branch_id)}` : ''}`}</p></div>
        <button type="button" className="w-8 h-8 -mt-1 -mr-1.5 shrink-0 grid place-items-center rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer" aria-label="Close" onClick={onClose}><X className="w-4 h-4" /></button></div>
      {b ? <ul className="text-[13px] flex flex-col gap-1">{roster.teamOn(b.id, day).map((s) => <li key={s.id} className="flex justify-between gap-3"><span className="text-slate-800 min-w-0">{s.name}</span><span className="text-slate-500 text-right">{where(s)}</span></li>)}{gone.map((s) => <li key={s.id} className="flex justify-between gap-3 text-slate-400"><span className="min-w-0">{s.name}</span><span className="text-right">Helps {branchShort(roster.branchById.get(roster.branchOn(s, day))?.name || '')}</span></li>)}</ul>
        : going.length ? <ul className="text-[13px] flex flex-col gap-1">{going.map((t) => <li key={t.s.id} className="flex justify-between gap-3"><span className="text-slate-800">{t.s.name}</span><span className="text-slate-500 text-right">{branchShort(roster.branchById.get(t.from)?.name || '')}</span></li>)}</ul> : <p className="text-[13px] text-slate-500">No staff planned on this day.</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3">
        {lat != null && lng != null && <a className={l} href={row?.link && /^https:\/\//.test(row.link) ? row.link : gmap(lat, lng)} target="_blank" rel="noreferrer">Google Maps<ExternalLink className="w-3.5 h-3.5" aria-hidden /></a>}
        {b && canEdit && <button type="button" className={l} onClick={() => onMove(b.id)}>Send staff here</button>}
        {row && canEdit && <button type="button" className={l} onClick={() => onFix(pick.kind as PlaceKind, row)}>Change location</button>}
      </div>
    </div>
  );
};
export default MapViewTab;
