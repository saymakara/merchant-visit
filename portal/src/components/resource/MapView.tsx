/** (30 Dec 2026) The Map tab: zones, branches, markets and booths on a real street map, who goes where on a day, and (Admin) the borders. */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPinPlus, Maximize2, Minimize2, Spline, Undo2, X } from 'lucide-react';
import { fetchRmMap, findSpots, saveZones, undoZones, type RmMapBooth, type RmMapData, type RmMapMarket, type RmMove, type RmStaff } from '../../services/resourceService';
import { branchCode, branchLabel, branchShort, restDay, tasksOn, type BranchLoad, type LoadStatus, type Roster, type TaskGroup } from '../../utils/resourcePlan';
import { dayLong, rangeLong } from '../../utils/reportPeriods';
import { YK, toUnits } from '../../utils/streetMap';
import { addPoint, areaAt, areaFromDb, centre, dropPoint, inArea, movePoints, outline, pathOf, ringsToDb, sizeOf, sound, type Area, type Pt } from '../../utils/zoneShapes';
import { addDaysYmd } from '../../utils/time';
import { BusyLabel, btnLight, btnPrimary } from '../MaterialsUi';
import { KPI_LEVELS, useBranchKpi, type BranchKpi } from './branchKpi';
import { ItemRank, NONE_SHADE, SHADES, countOf, itemsOf, num, shade } from './MapRank';
import { LeadFilter } from './LeadFilter';
import { MapCanvas, type MapDraw, type MapHandle } from './MapCanvas';
import { PlacePanel, type PlaceDraft, type PlaceKind } from './MapForms';
import { PlaceDetail } from './PlaceDetail';
import { COVER, Empty, STATUS, Seg, StatusTag, card, coverOf, field, muted } from './rmUi';

