/**
 * (25 Dec 2026, SQL 56) Market Map (OVERVIEW › Market Map), Admin HQ / Super Admin.
 * An Admin draws a market's area; every entry whose pin falls inside counts for that market. The figures are read when the
 * page is opened, so nothing runs while staff submit. Kept apart from the KHQR Refreshment Plan and the KPI points.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileSpreadsheet, Lock, Map as MapIcon, MapPin, PencilRuler, RefreshCw, Search, Undo2, X } from 'lucide-react';
import type { UserRole } from '../types';
import {
  PIN_KINDS, decidePins, fetchMapEntries, fetchMapEntry, fetchMapPins, fetchMarketMap, parseCorners, previewArea, saveArea,
  type AreaPreview, type EntryList, type LatLng, type MapEntry, type MapFilter, type MapMarket, type MapPins, type MarketMap, type PinKind, type PinSrc, type PinState,
} from '../services/marketMapService';
import { MarketMapCanvas, type MapFocus } from './MarketMapCanvas';
import { ClearFiltersButton, REVIEW_INPUT_CLS, REVIEW_SELECT_CLS } from './ClearFiltersButton';
import { Pager } from './Pager';
import { usePager } from '../utils/usePager';
import { latLngFromText, mapUrlOf, safeMapLink } from '../utils/mapLink';
import { addDaysYmd, todayPP } from '../utils/time';
import { dayLong } from '../utils/reportPeriods';
import { downloadXlsx, type XRow } from '../utils/xlsx';

type RangeId = 'month' | 'lastmonth' | 'all' | 'custom';
type Show = 'drawn' | 'todo' | 'all';
const card = 'bg-white rounded-2xl border border-slate-200 shadow-2xs text-[#002f49]';
const btn = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-[#002f49] shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-default';
const btnMain = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border bg-[#eaf4f2] hover:bg-[#d5eae6] text-[#1d5c55] border-[#c3e0da] shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-default';
const th = 'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap text-center';
const td = 'px-3 py-2.5 text-sm whitespace-nowrap text-center tabular-nums';
const num = (n: number) => n.toLocaleString();
const reached = (m: MapMarket) => (m.estimate ? Math.round((m.merchants / m.estimate) * 100) : null);
const plural = (n: number, one: string, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const CACHE_MS = 2 * 60 * 1000;
const cache = new Map<string, { at: number; d: MarketMap }>();   // kept while the portal is open; cleared by Refresh and every save

export const MarketMapTab: React.FC<{ role: UserRole; triggerToast?: (msg: string) => void }> = ({ role, triggerToast }) => {
  const allowed = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const [rangeId, setRangeId] = useState<RangeId>('month');
  const [custom, setCustom] = useState(() => ({ from: todayPP().slice(0, 8) + '01', to: todayPP() }));
  const [branch, setBranch] = useState('');
  const [kind, setKind] = useState<'' | PinKind>('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [data, setData] = useState<MarketMap | null>(null);
  const [pins, setPins] = useState<MapPins | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [view, setView] = useState<[number, number, number, number] | null>(null);
  const [entry, setEntry] = useState<{ e: MapEntry | null; state: PinState } | null>(null);
  const [list, setList] = useState<{ list: EntryList; market?: MapMarket } | null>(null);
  const [drawing, setDrawing] = useState<MapMarket | null>(null);
  const [exporting, setExporting] = useState(false);
  const [stamp, setStamp] = useState(0);

  const filter = useMemo<MapFilter>(() => {
    const t = todayPP(), first = t.slice(0, 8) + '01';
    const r = rangeId === 'month' ? { from: first, to: t } : rangeId === 'lastmonth' ? { from: addDaysYmd(first, -1).slice(0, 8) + '01', to: addDaysYmd(first, -1) }
      : rangeId === 'custom' ? (custom.from <= custom.to ? custom : { from: custom.to, to: custom.from }) : {};
    return { ...r, branch, kinds: kind ? [kind] : [] };
  }, [rangeId, custom, branch, kind]);

  const seq = useRef(0), pinSeq = useRef(0), placed = useRef(false), tableRef = useRef<HTMLDivElement | null>(null), focusKey = useRef(0);
  const go = useCallback((at: LatLng | LatLng[], zoom?: number) => setFocus({ at, zoom, key: ++focusKey.current }), []);
  const load = useCallback(async (fresh = false) => {
    if (!allowed) return;
    const key = JSON.stringify(filter), my = ++seq.current;
    if (fresh) cache.clear();
    const hit = cache.get(key);
    if (hit) { setData(hit.d); setError(''); setLoading(false); if (Date.now() - hit.at < CACHE_MS) return; } else setLoading(true);
    try {
      const d = await fetchMarketMap(filter);
      if (cache.size > 11) cache.clear();
      cache.set(key, { at: Date.now(), d });
      if (my !== seq.current) return;
      setData(d); setError('');
      const areas = d.markets.filter((m) => m.ring);
      if (!placed.current && areas.length) { placed.current = true; go(areas.flatMap((m) => m.ring as LatLng[])); }
    } catch (e: any) { if (my === seq.current) setError(String(e?.message || e)); } finally { if (my === seq.current) setLoading(false); }
  }, [allowed, filter, go]);
  useEffect(() => { void load(); }, [load]);

  // the pins on screen: asked again when the map is moved or a filter changes; the last request wins
  const drawingId = drawing?.id ?? null;
  useEffect(() => {
    if (!allowed || !view) return;
    const my = ++pinSeq.current;
    fetchMapPins(drawingId ? {} : filter, view).then((p) => { if (my === pinSeq.current) setPins(p); }, (e) => { if (my === pinSeq.current) setError(String(e?.message || e)); });
  }, [allowed, view, filter, stamp, drawingId]);

  const refresh = useCallback(() => { setEntry(null); setStamp((n) => n + 1); return load(true); }, [load]);
  const markets = data?.markets || [];
  const sel = markets.find((m) => m.id === picked) || null;
  const totals = useMemo(() => markets.reduce((t, m) => ({ merchants: t.merchants + m.merchants, tasks: t.tasks + m.tasks, near: t.near + m.near, check: t.check + m.check, drawn: t.drawn + (m.ring ? 1 : 0) }),
    { merchants: 0, tasks: 0, near: 0, check: 0, drawn: 0 }), [data]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return markets.filter((m) => (show === 'all' || (show === 'drawn') === !!m.ring) && (!q || `${m.name} ${m.name_kh || ''} ${m.tag} ${m.branch || ''} ${m.khan || ''}`.toLowerCase().includes(q)))
      .sort((a, b) => Number(!!b.ring) - Number(!!a.ring) || b.merchants - a.merchants || a.name.localeCompare(b.name));
  }, [data, search, show]);
  const pg = usePager(rows.length, [search, show]);

  const pick = useCallback((m: MapMarket) => { setPicked(m.id); if (m.ring) go(m.ring); else if (m.lat != null && m.lng != null) go([m.lat, m.lng], 16); }, [go]);
  const openPin = useCallback((src: PinSrc, id: number, state: PinState) => {
    setEntry({ e: null, state });
    fetchMapEntry(src, id).then((e) => setEntry({ e: { ...e, src, id }, state }), (e) => { setEntry(null); setError(String(e?.message || e)); });
  }, []);

  const rangeText = filter.from ? `${dayLong(filter.from)} to ${dayLong(filter.to as string)}` : 'All dates';
  const exportExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const all = await fetchMapEntries({ ...filter, list: 'in', limit: 20000 });
      const nameOf = new Map(markets.map((m) => [m.id, m.name])), what = `${rangeText} · ${data.branches.find((b) => b.id === branch)?.name || 'All branches'} · ${PIN_KINDS.find((k) => k.id === kind)?.label || 'All work types'}`;
      const head = (t: string): XRow[] => [{ s: 1, c: ['Market Map: ' + t] }, { c: [what] }, { c: ['Counted when the pin is inside the market area. A merchant (MID) counts once per market.'] }, { c: [] }];
      const a: XRow[] = [...head('Market Summary'), { s: 2, w: 15, c: ['No.', 'Market', 'Tag', 'Type', 'Khan', 'Branch', ...['Merchants', 'Tasks', 'KHQR', 'POS Terminal', 'Sound Box', 'Merchant Visit', 'Estimated Merchants', 'Near Market', 'To Check'].map((t) => ({ t, s: 16 }))] }];
      rows.filter((m) => m.ring).forEach((m, i) => a.push({ s: 12, w: 15, c: [{ n: i + 1, s: 20 }, m.name, m.tag, m.type, m.khan || '—', m.branch || '—', ...[m.merchants, m.tasks, m.khqr, m.pos, m.sb, m.visit].map((n) => ({ n })), m.estimate == null ? '—' : { n: m.estimate }, { n: m.near }, { n: m.check }] }));
      const b: XRow[] = [...head('Entries'), { s: 2, w: 13, c: ['No.', 'Market', 'Date', 'Record ID', 'Type', 'Work', 'Merchant Name', 'MID', 'Tag', 'Staff ID', 'Staff', 'Branch', 'Location'] }];
      all.rows.forEach((r, i) => b.push({ s: 12, w: 13, c: [{ n: i + 1, s: 20 }, nameOf.get(r.market_id) || '', when(r.at), r.record_id || '', PIN_KINDS.find((k) => k.id === r.kind)?.label || r.kind, r.work, r.merchant || '', r.mid || '', r.tag || '', r.staff_id || '', r.staff || '', r.branch || '', `${r.lat.toFixed(6)}, ${r.lng.toFixed(6)}`] }));
      downloadXlsx(`Market_Map_${filter.from ? `${dayLong(filter.from)}_to_${dayLong(filter.to as string)}` : `All_${dayLong(todayPP())}`}.xlsx`, [
        { name: 'Market Summary', rows: a, widths: [6, 28, 16, 12, 16, 24, 11, 9, 9, 12, 11, 13, 13, 11, 10], freeze: 5, filter: true, filterRow: 5 },
        { name: 'Entries', rows: b, widths: [7, 26, 18, 20, 14, 24, 28, 18, 16, 10, 24, 24, 24], freeze: 5, filter: true, filterRow: 5 }]);
      triggerToast?.(all.total > all.rows.length ? `Excel downloaded with the latest ${num(all.rows.length)} of ${num(all.total)} entries. Choose fewer dates for the rest.` : 'Excel downloaded.');
    } catch (e: any) { setError(String(e?.message || e)); } finally { setExporting(false); }
  };

  if (!allowed) return (
    <div className={`${card} p-8 flex flex-col items-center text-center gap-3`}><Lock className="w-8 h-8" aria-hidden="true" /><h2 className="text-lg font-semibold">Market Map</h2><p className="text-sm text-slate-500">Only Admin HQ and Super Admin can open the Market Map.</p></div>);

  if (drawing) return <AreaEditor key={drawing.id} market={drawing} markets={markets} pins={pins} onView={setView} onClose={() => { setDrawing(null); setPicked(drawing.id); }}
    onSaved={(msg) => { setDrawing(null); setPicked(drawing.id); triggerToast?.(msg); void refresh(); }} />;

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-3xl p-6 sm:p-8 border shadow-sm bg-slate-100 border-slate-200/90 text-slate-900 flex flex-col lg:flex-row lg:items-center justify-between gap-5" aria-label="Market Map header">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight flex items-center gap-3 leading-tight"><MapIcon className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 text-[#002F4A]" aria-hidden="true" />Market Map</h1>
          <p className="text-sm sm:text-base text-slate-600">Work counts for a market when its pin falls inside the market area.</p>
        </div>
        <div className="flex items-center flex-wrap gap-2.5">
          <button type="button" className={btn} onClick={() => void refresh()} disabled={loading}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />{loading ? 'Loading…' : 'Refresh'}</button>
          <button type="button" className={btn} onClick={() => void exportExcel()} disabled={!data || exporting}><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />{exporting ? 'Preparing…' : 'Download Excel'}</button>
          {!!data && totals.drawn < markets.length && <button type="button" className={btnMain} onClick={() => { setShow('todo'); tableRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}><PencilRuler className="w-3.5 h-3.5" aria-hidden="true" />Draw market area</button>}
        </div>
      </section>

      {error && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 text-amber-900 p-3.5 flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />{error}</span><button type="button" className={btn} onClick={() => { setError(''); void refresh(); }}>Try again</button></div>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3" aria-busy={loading}>
        {([['Merchants in markets', num(totals.merchants), 'Each MID once per market'], ['Tasks in markets', num(totals.tasks), `of ${num(data?.pins || 0)} with a pin`],
          ['Near market', num(totals.near), 'Within 25 m, not counted', 'near'], ['To check', num(totals.check), 'Tag and pin disagree', 'check'],
          ['Market areas drawn', `${totals.drawn} of ${markets.length}`, totals.drawn < markets.length ? `${plural(markets.length - totals.drawn, 'market')} still to draw` : 'All drawn']] as Array<[string, string, string, EntryList?]>).map(([label, v, sub, open]) => (
          <div key={label} className={`${card} p-4 flex flex-col gap-1`}>
            <span className="text-xs font-semibold text-slate-600">{label}</span>
            {data ? <span className="text-2xl font-semibold tabular-nums">{v}</span> : <span className="h-8 w-16 rounded-md bg-slate-200/70 animate-pulse" />}
            <span className="text-xs text-slate-500 flex justify-between gap-2">{sub}{open && v !== '0' && <button type="button" className="font-semibold text-[#17558a] underline underline-offset-2 cursor-pointer" onClick={() => setList({ list: open })}>Review</button>}</span>
          </div>))}
      </div>

      <div className={`${card} px-3 py-2 flex flex-wrap items-center gap-2`}>
        <select aria-label="Dates" className={REVIEW_SELECT_CLS} value={rangeId} onChange={(e) => setRangeId(e.target.value as RangeId)}>
          <option value="month">This month</option><option value="lastmonth">Last month</option><option value="all">All dates</option><option value="custom">Choose dates</option></select>
        {rangeId === 'custom' && (['from', 'to'] as const).map((k) => <input key={k} type="date" aria-label={k === 'from' ? 'From' : 'To'} className={REVIEW_SELECT_CLS} value={custom[k]} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, [k]: e.target.value }))} />)}
        <select aria-label="Branch" className={`${REVIEW_SELECT_CLS} max-w-[210px]`} value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">All branches</option>{(data?.branches || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <select aria-label="Work type" className={REVIEW_SELECT_CLS} value={kind} onChange={(e) => setKind(e.target.value as '' | PinKind)}><option value="">All work types</option>{PIN_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
        <select aria-label="Market areas" className={REVIEW_SELECT_CLS} value={show} onChange={(e) => setShow(e.target.value as Show)}><option value="all">All markets</option><option value="drawn">Area drawn</option><option value="todo">Area not drawn</option></select>
        <label className="relative flex-1 min-w-[200px] max-w-sm"><Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search market, tag, branch or khan" aria-label="Search markets" className={REVIEW_INPUT_CLS} /></label>
        <ClearFiltersButton compact active={!!(search || branch || kind || show !== 'all' || rangeId !== 'month')} onClear={() => { setSearch(''); setBranch(''); setKind(''); setShow('all'); setRangeId('month'); }} />
      </div>

      <div className="grid xl:grid-cols-[1fr_360px] gap-4">
        <div className={`${card} overflow-hidden flex flex-col`}>
          <div className="relative h-[420px] sm:h-[560px]">
            <MarketMapCanvas markets={markets} pins={pins} selected={picked} focus={focus} onSelect={setPicked} onPin={openPin} onView={setView} />
            {entry && <PinCard entry={entry} markets={markets} onClose={() => setEntry(null)} />}
          </div>
          <Legend groups={!!pins?.groups} />
        </div>
        <div className={`${card} p-5 flex flex-col gap-3`}>
          {!sel ? <div className="m-auto text-center text-sm text-slate-500 flex flex-col items-center gap-2 py-8"><MapPin className="w-7 h-7" aria-hidden="true" /><span>Choose a market on the map or in the table to see its figures or draw its area.</span></div> : <>
            <div><h2 className="text-lg font-semibold">{sel.name}</h2><p className="text-sm text-slate-500">{[sel.branch, sel.khan].filter(Boolean).join(', ') || sel.tag}</p></div>
            {sel.ring ? <>
              <Figures c={sel} />
              <div className="border-t border-slate-200 pt-3 flex flex-col gap-2">
                <Line k="Estimated merchants" v={sel.estimate == null ? '—' : num(sel.estimate)} /><Line k="Reached" v={reached(sel) == null ? '—' : `${reached(sel)}%`} />
                {sel.same >= 10 && <Line k="Most entries on one point" v={num(sel.same)} />}
              </div>
              {(sel.near > 0 || sel.check > 0) && <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm p-3 flex flex-wrap gap-x-4 gap-y-1">
                {sel.near > 0 && <button type="button" className="underline underline-offset-2 cursor-pointer" onClick={() => setList({ list: 'near', market: sel })}>{num(sel.near)} near the edge</button>}
                {sel.check > 0 && <button type="button" className="underline underline-offset-2 cursor-pointer" onClick={() => setList({ list: 'check', market: sel })}>{num(sel.check)} to check</button>}</div>}
              <div className="flex gap-2"><button type="button" className={`${btnMain} flex-1`} onClick={() => setList({ list: 'in', market: sel })} disabled={!sel.tasks}>View entries</button><button type="button" className={`${btn} flex-1`} onClick={() => setDrawing(sel)}><PencilRuler className="w-3.5 h-3.5" aria-hidden="true" />Edit area</button></div>
              {sel.updated_at && <p className="text-xs text-slate-500">Area saved {when(sel.updated_at)}{sel.updated_by ? ` by ${sel.updated_by}` : ''}</p>}
            </> : <><p className="text-sm text-slate-600">This market has no area yet, so its work is not counted here.</p>
              <button type="button" className={btnMain} onClick={() => setDrawing(sel)}><PencilRuler className="w-3.5 h-3.5" aria-hidden="true" />Draw area</button></>}
          </>}
        </div>
      </div>

      <div ref={tableRef} className={`${card} overflow-hidden scroll-mt-24`}>
        <div className="overflow-x-auto"><table className="w-full">
          <thead className="sb-card-header-light"><tr>{['No.', 'Market', 'Branch', 'Merchants', 'Tasks', ...PIN_KINDS.map((k) => k.label), 'Estimated', 'Reached', 'Near', 'To check', 'Area'].map((h) => <th key={h} className={`${th} ${h === 'Market' || h === 'Branch' ? '!text-left' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice(pg.start, pg.drawEnd).map((m, i) => (
              <tr key={m.id} className={`border-t border-slate-100 ${m.id === picked ? 'bg-[#eef5fa]' : 'hover:bg-slate-50'}`}>
                <td className={td}>{pg.start + i + 1}</td>
                <td className={`${td} !text-left`}><button type="button" className="font-semibold hover:underline cursor-pointer text-left" onClick={() => { pick(m); document.querySelector('.mm-map')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}>{m.name}</button></td>
                <td className={`${td} !text-left`}>{m.branch || '—'}</td>
                {m.ring ? <><td className={`${td} font-semibold`}>{num(m.merchants)}</td><td className={td}>{num(m.tasks)}</td>{PIN_KINDS.map((k) => <td key={k.id} className={td}>{num(m[k.key])}</td>)}</> : Array.from({ length: 6 }, (_, k) => <td key={k} className={`${td} text-slate-400`}>—</td>)}
                <td className={td}>{m.estimate == null ? '—' : num(m.estimate)}</td><td className={td}>{m.ring && reached(m) != null ? `${reached(m)}%` : '—'}</td>
                <td className={td}>{m.ring ? num(m.near) : '—'}</td><td className={td}>{m.ring ? num(m.check) : '—'}</td>
                <td className={td}><button type="button" className="text-xs font-semibold text-[#17558a] underline underline-offset-2 cursor-pointer" onClick={() => setDrawing(m)}>{m.ring ? 'Edit' : 'Draw'}</button></td>
              </tr>))}
            {data && !rows.length && <tr><td colSpan={14} className="p-8 text-center text-sm text-slate-500">No market matches these filters.</td></tr>}
          </tbody></table></div>
        <Pager pg={pg} label="markets" />
      </div>
      {list && <EntriesDialog {...list} filter={filter} markets={markets} onClose={(changed) => { setList(null); if (changed) void refresh(); }} />}
    </div>
  );
};

const Line: React.FC<{ k: string; v: React.ReactNode }> = ({ k, v }) => <div className="flex justify-between gap-3 text-sm"><span className="text-slate-600">{k}</span><b className="font-semibold tabular-nums text-right">{v}</b></div>;

const Figures: React.FC<{ c: Pick<MapMarket, 'merchants' | 'tasks' | 'khqr' | 'pos' | 'sb' | 'visit'> }> = ({ c }) => {
  const top = Math.max(1, c.khqr, c.pos, c.sb, c.visit);
  return <>
    <div className="grid grid-cols-2 gap-2.5">{([['Merchants', c.merchants], ['Tasks', c.tasks]] as const).map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 px-3.5 py-2.5"><span className="text-xs text-slate-600">{k}</span><b className="block text-2xl font-semibold tabular-nums">{num(v)}</b></div>)}</div>
    {PIN_KINDS.map((k) => <div key={k.id}><Line k={k.label} v={num(c[k.key])} /><div className="h-1.5 rounded-full bg-slate-100 mt-1"><div className="h-1.5 rounded-full" style={{ width: `${(c[k.key] / top) * 100}%`, background: k.color }} /></div></div>)}
  </>;
};

const Shape: React.FC<{ kind: PinKind; fill: string; line?: string }> = ({ kind, fill, line = '#fff' }) => (
  <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" fill={fill} stroke={line} strokeWidth={line === '#fff' ? 0 : 2}>
    {kind === 'POS' ? <rect x="2.5" y="2.5" width="9" height="9" /> : kind === 'SB' ? <path d="M7 1.5L12.5 11.5H1.5Z" /> : kind === 'VISIT' ? <path d="M7 1L13 7L7 13L1 7Z" /> : <circle cx="7" cy="7" r="4.8" />}
  </svg>);
const Legend: React.FC<{ groups: boolean }> = ({ groups }) => (
  <div className="flex flex-wrap gap-x-5 gap-y-1.5 px-4 py-3 border-t border-slate-200 text-xs">
    {PIN_KINDS.map((k) => <span key={k.id} className="inline-flex items-center gap-1.5"><Shape kind={k.id} fill={k.color} />{k.label}</span>)}
    <span className="inline-flex items-center gap-1.5"><Shape kind="KHQR" fill="#fff" line="#c07d0a" />Near market</span>
    <span className="inline-flex items-center gap-1.5"><Shape kind="KHQR" fill="#17558a" line="#c07d0a" />To check</span>
    <span className="inline-flex items-center gap-1.5"><Shape kind="KHQR" fill="#94a3b8" />Outside</span>
    {groups && <span className="text-slate-500">Many pins here: zoom in to see each one.</span>}
  </div>);

const PinCard: React.FC<{ entry: { e: MapEntry | null; state: PinState }; markets: MapMarket[]; onClose: () => void }> = ({ entry: { e, state }, onClose }) => (
  <div className="absolute left-3 bottom-3 z-[500] w-[290px] max-w-[calc(100%-24px)] bg-white rounded-xl border border-slate-200 shadow-lg p-3.5 text-sm" role="status">
    <button type="button" aria-label="Close" className="absolute right-2 top-2 p-1 rounded-lg hover:bg-slate-100 cursor-pointer" onClick={onClose}><X className="w-4 h-4" aria-hidden="true" /></button>
    {!e ? <p className="text-slate-500">Loading…</p> : <div className="flex flex-col gap-1">
      <b className="font-semibold pr-6">{e.merchant || 'No merchant name'}</b>
      <span className="text-slate-600 tabular-nums">{e.mid || 'No MID'}</span>
      <span>{PIN_KINDS.find((k) => k.id === e.kind)?.label}, {e.work}</span>
      <span className="text-slate-600">{e.staff || '—'}{e.branch ? `, ${e.branch}` : ''}</span>
      <span className="text-slate-500 text-xs">{when(e.at)}{e.record_id ? ` · ${e.record_id}` : ''}</span>
      <span className="text-xs font-semibold text-amber-800">{state === 'near' ? 'Just outside a market, not counted' : state === 'chk' ? 'Its Tag names another market' : ''}</span>
      <a href={mapUrlOf(e)} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-[#17558a] underline underline-offset-2">Open in Google Maps</a>
    </div>}
  </div>);

/** The entries behind a figure; near / to-check ones can be answered, one by one or many at once. */
const EntriesDialog: React.FC<{ list: EntryList; market?: MapMarket; filter: MapFilter; markets: MapMarket[]; onClose: (changed: boolean) => void }> = ({ list, market, filter, markets, onClose }) => {
  const SIZE = 50;
  const [page, setPage] = useState(0);
  const [res, setRes] = useState<{ total: number; rows: MapEntry[] } | null>(null);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [last, setLast] = useState<Array<{ src: PinSrc; id: number }>>([]);   // the last answer, for Undo
  const changed = useRef(false);
  const seq = useRef(0);
  const nameOf = useMemo(() => new Map(markets.map((m) => [m.id, m.name])), [markets]);
  const load = useCallback(async () => {
    const my = ++seq.current;
    try { const r = await fetchMapEntries({ ...filter, list, market_id: market?.id, limit: SIZE, offset: page * SIZE });
      if (my !== seq.current) return;
      if (!r.rows.length && page > 0) setPage(Math.max(0, Math.ceil(r.total / SIZE) - 1)); else setRes(r);
    } catch (e: any) { if (my === seq.current) setErr(String(e?.message || e)); }
  }, [filter, list, market?.id, page]);
  useEffect(() => { void load(); }, [load]);
  const close = () => { if (!busy) onClose(changed.current); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  const key = (e: MapEntry) => `${e.src}:${e.id}`, rows = res?.rows || [], sel = rows.filter((r) => on.has(key(r))), ask = list !== 'in';
  const undo = async () => {
    setBusy(true); setErr('');
    try { await decidePins(last, 'undo'); setLast([]); } catch (e: any) { setErr(String(e?.message || e)); }
    await load(); setBusy(false);
  };
  const act = async (action: 'count' | 'leave', useTag = false) => {
    setBusy(true); setErr('');
    try {
      const by = new Map<number, MapEntry[]>();
      if (action === 'count') sel.forEach((r) => { const m = useTag ? r.tag_market : r.market_id; if (m) by.set(m, [...(by.get(m) || []), r]); }); else by.set(0, sel);
      for (const [m, items] of by) { await decidePins(items.map(({ src, id }) => ({ src, id })), action, m || undefined); changed.current = true; }
      setLast(sel.map(({ src, id }) => ({ src, id }))); setOn(new Set());
    } catch (e: any) { setErr(String(e?.message || e)); }
    await load(); setBusy(false);
  };
  const title = (list === 'in' ? 'Entries' : list === 'near' ? 'Near market' : 'To check') + (market ? `: ${market.name}` : '');
  const pages = Math.max(1, Math.ceil((res?.total || 0) / SIZE));
  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={close}>
      <div className="w-full sm:max-w-6xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white text-[#002f49] shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 p-5 pb-3"><div><h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-slate-500">{list === 'near' ? 'These pins are up to 25 m outside the area. Count the ones that belong to the market.' : list === 'check' ? 'The Tag names one market and the pin shows another place. Choose which is right.' : 'Every task counted for this market in the chosen dates.'}</p></div>
          <button type="button" aria-label="Close" onClick={close} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-5 h-5" aria-hidden="true" /></button></div>
        {err && <p role="alert" className="mx-5 mb-2 text-sm rounded-lg bg-amber-50 text-amber-900 border border-amber-200 px-3 py-2">{err}</p>}
        {ask && <div className="px-5 pb-3 flex flex-wrap items-center gap-2 text-sm"><span className="tabular-nums min-w-[80px]">{sel.length} selected</span>
          <button type="button" className={btnMain} disabled={!sel.length || busy} onClick={() => void act('count')}>{list === 'near' ? 'Count for the market' : 'Count for the market shown'}</button>
          {list === 'check' && <button type="button" className={btn} disabled={!sel.length || busy} onClick={() => void act('count', true)}>Count for the Tag's market</button>}
          <button type="button" className={btn} disabled={!sel.length || busy} onClick={() => void act('leave')}>{list === 'near' ? 'Leave out' : 'Follow the pin'}</button>
          {last.length > 0 && <button type="button" className={btn} disabled={busy} onClick={() => void undo()}><Undo2 className="w-3.5 h-3.5" aria-hidden="true" />Undo last ({last.length})</button>}</div>}
        <div className="overflow-auto border-t border-slate-200 flex-1 min-h-[160px]"><table className="w-full">
          <thead className="sb-card-header-light sticky top-0"><tr>
            {ask && <th className={th}><input type="checkbox" aria-label="Select all on this page" checked={rows.length > 0 && sel.length === rows.length} onChange={(e) => setOn(e.target.checked ? new Set(rows.map(key)) : new Set())} /></th>}
            {['No.', 'Date', 'Type', 'Merchant Name', 'MID', ...(ask || !market ? ['Market'] : []), 'Tag', 'Staff', 'Branch', 'Map'].map((h) => <th key={h} className={`${th} ${h === 'Merchant Name' || h === 'Staff' || h === 'Branch' ? '!text-left' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={key(r)} className="border-t border-slate-100">
            {ask && <td className={td}><input type="checkbox" aria-label={`Select ${r.record_id || r.id}`} checked={on.has(key(r))} onChange={() => setOn((s) => { const n = new Set(s); if (!n.delete(key(r))) n.add(key(r)); return n; })} /></td>}
            <td className={td}>{page * SIZE + i + 1}</td><td className={td}>{when(r.at)}<span className="block text-xs text-slate-500">{r.record_id}</span></td>
            <td className={td}>{PIN_KINDS.find((k) => k.id === r.kind)?.label}<span className="block text-xs text-slate-500">{r.work}</span></td>
            <td className={`${td} !text-left`}>{r.merchant || '—'}</td><td className={td}>{r.mid || '—'}</td>
            {(ask || !market) && <td className={td}>{nameOf.get(r.market_id) || '—'}</td>}<td className={td}>{r.tag || '—'}</td>
            <td className={`${td} !text-left`}>{r.staff || '—'}</td><td className={`${td} !text-left`}>{r.branch || '—'}</td>
            <td className={td}><a href={mapUrlOf(r)} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#17558a] underline underline-offset-2">Open</a></td></tr>)}
            {!rows.length && <tr><td colSpan={11} className="p-8 text-center text-sm text-slate-500">{res ? 'Nothing here for these dates.' : 'Loading…'}</td></tr>}</tbody></table></div>
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-slate-200 text-sm"><span className="tabular-nums">{num(res?.total || 0)} entries</span>
          <div className="flex items-center gap-2"><button type="button" className={btn} disabled={page <= 0} onClick={() => { setOn(new Set()); setPage(page - 1); }}>Previous</button><span className="tabular-nums">Page {page + 1} of {pages}</span><button type="button" className={btn} disabled={page + 1 >= pages} onClick={() => { setOn(new Set()); setPage(page + 1); }}>Next</button></div></div>
      </div>
    </div>);
};

/** Draw or change one market's area. The figures are asked again 0.4 s after the last change; nothing is saved before Save. */
const AreaEditor: React.FC<{ market: MapMarket; markets: MapMarket[]; pins: MapPins | null; onView: (v: [number, number, number, number]) => void; onClose: () => void; onSaved: (msg: string) => void }> = ({ market, markets, pins, onView, onClose, onSaved }) => {
  const [ring, setRing] = useState<LatLng[]>(market.ring || []);
  const [adding, setAdding] = useState(!market.ring);
  const [corner, setCorner] = useState<number | null>(null);
  const [past, setPast] = useState<Array<{ ring: LatLng[]; adding: boolean }>>([]);
  const [prev, setPrev] = useState<AreaPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);
  const [place, setPlace] = useState('');
  const [remove, setRemove] = useState(false);
  const [leave, setLeave] = useState(false);
  const key = useRef(0);
  const [focus, setFocus] = useState<MapFocus | null>(() => market.ring ? { at: market.ring, key: 0 } : market.lat != null && market.lng != null ? { at: [market.lat, market.lng], zoom: 16, key: 0 } : null);
  const change = (r: LatLng[], c: number | null, add = adding) => { if (r !== ring || add !== adding) { setPast((p) => [...p.slice(-59), { ring, adding }]); setRing(r); setAdding(add); } setCorner(c); };
  const undo = () => { const l = past[past.length - 1]; if (!l) return; setPast(past.slice(0, -1)); setRing(l.ring); setAdding(l.adding); setCorner(null); };
  const dirty = past.length > 0;

  const seq = useRef(0);
  useEffect(() => {
    const my = ++seq.current;
    setErr('');
    if (ring.length < 3 || adding) { setPrev(null); setChecking(false); return; }
    setChecking(true);
    const t = window.setTimeout(() => previewArea(market.id, ring).then((p) => { if (my === seq.current) { setPrev(p); setChecking(false); } }, (e) => { if (my === seq.current) { setPrev(null); setErr(String(e?.message || e)); setChecking(false); } }), 400);
    return () => window.clearTimeout(t);
  }, [ring, adding, market.id]);

  const save = async (r: LatLng[] | null) => {
    setBusy(true); setErr('');
    try { await saveArea(market.id, r, market.updated_at); onSaved(r ? `${market.name}: area saved.` : `${market.name}: area removed.`); } catch (e: any) { setErr(String(e?.message || e)); setBusy(false); }
  };
  const usePaste = () => {
    const r = parseCorners(paste || '');
    if (r.length < 3) { setErr('Paste at least 3 corners, one per line, as latitude, longitude.'); return; }
    change(r, null, false); setFocus({ at: r, key: ++key.current }); setPaste(null);
  };
  const find = () => { const p = latLngFromText(place); if (p) { setErr(''); setFocus({ at: [p.lat, p.lng], zoom: 18, key: ++key.current }); } else setErr('Paste coordinates such as 11.5694, 104.9211. A short Google Maps link does not contain them.'); };
  const link = safeMapLink(market.map_link);
  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-3xl p-6 border shadow-sm bg-slate-100 border-slate-200/90 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-slate-900" aria-label="Edit market area">
        <div><h1 className="text-2xl font-medium tracking-tight">{market.ring ? 'Edit area' : 'Draw area'}: {market.name}</h1>
          <p className="text-sm text-slate-600 mt-1">{adding ? ring.length < 3 ? 'Click around the edge of the market to place each corner.' : 'Click the green first corner, or Finish outline, when the edge is complete.' : 'Drag a corner to move it, or click a small dot to add one.'}</p></div>
        <div className="flex flex-wrap gap-2">
          {leave ? <><span className="self-center text-sm">Leave without saving?</span><button type="button" className={btn} onClick={() => setLeave(false)}>Keep drawing</button><button type="button" className={btn} onClick={onClose}>Leave</button></>
            : <><button type="button" className={btn} onClick={() => (dirty ? setLeave(true) : onClose())} disabled={busy}>Cancel</button>
              <button type="button" className={btnMain} disabled={busy || checking || !prev || !dirty} onClick={() => void save(ring)}>{busy ? 'Saving…' : 'Save area'}</button></>}
        </div>
      </section>
      <div className="grid xl:grid-cols-[1fr_360px] gap-4">
        <div className={`${card} overflow-hidden flex flex-col`}>
          <div className="flex flex-wrap items-center gap-2 p-3 border-b border-slate-200">
            {adding && <button type="button" className={btnMain} disabled={ring.length < 3} onClick={() => change(ring, null, false)}>Finish outline</button>}
            <button type="button" className={btn} disabled={!dirty} onClick={undo}><Undo2 className="w-3.5 h-3.5" aria-hidden="true" />Undo</button>
            <button type="button" className={btn} disabled={corner === null || (!adding && ring.length <= 3)} onClick={() => change(ring.filter((_, i) => i !== corner), null)}>Remove corner</button>
            <button type="button" className={btn} disabled={!ring.length} onClick={() => change([], null, true)}>Start again</button>
            <button type="button" className={btn} onClick={() => setPaste(paste === null ? '' : null)}>Paste coordinates</button>
            <form className="flex gap-2 ml-auto" onSubmit={(e) => { e.preventDefault(); find(); }}><input value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Go to coordinates" placeholder="Go to 11.5694, 104.9211" className={`${REVIEW_INPUT_CLS} !pl-3 !w-[200px]`} /><button type="submit" className={btn} disabled={!place.trim()}>Go</button></form>
          </div>
          {paste !== null && <div className="p-3 border-b border-slate-200 flex flex-col gap-2 text-sm"><label className="flex flex-col gap-1">One corner per line, as latitude, longitude. Corners copied from a Google My Maps KML file also work.
            <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} className="border border-slate-200 rounded-xl p-2.5 font-normal tabular-nums" placeholder={'11.56940, 104.92110\n11.56940, 104.92300\n11.56800, 104.92300'} /></label>
            <button type="button" className={`${btnMain} self-start`} onClick={usePaste}>Use these corners</button></div>}
          <div className="relative h-[460px] sm:h-[600px]"><MarketMapCanvas markets={markets} pins={pins} selected={null} focus={focus} onSelect={() => {}} onPin={() => {}} onView={onView} edit={{ marketId: market.id, ring, picked: corner, adding }} onRing={change} onFinish={() => change(ring, null, false)} /></div>
          <Legend groups={!!pins?.groups} />
        </div>
        <div className={`${card} p-5 flex flex-col gap-3`} aria-busy={checking}>
          <h2 className="text-lg font-semibold">Before you save</h2>
          {err && <p role="alert" className="text-sm rounded-xl bg-amber-50 text-amber-900 border border-amber-200 px-3 py-2">{err}</p>}
          {prev ? <div className={`flex flex-col gap-3 ${checking ? 'opacity-50' : ''}`}><p className="text-sm text-slate-500">All dates, all branches. Updates as you move the corners.</p><Figures c={prev} />
            <div className="border-t border-slate-200 pt-3 flex flex-col gap-2"><Line k="Size" v={prev.area_m2 >= 10000 ? `${(prev.area_m2 / 10000).toFixed(1)} hectares` : `${num(prev.area_m2)} m²`} /><Line k="Just outside the edge" v={num(prev.near)} /><Line k="Overlaps" v={prev.overlaps.length ? prev.overlaps.join(', ') : 'None'} /></div>
            {prev.overlaps.length > 0 && <Note>Where two areas overlap, the smaller market gets the pin.</Note>}
            {prev.check > 0 && <Note>{plural(prev.check, 'entry', 'entries')} inside {prev.check === 1 ? 'has' : 'have'} another market's Tag and will be listed under To check.</Note>}
            {prev.same >= 10 && <Note>One point holds {num(prev.same)} entries. Check that staff pinned the shops and not one fixed place.</Note>}
          </div> : <p className="text-sm text-slate-500">{checking ? 'Counting…' : 'The merchants and tasks inside will show here once the outline is finished.'}</p>}
          <p className="text-xs text-slate-500">The KHQR Refreshment Plan and KPI points do not change.</p>
          {link && <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-[#17558a] underline underline-offset-2">See this market in Google Maps</a>}
          {market.ring && (remove ? <div className="flex flex-wrap items-center gap-2 text-sm"><span>Remove this area? Its work will no longer count here.</span><button type="button" className={btn} onClick={() => setRemove(false)}>Keep</button><button type="button" className={btn} disabled={busy} onClick={() => void save(null)}>Remove area</button></div>
            : <button type="button" className="self-start text-sm text-slate-500 underline underline-offset-2 cursor-pointer" onClick={() => setRemove(true)}>Remove this area</button>)}
        </div>
      </div>
    </div>);
};
const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="text-sm rounded-xl bg-amber-50 text-amber-900 border border-amber-200 px-3 py-2">{children}</p>;