type Layer = 'zones' | 'branches' | 'markets' | 'booths';
const C = { market: '#4f7d8f', booth: '#7a62b3', lead: '#3f556d', /** the border between two branches of a zone */ line: '#5f8fb8', move: '#2f7fb5' } as const;
/** the three states of the Branches tab: the fill of the territory and the circle of the branch */
const TINT: Record<LoadStatus, { area: string; dot: string }> = { busy: { area: '#eda63a', dot: '#c07f17' }, normal: { area: '#5fa4d6', dot: '#23618b' }, free: { area: '#4fb58c', dot: '#21805d' }, none: { area: '#b4bfcb', dot: '#7d8b9b' } };
const LAYERS: Array<{ id: Layer; label: string }> = [{ id: 'zones', label: 'Zones' }, { id: 'branches', label: 'Branches' }, { id: 'markets', label: 'Markets' }, { id: 'booths', label: 'Booths' }];
/** the four KPI levels, in the calm colours of the page */
const LEVEL_CLS: Record<string, string> = { Outstanding: 'bg-[#dff1e8] text-[#1c6b4d]', 'Meet Target': 'bg-[#e4f0f8] text-[#23618b]', 'Near/Below Target': 'bg-[#fbf2e0] text-[#7a520b]', 'Needs Improvement': 'bg-[#f1e6dc] text-[#7a4a26]' };
/** the area of a branch in the KPI colours */
const LEVEL_TINT: Record<string, { area: string; dot: string }> = { Outstanding: { area: '#3fae80', dot: '#21805d' }, 'Meet Target': { area: '#5fa4d6', dot: '#23618b' }, 'Near/Below Target': { area: '#f0b04a', dot: '#c07f17' }, 'Needs Improvement': { area: '#9c5f45', dot: '#7a4a36' } };
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const monday = (d: string) => addDaysYmd(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
const gmap = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;

let keptData: RmMapData | null = null, keptLayers: Record<Layer, boolean> = { zones: true, branches: true, markets: true, booths: true }, keptStyle: 'streets' | 'plain' = 'streets', keptLeads: string[] = [], keptLevel = '', keptPaint: 'work' | 'kpi' = 'work', keptItem = '';

type Trip = { s: RmStaff; from: string; kind: 'booth' | 'market' | 'help'; to: string; name: string; hours: string; move?: RmMove };
/** Who is away from their own branch on this day, and where. A shift has the number of its schedule line, and a market on the map its own number: they meet by the name. */
function tripsOf(roster: Roster, day: string, markets: RmMapMarket[] = []): Trip[] {
  const out: Trip[] = [], ids = new Map(markets.map((m) => [m.name, m.id]));
  roster.page.staff.forEach((s) => {
    if (!s.branch_id || roster.awayOf(s.id, day)?.part === 'FULL') return;
    const l = roster.shiftOf(s.id, day), m = roster.moveOf(s.id, day);
    if (l && (l.kind === 'booth' || l.kind === 'market')) out.push({ s, from: roster.branchOn(s, day), kind: l.kind, to: `${l.kind}|${(l.kind === 'market' ? ids.get(l.name) : l.id) || l.name}`, name: l.name, hours: l.hours });
    if (m) out.push({ s, from: s.branch_id, kind: 'help', to: m.to_branch, name: roster.branchById.get(m.to_branch)?.name || m.to_branch, hours: '', move: m });
  });
  return out;
}
type Pick = { kind: 'branch' | 'market' | 'booth'; id: string };
const units = (p: { lat: number | null; lng: number | null }): Pt | null => (p.lat == null || p.lng == null ? null : toUnits(p.lat, p.lng));

export const MapViewTab: React.FC<{ roster: Roster; loads: BranchLoad[] | null; range: { from: string; to: string }; day: string; setDay: (d: string) => void; again: number; onSaved: (text: string) => void; triggerToast?: (m: string) => void }> = ({ roster, loads, range, day, setDay, again, onSaved, triggerToast }) => {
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
  const [pick, setPick] = useState<Pick | null>(null), [place, setPlace] = useState<PlaceDraft | null>(null), [placeKind, setPlaceKind] = useState<PlaceKind>('market'), [missing, setMissing] = useState(false);
  const map = useRef<MapHandle>(null), svg = useRef<SVGSVGElement>(null);

  // zones: the saved borders, or the ones being edited
  const saved = useMemo(() => (data?.zones || []).map(areaFromDb), [data]);
  const [edit, setEdit] = useState<{ areas: Area[]; past: Area[][]; sel: string | null; pt: Pt | null; note: string } | null>(null), [busy, setBusy] = useState(false);
  const areas = edit?.areas || saved;
  const leads = useMemo(() => page.zone_leads || [], [page.zone_leads]);
  const leadOf = useMemo(() => { const m = new Map<string, number>(); leads.forEach((z, i) => z.branch_ids.forEach((b) => m.set(b, i))); return m; }, [leads]);
  // the KPI result of each branch in the month of the day shown (a day to come: this month)
  const month = (day > page.today ? page.today : day).slice(0, 7), { rows: kpi, rules, failed: noKpi } = useBranchKpi(month, again), kpiMonth = MONTH.format(new Date(`${month}-01T00:00:00Z`));
  // the filters: the Zone-Leads (one or more) and one KPI level. Not while the borders are edited, where the neighbours are needed.
  const [leadIds, setLeadIdsRaw] = useState(keptLeads), team = useMemo(() => new Set(edit ? [] : leads.flatMap((z, i) => (leadIds.includes(z.id) ? [i] : []))), [edit, leads, leadIds]);
  const byName = useMemo(() => [...leads].sort((a, b) => a.name.localeCompare(b.name)), [leads]);
  const [level, setLevelRaw] = useState(keptLevel), byLevel = !edit && !!level && !!kpi, only = team.size > 0 || byLevel;
  const ofLead = useCallback((branchId: string) => !team.size || team.has(leadOf.get(branchId) ?? -1), [team, leadOf]);
  const mine = useCallback((branchId: string | null) => !only || (!!branchId && ofLead(branchId) && (!byLevel || kpi!.get(branchId)?.rating === level)), [only, ofLead, byLevel, kpi, level]);
  const myAreas = useMemo(() => (only ? saved.filter((a) => mine(a.branch_id)) : []), [only, saved, mine]);
  /** a market or booth belongs to the territory it stands in; a market without a location to its branch */
  const myPlace = useCallback((at: Pt | null, branchId: string | null = null) => !only || (at && myAreas.length ? myAreas.some((a) => inArea(a, at[0], at[1])) : mine(branchId)), [only, myAreas, mine]);
  const statusOf = useMemo(() => new Map((loads || []).map((x) => [x.id, x.status])), [loads]);
  // what the colour of the areas says: the workload, or the KPI level
  const [paintBy, setPaintRaw] = useState(keptPaint), setPaint = (v: typeof paintBy) => { keptPaint = v; setPaintRaw(v); };
  // one KPI item: how many each branch did, amber to blue to green. The scale is of all branches, so a colour stays when the filters change.
  const [item, setItemRaw] = useState(keptItem), setItem = (v: string) => { keptItem = v; setItemRaw(v); };
  const onMapIds = useMemo(() => roster.branches.filter((b) => b.lat != null && b.id !== 'OP_HALL').map((b) => b.id), [roster]);
  const items = useMemo(() => (kpi ? itemsOf(kpi, rules, onMapIds) : []), [kpi, rules, onMapIds]);
  const itemName = items.find((x) => x.code === item)?.label || rules.get(item)?.subCategory || item;
  const counts = useMemo(() => (item && kpi ? new Map(onMapIds.map((id) => [id, countOf(kpi.get(id), item, rules)])) : null), [item, kpi, rules, onMapIds]), most = counts ? Math.max(0, ...counts.values()) : 0;
  const byKpi = paintBy === 'kpi' && !!kpi && !counts;
  const tintOf = (branchId: string) => (counts ? { area: shade(counts.get(branchId) || 0, most), dot: '#23618b' } : byKpi ? LEVEL_TINT[kpi!.get(branchId)?.rating || ''] || TINT.none : TINT[statusOf.get(branchId) || 'none']);
  const zones = useMemo(() => {
    const by = new Map<number, Area[]>(); areas.forEach((a) => { const i = leadOf.get(a.branch_id) ?? -1; by.set(i, [...(by.get(i) || []), a]); });
    return [...by].map(([i, list]) => {
      const total = list.reduce((n, a) => n + sizeOf(a), 0), c = list.reduce((p, a) => { const q = centre(a), n = sizeOf(a) / total; return [p[0] + q[0] * n, p[1] + q[1] * n] as Pt; }, [0, 0] as Pt);
      const big = [...list].sort((a, b) => sizeOf(b) - sizeOf(a))[0];
      return { i, name: i < 0 ? 'No Zone-Lead' : leads[i].name, inner: list.map((a) => ({ id: a.id, branch: a.branch_id, d: pathOf(a) })), d: outline(list), at: list.some((a) => inArea(a, c[0], c[1])) ? c : centre(big) };
    });
  }, [areas, leadOf, leads]);
  const myZone = useMemo(() => zones.filter((n) => team.has(n.i)), [zones, team]);   // the name of a zone is not shown when only some of its branches are
  // each branch once: a branch can have more than one area on the map
  const leadRows = useMemo(() => (counts ? leads.map((z, i) => { const own = onMapIds.filter((id) => leadOf.get(id) === i); return { id: z.id, name: z.name, count: own.reduce((n, id) => n + (counts.get(id) || 0), 0), parts: own.length }; }) : []), [counts, leads, onMapIds, leadOf]);
  const zoneNames = useMemo(() => {
    const l = byLevel ? [] : only ? myZone : zones; if (!counts) return l;
    return l.map((n) => (n.i < 0 ? n : { ...n, name: `${n.name} (${num(leadRows[n.i].count)})` }));
  }, [zones, myZone, byLevel, only, counts, leadRows]);
  const levelCount = useMemo(() => new Map(KPI_LEVELS.map((l) => [l, roster.branches.filter((b) => b.lat != null && b.id !== 'OP_HALL' && ofLead(b.id) && kpi?.get(b.id)?.rating === l).length])), [roster, kpi, ofLead]);
  const home = useMemo(() => { const p = saved.flatMap((a) => a.rings[0]); return p.length ? { x0: Math.min(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), x1: Math.max(...p.map((q) => q[0])), y1: Math.max(...p.map((q) => q[1])) } : undefined; }, [saved]);

  // the day
  const trips = useMemo(() => tripsOf(roster, day, data?.markets), [roster, day, data]);
  /** the staff who leave a branch of the filter, or come to one of their branches, markets or booths */
  const myTrips = useCallback((list: Trip[]) => {
    if (!only) return list;
    const here = new Set([...(data?.markets || []).filter((m) => myPlace(units(m), m.branch_id)).map((m) => `market|${m.id}`), ...(data?.booths || []).filter((b) => myPlace(units(b))).map((b) => `booth|${b.id}`)]);
    return list.filter((t) => mine(t.from) || (t.kind === 'help' ? mine(t.to) : here.has(t.to)));
  }, [only, data, mine, myPlace]);
  const listed = useMemo(() => myTrips(trips), [myTrips, trips]);
  const week = useMemo(() => { const m = monday(day); return Array.from({ length: 7 }, (_, i) => { const d = addDaysYmd(m, i); return { d, n: myTrips(tripsOf(roster, d, data?.markets)).length, rest: restDay(d) }; }); }, [roster, day, data, myTrips]);
  const branches = useMemo(() => roster.branches.filter((b) => b.lat != null && b.lng != null && b.id !== 'OP_HALL' && mine(b.id)).map((b) => { const [x, y] = toUnits(b.lat!, b.lng!); return { b, x, y, c: roster.cover(b.id, day) }; }), [roster, day, mine]);
  const lined = useMemo(() => new Set(page.lines.filter((l) => l.start <= day && l.end >= day).map((l) => `${l.kind}|${l.kind === 'market' ? l.name : l.id}`)), [page.lines, day]);
  const markets = useMemo(() => (data?.markets || []).filter((m) => myPlace(units(m), m.branch_id)).map((m) => ({ m, at: units(m), on: lined.has(`market|${m.name}`) })), [data, lined, myPlace]);
  const booths = useMemo(() => (data?.booths || []).filter((b) => b.start <= day && b.end >= day && myPlace(units(b))).map((m) => ({ m, at: units(m), on: true })), [data, day, myPlace]);
  const noPlace = useMemo(() => [...(data?.booths || []).filter((b) => b.lat == null && b.end >= page.today).map((row) => ({ kind: 'booth' as const, row: row as RmMapBooth | RmMapMarket })), ...(data?.markets || []).filter((m) => m.lat == null).map((row) => ({ kind: 'market' as const, row: row as RmMapBooth | RmMapMarket }))], [data, page.today]);
  const short = branches.filter((x) => x.c.short);
  const groups = useMemo(() => { const m = new Map<string, Trip[]>(); listed.forEach((t) => { const k = t.kind === 'help' ? `help|${t.to}` : t.to; m.set(k, [...(m.get(k) || []), t]); }); return [...m.values()].sort((a, b) => 'bmh'.indexOf(a[0].kind[0]) - 'bmh'.indexOf(b[0].kind[0]) || a[0].name.localeCompare(b[0].name)); }, [listed]);
  const from = (id: string) => branchShort(roster.branchById.get(id)?.name || id);

  const done = (text: string) => { setPlace(null); onSaved(text); void load(); };
  const go = (at: Pt | null, k = 0.35) => { if (at) map.current?.go(at[0], at[1], k); };

  /** glides to where all these points are in view */
  const frame = (p: Pt[]) => {
    if (!p.length) return; const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), m = 250;
    map.current?.fit({ x0: Math.min(...xs) - m, y0: Math.min(...ys) - m, x1: Math.max(...xs) + m, y1: Math.max(...ys) + m });
  };
  const placesOf = (has: (branchId: string) => boolean): Pt[] => [...saved.filter((a) => has(a.branch_id)).flatMap((a) => a.rings[0]), ...roster.branches.filter((b) => b.id !== 'OP_HALL' && has(b.id)).flatMap((b) => { const q = units(b); return q ? [q] : []; })];
  /** shows the territories of the filter, and glides there */
  const filter = (ids: string[], l: string) => {
    keptLeads = ids; setLeadIdsRaw(ids); keptLevel = l; setLevelRaw(l); setPick(null); if (l && l !== level) setPaint('kpi');   // a KPI level is chosen: show its colour
    const on = new Set(leads.flatMap((z, i) => (ids.includes(z.id) ? [i] : []))), has = (b: string) => (!on.size || on.has(leadOf.get(b) ?? -1)) && (!l || kpi?.get(b)?.rating === l);
    if (!on.size && !l) { map.current?.fit(null); return; }
    frame(placesOf(has));
  };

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
  // full screen: the same map, not a second one, so the place, the layers and an unsaved border stay. iPhone has no full screen for pages: there the map fills the window.
  const [full, setFull] = useState(false), [side, setSide] = useState(false);
  const toggleFull = () => {
    if (!full) { setSide(false); setFull(true); void document.documentElement.requestFullscreen?.().catch(() => {}); return; }
    setFull(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };
  const busyKey = working || !!pick;
  useEffect(() => {
    if (!full) return;
    const change = () => { if (!document.fullscreenElement) setFull(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busyKey) toggleFull(); };
    document.addEventListener('fullscreenchange', change); window.addEventListener('keydown', key);
    return () => { document.removeEventListener('fullscreenchange', change); window.removeEventListener('keydown', key); };
  });
  useEffect(() => {
    if (!full) return;
    const root = document.documentElement.style; root.scrollbarGutter = 'auto';   // no empty strip where the scroll bar of the page was
    return () => { root.scrollbarGutter = ''; if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, [full]);
  useEffect(() => { if (working && !document.fullscreenElement && innerWidth < 1280) top.current?.scrollIntoView({ block: 'center' }); }, [working]);

  const placeOf = (k: Pick): Pt | null => { if (k.kind === 'branch') { const b = branches.find((x) => x.b.id === k.id); return b ? [b.x, b.y] : null; } return (k.kind === 'market' ? markets : booths).find((x) => String(x.m.id) === k.id)?.at || null; };
  const openRef = useRef<(k: Pick) => void>(() => {}); openRef.current = (k) => { setPick(k); const at = placeOf(k); if (at) map.current?.show(at[0], at[1]); };
  const open = useCallback((k: Pick) => openRef.current(k), []);   // the same function each time: the markers are not drawn again while the map moves
  const onMap = (x: number, y: number) => {
    if (edit) { const a = areaAt(edit.areas, x, y); setEdit({ ...edit, sel: a?.id || null, pt: null, note: '' }); return; }
    if (place) { setPlace({ ...place, at: [Math.round(x), Math.round(y)] }); return; }
    const a = layers.zones && areaAt(only ? myAreas : saved, x, y);                // a click on a territory opens its branch, a click outside closes the card
    if (a && roster.branchById.has(a.branch_id)) open({ kind: 'branch', id: a.branch_id }); else setPick(null);
  };

  if (state !== 'ok' || !data) return (
    <section className={`${card} !rounded-3xl`}>{state === 'wait' ? <div className="p-7" aria-label="Loading"><div className="skeleton h-[60vh] rounded-2xl" /></div>
      : <Empty title={state === 'none' ? 'The map is not switched on yet' : 'The map could not be read'} text={state === 'none' ? 'The database part of the map is not installed yet (SQL 93).' : error}>{state === 'error' && <button type="button" className="mt-2 text-sm font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => void load()}>Try again</button>}</Empty>}</section>
  );

  // the clicked branch: its area stays clear with a clean edge and a soft shadow, the rest of the map fades
  const chosen = pick?.kind === 'branch' && !edit && !place ? branches.find((x) => x.b.id === pick.id) : undefined;
  // a clicked market or booth: the same, with the territory it stands in
  const stands = pick && pick.kind !== 'branch' && !edit && !place ? placeOf(pick) : null, owner = chosen?.b.id || (stands && areaAt(only ? myAreas : saved, stands[0], stands[1])?.branch_id) || '';
  const ownAreas = owner && layers.zones ? saved.filter((a) => a.branch_id === owner) : [], own = ownAreas.map(pathOf).join('');
  const ownPts = chosen ? ownAreas.flatMap((a) => a.rings[0]) : [], ownBox = ownPts.length ? [Math.min(...ownPts.map((p) => p[0])), Math.min(...ownPts.map((p) => p[1])), Math.max(...ownPts.map((p) => p[0])), Math.max(...ownPts.map((p) => p[1]))] : undefined;
  const lift = (d: MapDraw) => {
    if (!chosen && !stands) return null;
    const t = tintOf(owner), c = chosen && layers.branches && drawn(branches, d.view.k).find((x) => x.b.id === chosen.b.id), tone = chosen && coverOf(chosen.c, !!restDay(day)), R = pickedR(d.view.k), rest = `M0 0H${d.w}V${d.h}H0Z`;
    return (
      <g className="pointer-events-none">
        {own && <g key={owner} className="map-fade" data-own-area="">
          <clipPath id="map-outside"><path transform={d.transform} d={`M-1e7-1e7H1e7V1e7H-1e7Z${own}`} clipRule="evenodd" /></clipPath>
          <g clipPath="url(#map-outside)"><path d={rest} fill="#f1f5f9" fillOpacity={0.6} />
            {[[22, 0.045], [15, 0.055], [9, 0.07], [5, 0.09]].map(([w, o]) => <path key={w} transform={`translate(0 5) ${d.transform}`} d={own} fill="none" stroke="#0f2a3d" strokeOpacity={o} strokeWidth={w} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}</g>
          <path transform={d.transform} d={own} fillRule="evenodd" fill={t.area} fillOpacity={0.16} />
          <path transform={d.transform} d={own} fill="none" stroke={t.dot} strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </g>}
        {c && chosen && tone && <g transform={`translate(${d.X(0) + c.x} ${d.Y(0) + c.y})`}><g key={chosen.b.id} className="map-grow" data-picked="">
          <circle cy={4} r={R + 4} fill="#0f2a3d" opacity={0.1} /><circle cy={2} r={R + 3} fill="#0f2a3d" opacity={0.14} />
          <circle r={R} fill={tone.bg} stroke="#fff" strokeWidth={3} /><text y={R * 0.36} textAnchor="middle" fontSize={R} fontWeight={700} fill={tone.ink}>{restDay(day) ? chosen.c.total : chosen.c.here}</text>
        </g></g>}
        {stands && pick && <g transform={`translate(${d.X(stands[0])} ${d.Y(stands[1])})`}><g key={`${pick.kind}${pick.id}`} className="map-grow" data-picked="">
          {[[4, 14, 0.1], [2, 13, 0.14], [0, 11, 0]].map(([y, r, o]) => <rect key={y} x={-r} y={-r} width={r * 2} height={r * 2} rx={pick.kind === 'market' ? r / 2.4 : 3} transform={`translate(0 ${y})${pick.kind === 'booth' ? ' rotate(45)' : ''}`} fill={o ? '#0f2a3d' : C[pick.kind as 'market' | 'booth']} opacity={o || 1} stroke={o ? undefined : '#fff'} strokeWidth={o ? undefined : 3} />)}
        </g></g>}
      </g>
    );
  };
  const paint = (d: MapDraw) => {
    const sel = edit?.sel ? areas.find((a) => a.id === edit.sel) : null;
    return (
      <svg ref={svg} width={d.w} height={d.h} className="absolute inset-0" style={{ textRendering: 'geometricPrecision' }}>
        {(layers.zones || edit) && (
          <g transform={d.transform}>
            {zones.map((n) => <g key={n.i}>{n.inner.map((a) => { const t = tintOf(a.branch); return <path key={a.id} data-kpi={byKpi ? kpi!.get(a.branch)?.rating || 'none' : undefined} data-status={statusOf.get(a.branch) || 'none'} d={a.d} fillRule="evenodd" fill={t.area} data-count={counts?.get(a.branch)} fillOpacity={counts ? 0.72 : (style === 'plain' ? 0.4 : 0.26) + (byKpi ? 0.1 : 0)} stroke={C.line} strokeWidth={1.3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />; })}</g>)}
            {zones.map((n) => <path key={n.i} d={n.d} fill="none" stroke={C.lead} strokeWidth={2.4} strokeOpacity={0.85} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
            {only && (byLevel || myAreas.length > 0) && <path className="map-fade pointer-events-none" key={`${leadIds.join()}|${level}`} data-other-zones="" d={`M-1e6-1e6H1e6V1e6H-1e6Z${myAreas.map(pathOf).join('')}`} fillRule="evenodd" fill="#f1f5f9" fillOpacity={0.68} />}
            {sel && <path d={pathOf(sel)} fillRule="evenodd" data-map-own="" className="cursor-move" style={{ touchAction: 'none' }} fill="#2f7fb5" fillOpacity={0.16} stroke="#1c5f8d" strokeWidth={3} vectorEffect="non-scaling-stroke"
              onPointerDown={(e) => grab(e, d, sel.rings.flat(), null)} onPointerMove={(e) => pull(e, d)} onPointerUp={drop} onPointerCancel={drop} />}
          </g>
        )}
        <g transform={`translate(${d.X(0)} ${d.Y(0)})`}>
          <Places k={d.view.k} calm={d.calm} branches={layers.branches ? branches : NONE} markets={layers.markets && !edit ? markets : NONE} booths={layers.booths && !edit ? booths : NONE} zones={layers.zones && !edit ? zoneNames : NONE} statusOf={statusOf} rest={!!rest} still={!!edit || !!place} picked={pick && free ? `${pick.kind}${pick.id}` : ''} onPick={open} />
        </g>
        {lift(d)}
        {place?.at && <g className="pointer-events-none" transform={`translate(${d.X(place.at[0])} ${d.Y(place.at[1])})`}><ellipse rx={7} ry={3} fill="#0f2a3d" opacity={0.2} /><path d="M0 0C-3-9-13-14-13-25a13 13 0 0 1 26 0C13-14 3-9 0 0Z" fill={(place.fix?.kind || placeKind) === 'market' ? C.market : C.booth} stroke="#fff" strokeWidth={2} /><circle cy={-25} r={4.5} fill="#fff" /></g>}
        {sel && edit && <Handles area={sel} d={d} pt={edit.pt} grab={grab} pull={(e) => pull(e, d)} drop={drop} add={(e, p, q, at) => { const n = addPoint(areas, p, q, at); setEdit({ ...edit, areas: n, pt: at }); grab(e, d, [at], at, n); }} />}
      </svg>
    );
  };

  // the bar above the map: every control has the same height
  const pickBox = `${field} !w-auto min-w-0 max-w-[230px] h-9 items-center whitespace-nowrap overflow-hidden !rounded-full !py-0 cursor-pointer disabled:opacity-60 [&::picker-icon]:sticky [&::picker-icon]:-right-3 [&::picker-icon]:pl-1 [&::picker-icon]:pr-3 [&::picker-icon]:-mr-3 [&::picker-icon]:bg-inherit ${full ? '' : '@max-[594px]:!w-full @max-[594px]:max-w-none'}`;
  const act = 'h-9 shrink-0 inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50 cursor-pointer transition disabled:opacity-50 disabled:cursor-default';
  const half = full ? '' : '@max-[594px]:col-span-2', last = `${half} @max-[594px]:order-4`, word = full ? '' : '@min-[594px]:@max-[700px]:hidden';   // a middle width shows the buttons as icons
  const noItems = kpi ? !items.length && !item : noKpi;
  const line = 'flex items-center gap-2 min-w-0 max-xl:overflow-x-auto no-scrollbar';
  const chip = (on: boolean) => `h-9 inline-flex items-center gap-2 rounded-full border px-3 @max-[700px]:px-2 text-xs sm:text-[13px] font-medium cursor-pointer transition whitespace-nowrap ${on ? 'bg-white border-slate-300 text-slate-800' : 'bg-slate-50 border-slate-200 text-slate-400'}`;
  const icon = (l: Layer | 'moves', on = true) => { const c = on ? undefined : '#cbd5e1'; return l === 'zones' ? <i className="w-3 h-3 rounded-[4px] border-2" style={{ borderColor: c || C.lead }} /> : l === 'branches' ? <i className="w-3 h-3 rounded-full" style={{ background: c || COVER.some.bg }} /> : l === 'markets' ? <i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: c || C.market }} /> : l === 'booths' ? <i className="w-2.5 h-2.5 rotate-45 rounded-[2px]" style={{ background: c || C.booth }} /> : <i className="w-4 border-t-2 border-dashed" style={{ borderColor: c || C.move }} />; };
  const step = 'w-9 h-9 shrink-0 grid place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const canEdit = data.can_edit, free = !edit && !place;

  return (
    <div className={full ? 'fixed inset-0 z-[69] bg-white text-[#002f49] flex flex-col' : 'flex flex-col gap-4'} style={full ? { padding: 'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)' } : undefined}>
      {!full && <section className={`${card} !rounded-2xl p-2.5 sm:p-3 flex items-center gap-1.5 sm:gap-3`} aria-label="Day">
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
      </section>}

      <div className={full ? 'flex-1 min-h-0 flex flex-col lg:flex-row' : 'grid xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start'}>
        <section ref={top} className={full ? 'flex-1 min-h-0 min-w-0 flex flex-col' : `${card} !rounded-2xl overflow-hidden`} aria-label="Map">
          {/* two rows with the same edges: what is shown and what can be done, then the layers and how the map looks. A phone gets an even grid. */}
          <div className="@container p-3 border-b border-slate-100">
          <div className={`grid gap-2 items-center ${full ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-4 @min-[594px]:grid-cols-[minmax(0,1fr)_auto]'}`}>
            <div className={full ? line : 'contents @min-[594px]:flex @min-[594px]:items-center @min-[594px]:gap-2 @min-[594px]:min-w-0'}>
              {full && <div className="flex items-center gap-1 mr-1 shrink-0" role="group" aria-label="Day">
              <button type="button" className={step} aria-label="Day before" disabled={day <= page.from} onClick={() => setDay(addDaysYmd(day, -1))}><ChevronLeft className="w-4 h-4" /></button>
              <span className="min-w-28 text-center text-sm font-semibold whitespace-nowrap" aria-live="polite">{dayLong(day)}</span>
              <button type="button" className={step} aria-label="Next day" disabled={day >= page.to} onClick={() => setDay(addDaysYmd(day, 1))}><ChevronRight className="w-4 h-4" /></button>
            </div>}
              <div className={full ? 'flex items-center gap-2 max-xl:shrink-0 xl:min-w-0' : 'contents @min-[594px]:flex @min-[594px]:items-center @min-[594px]:gap-2 @min-[594px]:min-w-0'}>
                {leads.length > 0 && <LeadFilter className={full ? '' : '@max-[594px]:col-span-2 @max-[594px]:max-w-none @max-[594px]:justify-between'} leads={byName} ids={leadIds} disabled={!!edit} set={(ids) => filter(ids, level)} />}
                <select className={`${pickBox} ${half}`} aria-label={`KPI result, ${kpiMonth}`} value={kpi ? level : ''} disabled={!!edit || !kpi} onChange={(e) => filter(leadIds, e.target.value)}>
                  <option value="">{kpi ? 'All KPI levels' : noKpi ? 'KPI not available' : 'KPI loading…'}</option>{kpi && KPI_LEVELS.map((l) => <option key={l} value={l}>{l} ({levelCount.get(l)})</option>)}</select>
                {!noItems && <select className={`${pickBox} ${full ? '' : '@max-[594px]:col-span-3'}`} aria-label={`KPI item, ${kpiMonth}`} value={kpi ? item : ''} disabled={!!edit || !kpi} onChange={(e) => { setItem(e.target.value); if (e.target.value && full && innerWidth >= 1024) setSide(true); }}>
                  <option value="">KPI items</option>{item && !items.some((x) => x.code === item) && <option value={item}>{itemName} (0)</option>}
              {[...new Set(items.map((x) => x.category))].map((c) => <optgroup key={c} label={c}>{items.filter((x) => x.category === c).map((x) => <option key={x.code} value={x.code}>{x.label} ({num(x.count)})</option>)}</optgroup>)}</select>}
              </div>
              <div className={full ? 'ml-auto flex items-center gap-2 shrink-0' : 'contents @min-[594px]:ml-auto @min-[594px]:flex @min-[594px]:items-center @min-[594px]:gap-2 @min-[594px]:shrink-0'}>
                {canEdit && <button type="button" className={`${act} ${last}`} aria-label="Add place" title="Add place" disabled={!free} onClick={() => { setPick(null); setPlace({ at: null }); setPlaceKind('market'); }}><MapPinPlus className="w-4 h-4" aria-hidden /><span className={word}>Add place</span></button>}
                {canEdit && saved.length > 0 && <button type="button" className={`${act} ${last}`} aria-label="Edit zones" title="Edit zones" disabled={!free} onClick={() => { setPick(null); setEdit({ areas: saved, past: [], sel: null, pt: null, note: '' }); }}><Spline className="w-4 h-4" aria-hidden /><span className={word}>Edit zones</span></button>}
                {full && free && <button type="button" className={act} aria-expanded={side} onClick={() => setSide(!side)}>{counts ? 'Ranking and changes' : 'Changes'}{listed.length ? ` (${listed.length})` : ''}</button>}
              </div>
            </div>
            <button type="button" className={`${act} ${full ? '' : noItems ? '@max-[594px]:order-1 @max-[594px]:col-span-4' : '@max-[594px]:order-1'}`} aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={toggleFull}>{full ? <Minimize2 className="w-4 h-4" aria-hidden /> : <Maximize2 className="w-4 h-4" aria-hidden />}<span className={full ? 'max-sm:hidden' : noItems ? word : '@max-[700px]:hidden'}>{full ? 'Exit' : 'Full screen'}</span></button>
            <div className={full ? `col-span-2 ${line}` : 'contents @min-[594px]:col-span-2 @min-[594px]:flex @min-[594px]:items-center @min-[594px]:gap-2 @min-[594px]:min-w-0'}>
              <div className={full ? 'flex items-center gap-2 shrink-0' : 'contents @min-[594px]:flex @min-[594px]:items-center @min-[594px]:gap-2'}>
                {LAYERS.map((l) => <button key={l.id} type="button" aria-pressed={layers[l.id]} disabled={!!edit} className={`${chip(layers[l.id])} disabled:opacity-60 ${full ? '' : '@max-[594px]:order-2 @max-[594px]:px-0 @max-[594px]:gap-1.5 @max-[594px]:justify-center'}`} onClick={() => setLayers({ ...layers, [l.id]: !layers[l.id] })}>{icon(l.id, layers[l.id])}{l.label}</button>)}
              </div>
              <div className={`flex items-center gap-2 pointer-fine:[&_[role=tab]]:py-1 ${full ? 'ml-auto shrink-0' : '@max-[594px]:order-3 @max-[594px]:col-span-4 @max-[594px]:justify-between @min-[594px]:ml-auto'}`}>
                <Seg id="paint" name="Area colour" value={(counts ? '' : byKpi ? 'kpi' : 'work') as 'work' | 'kpi'} onChange={(v) => { if (v === 'work' || kpi) { setItem(''); setPaint(v); } }} items={[{ id: 'work', label: 'Workload' }, { id: 'kpi', label: 'KPI' }]} />
                <Seg id="style" name="Map style" value={style} onChange={setStyle} items={[{ id: 'streets', label: 'Streets' }, { id: 'plain', label: 'Plain' }]} />
              </div>
            </div>
          </div>
          </div>
          <MapCanvas ref={map} streets={style === 'streets'} districts={!layers.zones && !edit} home={home} label="Map of Phnom Penh. Arrow keys move it, plus and minus zoom." cursor={place ? 'crosshair' : undefined} onClick={onMap} className={full ? 'flex-1 min-h-0' : 'h-[58vh] min-h-[380px] xl:h-[720px] xl:max-h-[calc(100vh-150px)]'}>
            {(d) => <>{paint(d)}{((place && !place.at) || (edit && !edit.sel)) && <p className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-white border border-slate-200 shadow-sm px-3.5 py-1.5 text-xs font-medium text-slate-700 pointer-events-none">{place ? 'Click the map to set the location' : 'Click a branch territory'}</p>}{pick && free && <PickCard key={`${pick.kind}${pick.id}`} kpi={pick.kind === 'branch' ? kpi?.get(pick.id) : undefined} kpiMonth={kpiMonth} item={counts && pick.kind === 'branch' ? { name: itemName, count: counts.get(pick.id) || 0, rank: 1 + [...counts.values()].filter((n) => n > (counts.get(pick.id) || 0)).length, of: counts.size } : undefined} pick={pick} at={(() => { const q = pick.kind === 'branch' ? null : placeOf(pick), c = pick.kind === 'branch' && drawn(branches, d.view.k).find((x) => x.b.id === pick.id); return c ? { x: d.X(0) + c.x, y: d.Y(0) + c.y, w: d.w, h: d.h, area: ownBox && [d.X(ownBox[0]), d.Y(ownBox[3]), d.X(ownBox[2]), d.Y(ownBox[1])] as Box } : q && { x: d.X(q[0]), y: d.Y(q[1]), w: d.w, h: d.h }; })()} status={pick.kind === 'branch' ? statusOf.get(pick.id) : undefined} roster={roster} day={day} data={data} trips={trips} lead={(id) => { const i = leadOf.get(id); return i == null ? '' : leads[i].name; }} canEdit={canEdit} onClose={() => setPick(null)}
              onRoom={(px) => map.current?.down(px)} onFix={(kind, row) => { setPick(null); setPlace({ fix: { kind, row }, at: row.lat == null ? null : (toUnits(row.lat, row.lng!).map(Math.round) as Pt) }); }} />}</>}
          </MapCanvas>
          <div className={`px-4 py-2.5 text-xs ${muted} border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1.5`}>
            {edit ? 'Drag a point, drag a small dot to add a point, or drag inside the zone to move all of it.' : (
              <>
                <span className="font-semibold text-slate-600">Area</span>
                {counts ? <><span className="inline-flex items-center gap-2 text-slate-700">{itemName}<span>Few</span><i className="w-28 h-3 rounded-full ring-1 ring-slate-900/10" style={{ background: SHADES }} /><span className="font-semibold">{num(most)}</span></span><span className="inline-flex items-center gap-2 text-slate-700"><i className="w-3.5 h-3.5 rounded-[4px] ring-1 ring-slate-900/15" style={{ background: NONE_SHADE }} />None</span></>
                  : byKpi ? KPI_LEVELS.map((k) => <span key={k} className="inline-flex items-center gap-2 text-slate-700"><i className="w-3.5 h-3.5 rounded-[4px] border-2" style={{ background: `${LEVEL_TINT[k].area}80`, borderColor: LEVEL_TINT[k].dot }} />{k}<span className="font-semibold">{levelCount.get(k)}</span></span>)
                  : (['busy', 'normal', 'free'] as const).map((k) => <span key={k} className="inline-flex items-center gap-2 text-slate-700"><i className="w-3.5 h-3.5 rounded-[4px] border-2" style={{ background: `${TINT[k].area}80`, borderColor: TINT[k].dot }} />{STATUS[k].label}{loads && <span className="font-semibold">{loads.filter((x) => x.status === k && mine(x.id)).length}</span>}</span>)}
                <span className="font-semibold text-slate-600 sm:ml-3">Circle, staff at branch</span>
                {(rest ? [COVER.rest] : [COVER.full, COVER.some, COVER.few]).map((c) => <span key={c.label} className="inline-flex items-center gap-2 text-slate-700"><i className="w-3.5 h-3.5 rounded-full ring-1 ring-slate-900/20" style={{ background: c.bg }} />{c.label}</span>)}
                <span className={full ? 'max-sm:hidden xl:ml-auto' : 'xl:ml-auto'}>{counts ? `KPI ${kpiMonth}` : `${kpi ? `KPI ${kpiMonth}, workload` : 'Workload'} ${rangeLong(range.from, range.to)}`}</span>
              </>
            )}
          </div>
        </section>

        <section className={full ? (working || side ? 'shrink-0 p-5 overflow-y-auto custom-scrollbar max-lg:max-h-[45%] max-lg:border-t lg:w-[340px] lg:border-l border-slate-200' : 'hidden') : `${card} !rounded-2xl p-5 xl:max-h-[calc(100vh-60px)] xl:overflow-y-auto custom-scrollbar`} aria-label={edit ? 'Edit zones' : place ? 'Place' : 'Changes on this day'}>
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
              {counts && <ItemRank title={itemName} month={kpiMonth} max={most} branches={onMapIds.filter((id) => mine(id)).map((id) => ({ id, name: branchLabel(roster.branchById.get(id)?.name || id, id), count: counts.get(id) || 0, parts: kpi!.get(id)?.staff || 0 }))}
                leads={byLevel || team.size === 1 ? [] : leadRows.filter((z, i) => z.parts > 0 && (!team.size || team.has(i)))}
                onLead={(id) => filter([id], level)} onBranch={(id) => { frame(placesOf((b) => b === id)); setPick({ kind: 'branch', id }); }} />}
              <div><div className="flex items-baseline justify-between gap-2"><h3 className="text-base font-semibold">Changes on this day</h3>{listed.length > 0 && <span className={`text-sm ${muted}`}>{listed.length} staff</span>}</div><p className={`text-sm ${muted}`}>{dayLong(day)}{rest ? `, ${rest}` : ''}</p></div>
              {!groups.length ? <p className="text-sm text-slate-500">{byLevel && !branches.length ? 'No branch has this KPI level.' : byLevel ? 'Everyone of these branches is at their own branch.' : only ? `Everyone of ${team.size === 1 ? leads[[...team][0]].name : 'these Zone-Leads'} is at their own branch.` : 'Everyone is at their own branch.'}</p> : (
                <ul className="divide-y divide-slate-100 -my-1">{groups.map((g) => { const t = g[0], [k, id] = t.to.split('|'), at = t.kind === 'help' ? branches.find((b) => b.b.id === t.to) : null, row = t.kind === 'help' ? null : (k === 'booth' ? booths : markets).find((x) => String(x.m.id) === id), p: Pt | null = at ? [at.x, at.y] : row?.at || null;
                  return (
                    <li key={`${t.kind}${t.to}`} className="py-3 flex gap-3">
                      <span className="mt-1.5 w-4 shrink-0 grid place-items-center h-3">{icon(t.kind === 'booth' ? 'booths' : t.kind === 'market' ? 'markets' : 'moves', true)}</span>
                      <div className="min-w-0 flex-1">
                        <button type="button" disabled={!p} onClick={() => { go(p); if (row) setPick({ kind: k as 'booth' | 'market', id }); else setPick({ kind: 'branch', id: t.to }); }} className="text-left text-sm font-semibold text-slate-800 enabled:hover:underline enabled:cursor-pointer">{t.kind === 'help' ? `Helping ${branchShort(t.name)}` : t.name}</button>
                        <ul className="mt-1 text-[13px] leading-5">{g.map((x) => <li key={x.s.id} className="py-0.5">
                          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 text-slate-700">{x.s.name}</span><span className="shrink-0 max-w-[50%] text-right text-slate-500"><span className="sr-only">from </span>{from(x.from)}</span></div>
                          {x.move && <div className="flex items-baseline justify-between gap-3 text-xs text-slate-500"><span>{rangeLong(x.move.start, x.move.end)}</span></div>}
                        </li>)}</ul>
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
    </div>
  );
};

type Box = [number, number, number, number];
const cut = (t: string) => (t.length > 26 ? `${t.slice(0, 25).trimEnd()}…` : t);
const NONE: never[] = [];
const around = (x: number, y: number, w: number, h: number): Box => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
/** where a zone name is tried: the middle first, then further out */
const RING: Pt[] = [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [1, -1], [-1, 1], [0, -2], [0, 2], [-2, 0], [2, 0]];
const SIDES: Pt[] = [[0, 1], [1, 0], [-1, 0], [0, -1]];
/** Branches almost on top of each other are moved a little apart. */
function spread<T extends { x: number; y: number }>(list: T[], gap: number): T[] {
  const out = list.map((p) => ({ ...p }));
  for (let r = 0; r < 6; r++) for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j]; let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy); if (d >= gap) continue;
    if (d < 0.5) { dx = 1; dy = 0; } else { dx /= d; dy /= d; } const m = (gap - d) / 2; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m;
  }
  return out;
}

/** From a to b while the zoom goes from k0 to k1, evenly: nothing changes size in one step. */
const grow = (k: number, k0: number, k1: number, a: number, b: number) => a + (b - a) * Math.min(1, Math.max(0, Math.log(k / k0) / Math.log(k1 / k0)));
/** The circle of a branch */
const radius = (k: number) => grow(k, 0.012, 0.055, 7, 12);

/** Where the circles of the branches are drawn at a zoom (pixels from the corner of the map units): the box of a branch points at the same place. */
const drawn = <T extends { x: number; y: number }>(branches: T[], k: number): T[] => spread(branches.map((b) => ({ ...b, x: b.x * k, y: -b.y * k * YK })), radius(k) * 2 + 0.6);

/** The circle of the clicked branch, larger than the others. */
const pickedR = (k: number) => radius(k) + 6;

/** The side of its marker where a name stands (number in SIDES), kept from one placing to the next so a name does not go around its marker. */
type Side = { t: string; side: number; w: number; h: number; /** a second line: the code of a branch */ code?: string };
/** Markers and names. The names are placed for the calm zoom, not for each frame: while the map is moved or zoomed they stay at the same side of their marker. */
const Places = React.memo<{
  k: number; calm: number; branches: Array<{ b: Roster['branches'][number]; x: number; y: number; c: ReturnType<Roster['cover']> }>; markets: Array<{ m: RmMapMarket; at: Pt | null; on: boolean }>; booths: Array<{ m: RmMapBooth; at: Pt | null }>;
  zones: Array<{ i: number; name: string; at: Pt }>; statusOf: Map<string, LoadStatus>; rest: boolean; still: boolean; /** its circle is on top, with a ring */ picked: string; onPick: (p: Pick) => void;
}>(({ k, calm, branches, markets, booths, zones, statusOf, rest, still, picked, onPick }) => {
  const px = (p: Pt, z = k): { x: number; y: number } => ({ x: p[0] * z, y: -p[1] * z * YK }), R = radius(k);
  const spots = drawn(branches, k), last = useRef<{ side: Map<string, Side>; ring: Map<number, number> }>({ side: new Map(), ring: new Map() });
  // names keep clear of the markers and of each other; a name without room is shown after zooming in
  const names = useMemo(() => {
    const r0 = radius(calm), full = calm > 0.11, was = last.current, side = new Map<string, Side>(), ring = new Map<number, number>();
    const at = drawn(branches, calm), bo = booths.flatMap((x) => (x.at ? [{ m: x.m, ...px(x.at, calm) }] : [])), mk = markets.flatMap((x) => (x.at ? [{ m: x.m, on: x.on, ...px(x.at, calm) }] : []));
    const taken: Box[] = [...at.map((p) => around(p.x, p.y, r0 * 2 + 2, r0 * 2 + 2)), ...bo.map((p) => around(p.x, p.y, 20, 20))], dots = mk.map((p) => around(p.x, p.y, 11, 11));
    const hits = (b: Box, l: Box[]) => l.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    const first = (n: number, all: number) => { const l = Array.from({ length: all }, (_, i) => i); return n >= 0 ? [n, ...l.filter((i) => i !== n)] : l; };
    // a branch: always below its circle, the name above the code. First the codes of all, then each name that has room; the code alone stands closer to the circle.
    const under = (p: { x: number; y: number }, t: string, h: number) => { const w = t.length * 11 * 0.57 + 4; return { w, h, box: around(p.x, p.y + r0 + 2 + h / 2, w, h) }; };
    const codes = new Map<string, Box>();
    if (calm > 0.026) at.forEach((p) => { const u = under(p, branchCode(p.b.id), 12); if (hits(u.box, taken)) return; taken.push(u.box); codes.set(p.b.id, u.box); side.set(`branch${p.b.id}`, { t: '', side: 0, w: u.w, h: u.h, code: branchCode(p.b.id) }); });
    zones.forEach((n) => {
      const p = px(n.at, calm), u = Math.max(18, 700 * calm), w = n.name.length * 12.5 * 0.6 + 4;
      for (const c of [true, false]) for (const i of first(was.ring.get(n.i) ?? -1, RING.length)) { const [a, b] = RING[i], box = around(p.x + a * u, p.y + b * u, w, 15); if (!hits(box, taken) && !(c && hits(box, dots))) { taken.push(box); ring.set(n.i, i); return; } }
    });
    const name = (id: string, t: string, x: number, y: number, size: number, r: number, clear = true) => {
      const w = t.length * size * 0.57 + 4, h = size * 1.15;
      for (const i of first(was.side.get(id)?.side ?? -1, SIDES.length)) { const [a, b] = SIDES[i], box = around(x + a * (w / 2 + r + 2), y + b * (h / 2 + r + 1), w, h); if (!hits(box, taken) && !(clear && hits(box, dots))) { taken.push(box); side.set(id, { t, side: i, w, h }); return; } }
    };
    if (calm > 0.026) at.forEach((p) => {
      const t = branchShort(p.b.name), own = codes.get(p.b.id), u = under(p, t, 24), others = own ? taken.filter((o) => o !== own) : taken; if (!t || hits(u.box, others)) return;
      if (own) taken.splice(taken.indexOf(own), 1); taken.push(u.box); side.set(`branch${p.b.id}`, { t, side: 0, w: u.w, h: u.h, code: branchCode(p.b.id) });
    });
    bo.forEach((p) => name(`booth${p.m.id}`, cut(p.m.name), p.x, p.y, 11.5, 10));
    mk.forEach((p) => { if (p.on || full) name(`market${p.m.id}`, cut(p.m.name), p.x, p.y, 11, 7); });
    last.current = { side, ring };
    return { side, ring, was };
  }, [calm, branches, markets, booths, zones]);                    // eslint-disable-line react-hooks/exhaustive-deps
  const bo = booths.flatMap((x) => (x.at ? [{ m: x.m, ...px(x.at) }] : [])), mk = markets.flatMap((x) => (x.at ? [{ m: x.m, on: x.on, ...px(x.at) }] : []));
  const line = { textAnchor: 'middle' as const, fontWeight: 600, stroke: '#fff', strokeWidth: 3.5, strokeLinejoin: 'round' as const, paintOrder: 'stroke' };
  // a name that leaves fades away, a new one fades in
  const txt = (id: string, r: number, fill: string, size = 11.5) => {
    const now = names.side.get(id), old = names.was.side.get(id), l = now || old; if (!l) return null;
    const [a, b] = SIDES[l.side], same = !!now && !!old && now.t === old.t && now.side === old.side;
    return <text key={`${l.t}${l.side}`} className={now ? (same ? undefined : 'map-name') : 'map-gone'} data-off={now ? undefined : ''} x={a * (l.w / 2 + r + 2)} y={b * (l.h / 2 + r + 1) + size * 0.36} fontSize={size} fill={fill} {...line}>{l.t}</text>;
  };
  const below = (id: string) => {
    const now = names.side.get(id), old = names.was.side.get(id), l = now || old; if (!l) return null;
    return <text key={l.t || 'code'} className={now ? (old && now.t === old.t ? undefined : 'map-name') : 'map-gone'} data-branch-name={now ? '' : undefined} data-off={now ? undefined : ''} y={R + 12} fontSize={11} fill="#2b3a4a" {...line}>{l.t && <tspan x={0}>{l.t}</tspan>}<tspan x={0} dy={l.t ? 12 : 0}>{l.code}</tspan></text>;
  };
  const mark = (p: Pick, label: string, x: number, y: number, body: React.ReactNode) => (
    <g key={`${p.kind}${p.id}`} transform={`translate(${x} ${y})`} role="button" tabIndex={still ? -1 : 0} aria-label={label} className={still ? 'pointer-events-none' : 'cursor-pointer outline-none [&:focus-visible>.ring]:opacity-100'}
      onClick={(e) => { e.stopPropagation(); onPick(p); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p); } }}>{body}</g>);
  return (
    <>
      <g className="pointer-events-none">{zones.map((n) => { const i = names.ring.get(n.i); if (i == null) return null; const p = px(n.at), u = Math.max(18, 700 * k); return <text key={`${n.i}|${i}`} className={names.was.ring.get(n.i) === i ? undefined : 'map-name'} x={p.x + RING[i][0] * u} y={p.y + RING[i][1] * u + 4.5} fontSize={12.5} fill={C.lead} {...line}>{n.name}</text>; })}</g>
      {/* the names of the branches are below the markets, so a name never hides a market or takes its click */}
      {spots.map((p) => picked !== `branch${p.b.id}` && <g key={p.b.id} transform={`translate(${p.x} ${p.y})`} data-names-of={p.b.id} aria-hidden className={still ? 'pointer-events-none' : 'cursor-pointer'} onClick={(e) => { e.stopPropagation(); onPick({ kind: 'branch', id: p.b.id }); }}>{below(`branch${p.b.id}`)}</g>)}
      {mk.map((p) => { const r = p.on ? 6.5 : grow(k, 0.045, 0.12, 3, 5); return mark({ kind: 'market', id: String(p.m.id) }, `Market ${p.m.name}`, p.x, p.y, <><circle r={grow(k, 0.03, 0.055, 7, 12)} fill="transparent" /><rect x={-r} y={-r} width={r * 2} height={r * 2} rx={r / 2.4} fill={C.market} stroke="#fff" strokeWidth={p.on ? 2 : 1.2} />{picked !== `market${p.m.id}` && txt(`market${p.m.id}`, 7, '#3c6373', 11)}</>); })}
      {[...spots].sort((a, b) => Number(picked === `branch${a.b.id}`) - Number(picked === `branch${b.b.id}`)).map((p) => { const s = statusOf.get(p.b.id) || 'none', tone = coverOf(p.c, rest);
        return mark({ kind: 'branch', id: p.b.id }, `Branch ${branchLabel(p.b.name, p.b.id)}, ${STATUS[s].label}, ${p.c.here} of ${p.c.total} staff at the branch`, p.x, p.y, <><circle className={`ring ${picked === `branch${p.b.id}` ? '' : 'opacity-0'}`} r={R + 5} fill="none" stroke={tone.ink} strokeWidth={3} strokeOpacity={0.35} /><circle r={R + 1.6} fill="#0f2a3d" fillOpacity={0.28} /><circle r={R} data-cover={tone.label} fill={tone.bg} stroke="#fff" strokeWidth={grow(k, 0.012, 0.03, 1.4, 2)} /><text y={R * 0.36} textAnchor="middle" fontSize={8.5 + (R - 7) * 0.7} fontWeight={700} fill={tone.ink}>{rest ? p.c.total : p.c.here}</text></>); })}
      {bo.map((p) => mark({ kind: 'booth', id: String(p.m.id) }, `Booth ${p.m.name}`, p.x, p.y, <><circle r={14} fill="transparent" /><rect x={-6.5} y={-6.5} width={13} height={13} rx={2} transform="rotate(45)" fill={C.booth} stroke="#fff" strokeWidth={2} />{picked !== `booth${p.m.id}` && txt(`booth${p.m.id}`, 10, '#5d478f')}</>))}
    </>
  );
});
Places.displayName = 'Places';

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

/** Where the box stands: { x, y } of its top left corner. A marker that leaves the map takes its box along. */
function boxSpot(at: { x: number; y: number; w: number; h: number; area?: Box } | null, size: { w: number; h: number } | null, gap: number, keep = ''): { x: number; y: number; max: number; side: string } {
  if (!at || !size) return { x: 12, y: 12, max: at ? at.h - 24 : 400, side: 'corner' };
  const pad = 8, { x, y, w, h } = at, up = y - gap - pad, down = h - y - gap - pad, off = (v: number, m: number) => (v < 0 ? v : v > m ? v - m : 0);
  const mid = Math.min(Math.max(x - size.w / 2, pad), w - size.w - pad) + off(x, w);
  const all = h - pad * 2, high = Math.min(size.h, all), top = Math.min(Math.max(y - high / 2, pad), h - high - pad) + off(y, h);
  const ways = [{ x: mid, y: y - gap - size.h, max: up, side: 'above', ok: size.h <= up }, { x: mid, y: y + gap, max: down, side: 'below', ok: size.h <= down },
    { x: x + gap, y: top, max: all, side: 'right', ok: w - x - gap - pad >= size.w }, { x: x - gap - size.w, y: top, max: all, side: 'left', ok: x - gap - pad >= size.w }].filter((c) => c.ok);
  // the side stays while the map moves; at first it is the one that leaves the area of the branch in view: above when that hides little of it
  const a = at.area && [Math.max(at.area[0], 0), Math.max(at.area[1], 0), Math.min(at.area[2], w), Math.min(at.area[3], h)];
  const hides = (c: { x: number; y: number }) => (a && a[2] > a[0] && a[3] > a[1] ? (Math.max(0, Math.min(a[2], c.x + size.w) - Math.max(a[0], c.x)) * Math.max(0, Math.min(a[3], c.y + high) - Math.max(a[1], c.y))) / ((a[2] - a[0]) * (a[3] - a[1])) : 0);
  const way = ways.find((c) => c.side === keep) || ways.find((c) => c.side === 'above' && hides(c) <= 0.35) || [...ways].sort((p, q) => hides(p) - hides(q))[0];
  if (way) return way;
  return up >= down ? { x: mid, y: pad + off(y, h), max: Math.max(up, 120), side: 'above' } : { x: mid, y: y + gap, max: Math.max(down, 120), side: 'below' };
}

/** Everyone of the branch in one list, with what they do that day beside the name. */
const StaffList: React.FC<{ roster: Roster; groups: TaskGroup[] }> = ({ roster, groups }) => {
  if (!groups.length) return <p className="text-[13px] text-slate-500">No staff here.</p>;
  const does = (g: TaskGroup, x: TaskGroup['people'][number]) => [g.kind === 'here' ? (g.label === 'At the branch' ? 'At branch' : 'No task') : g.kind === 'help' ? `Helps ${branchShort(roster.branchById.get(x.branch)?.name || x.branch)}` : g.name || g.label, g.hours, x.note].filter(Boolean).join(', ');
  return (
    <ul className="flex flex-col text-[13px] leading-5 divide-y divide-slate-900/[0.06]">{groups.flatMap((g) => [...g.people].sort((x, y) => x.s.name.localeCompare(y.s.name)).map((x) => (
      <li key={x.s.id} className="flex items-baseline justify-between gap-3 py-1"><span className="min-w-0 text-slate-800">{x.s.name}</span><span className="max-w-[52%] shrink-0 text-right text-xs leading-5 text-slate-600">{does(g, x)}</span></li>)))}</ul>
  );
};

const PickCard: React.FC<{ pick: Pick; status?: LoadStatus; kpi?: BranchKpi; kpiMonth: string; item?: { name: string; count: number; rank: number; of: number }; roster: Roster; day: string; data: RmMapData; trips: Trip[]; lead: (branchId: string) => string; /** the marker on the screen, and the size of the map */ at: { x: number; y: number; w: number; h: number; area?: Box } | null; canEdit: boolean; onClose: () => void; /** the map has to move down by px, so the whole box fits */ onRoom: (px: number) => void; onFix: (kind: PlaceKind, row: RmMapMarket | RmMapBooth) => void }> = ({ pick, status, kpi, kpiMonth, item, roster, day, data, trips, lead, at, canEdit, onClose, onRoom, onFix }) => {
  const b = pick.kind === 'branch' ? roster.branchById.get(pick.id) : null, row = pick.kind === 'market' ? data.markets.find((m) => String(m.id) === pick.id) : pick.kind === 'booth' ? data.booths.find((m) => String(m.id) === pick.id) : null;
  const tasks = useMemo(() => (b ? tasksOn(roster, [b.id], day) : []), [roster, b, day]);
  // the box stands above its marker, below it when there is no room, else beside it, and moves with the map
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const read = () => setSize((s) => (s && s.w === el.offsetWidth && s.h === el.scrollHeight ? s : { w: el.offsetWidth, h: el.scrollHeight }));
    read(); const o = new ResizeObserver(read); o.observe(el); [...el.children].forEach((c) => o.observe(c)); return () => o.disconnect();
  }, [pick.kind, pick.id, day, open]);
  const gap = b ? 32 : 26, side = useRef(''), spot = boxSpot(at, size, gap, side.current), fitted = useRef(0);
  useEffect(() => { if (size && at) side.current = spot.side; });
  useEffect(() => {                                               // when it opens or its details make it taller: else the map is moved by hand only
    if (!size || !at || size.h <= fitted.current) return; fitted.current = size.h;
    if ((spot.side === 'above' || spot.side === 'below') && size.h > spot.max) onRoom(Math.min(size.h + gap + 8, at.h - 24) - at.y);
  });
  if (!b && !row) return null;
  const going = trips.filter((t) => t.to === `${pick.kind}|${pick.id}`), lat = b?.lat ?? row?.lat, lng = b?.lng ?? row?.lng;
  const bo = pick.kind === 'booth' ? (row as RmMapBooth) : null, mk = pick.kind === 'market' ? (row as RmMapMarket) : null, l = 'flex-1 h-9 inline-flex items-center justify-center rounded-full px-3 text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer';
  const flat = spot.side === 'above' || spot.side === 'below', near = at && size && (flat ? at.x > 34 && at.x < at.w - 34 : at.y > spot.y + 24 && at.y < spot.y + Math.min(size.h, spot.max) - 24);
  const tail = near && spot.side !== 'corner' ? { ...(flat ? { width: 18, height: 9, left: at.x - 9, top: spot.side === 'above' ? at.y - gap : at.y + gap - 9 } : { width: 9, height: 18, top: at.y - 9, left: spot.side === 'left' ? at.x - gap : at.x + gap - 9 }),
    clipPath: `polygon(${({ above: '0 0,100% 0,50% 100%', below: '0 100%,100% 100%,50% 0', left: '0 0,0 100%,100% 50%', right: '100% 0,100% 100%,0 50%' } as Record<string, string>)[spot.side]})` } : null;
  return (
    <>
    <div ref={box} data-map-card className="map-pop map-glass absolute z-10 w-[min(290px,calc(100%-16px))] overflow-y-auto custom-scrollbar rounded-[22px] px-4 pt-3.5 pb-3.5 flex flex-col gap-2.5 select-text cursor-default" role="dialog" aria-label={b ? b.name : row!.name} data-side={spot.side} style={{ left: spot.x, top: spot.y, maxHeight: spot.max, transformOrigin: at && size ? `${at.x - spot.x}px ${at.y - spot.y}px` : undefined, visibility: size ? undefined : 'hidden' }}>
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><p className="text-sm font-semibold text-slate-800">{b ? branchLabel(b.name, b.id) : row!.name}</p>{status && <StatusTag s={status} />}</div>
        <p className="text-xs text-slate-500">{b ? (lead(b.id) ? `Zone-Lead ${lead(b.id)}` : 'No Zone-Lead') : bo ? `Booth, ${rangeLong(bo.start, bo.end)}${bo.hours ? `, ${bo.hours}` : ''}` : `Market${mk?.branch_id ? `, ${branchLabel(roster.branchById.get(mk.branch_id)?.name || mk.branch_id, mk.branch_id)}` : ''}`}</p></div>
        <button type="button" className="w-8 h-8 -mt-1 -mr-1.5 shrink-0 grid place-items-center rounded-full text-slate-600 cursor-pointer group" aria-label="Close" onClick={onClose}><span className="w-6 h-6 grid place-items-center rounded-full bg-slate-900/[0.07] group-hover:bg-slate-900/[0.12] transition-colors"><X className="w-3.5 h-3.5" /></span></button></div>
      {b && kpi && <p className="flex items-center justify-between gap-3 text-[13px] text-slate-600" title={`${Math.round(kpi.points).toLocaleString('en-US')} of ${kpi.target.toLocaleString('en-US')} points`}><span>KPI {kpiMonth}</span><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${LEVEL_CLS[kpi.rating] || ''}`}>{kpi.rating} {Math.round(kpi.pct)}%</span></p>}
      {b && item && <p className="flex items-center justify-between gap-3 text-[13px] text-slate-600"><span>{item.name}</span><span className="shrink-0 text-right"><span className="font-semibold text-slate-800">{num(item.count)}</span>{item.count > 0 && `, rank ${item.rank} of ${item.of}`}</span></p>}
      {b ? <StaffList roster={roster} groups={tasks} />
        : going.length ? <ul className="flex flex-col text-[13px] leading-5 divide-y divide-slate-900/[0.06]">{going.map((t) => <li key={t.s.id} className="flex items-baseline justify-between gap-3 py-1"><span className="min-w-0 text-slate-800">{t.s.name}</span><span className="max-w-[52%] shrink-0 text-right text-xs leading-5 text-slate-600">{branchShort(roster.branchById.get(t.from)?.name || '')}</span></li>)}</ul> : <p className="text-[13px] text-slate-500">No staff planned on this day.</p>}
      {row && <PlaceDetail kind={pick.kind as PlaceKind} id={pick.id} day={day} all={open} />}
      <div className="flex gap-2 pt-0.5">
        {row && <button type="button" aria-expanded={open} className={`${l} bg-[#23618b] text-white hover:bg-[#1d5277]`} onClick={() => setOpen(!open)}>{open ? 'Less details' : 'More details'}</button>}
        {lat != null && lng != null && <a className={`${l} bg-slate-900/[0.06] text-[#23618b] hover:bg-slate-900/10`} href={row?.link && /^https:\/\//.test(row.link) ? row.link : gmap(lat, lng)} target="_blank" rel="noreferrer">Google Maps</a>}
      </div>
      {row && open && canEdit && <button type="button" className="h-8 -my-1 text-[13px] font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => onFix(pick.kind as PlaceKind, row)}>Change location</button>}
    </div>
    {tail && <i aria-hidden data-tail="" className="map-pop absolute z-10 bg-white/90 pointer-events-none" style={tail} />}
    </>
  );
};
export default MapViewTab;
