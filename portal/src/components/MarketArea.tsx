/**
 * (25 Dec 2026, SQL 56) Market area by coordinates, inside the KHQR Refreshment Plan (no map in the portal):
 * the field in Edit Market, the KML upload for many markets, and the entries behind a figure.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Undo2, Upload, X } from 'lucide-react';
import {
  PIN_KINDS, decideEntries, fetchAreaEntries, previewArea, saveArea, type AreaEntry, type AreaMarket, type AreaPreview, type EntryList, type PinSrc,
} from '../services/marketAreaService';
import { cornersText, distanceKm, matchMarket, middle, overlaps, parseCorners, parseKml, type LatLng } from '../utils/marketArea';
import { mapUrlOf } from '../utils/mapLink';

export interface AreaStyles { isLight: boolean; inset: string; btn: string; btnPrimary: string; muted: string }
const num = (n: number) => n.toLocaleString();
const size = (m2: number) => (m2 >= 10000 ? `${(m2 / 10000).toFixed(1)} hectares` : `${num(m2)} m²`);
const FAR_KM = 5;
export const areaTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fromBranch = (m: AreaMarket, ring: LatLng[]) => (m.lat == null || m.lng == null ? null : distanceKm(middle(ring), [m.lat, m.lng]));
const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="text-xs rounded-lg border px-2.5 py-2 border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{children}</p>;

/** The outline as entered, north up: a wrong or swapped corner is easy to see without a map */
const Outline: React.FC<{ ring: LatLng[] }> = ({ ring }) => {
  const xs = ring.map((p) => p[1] * 109070), ys = ring.map((p) => -p[0] * 110600), x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, k = 84 / Math.max(w, h, 1), ox = (100 - w * k) / 2, oy = (100 - h * k) / 2;
  const at = ring.map((_, i) => [ox + (xs[i] - x0) * k, oy + (ys[i] - y0) * k]);
  return <svg viewBox="0 0 100 100" className="w-24 h-24 shrink-0 rounded-lg border border-slate-200 dark:border-white/10" role="img" aria-label="Outline of the area">
    <polygon points={at.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')} fill="#17558a" fillOpacity="0.14" stroke="#17558a" strokeWidth="1.8" strokeLinejoin="round" />
    {ring.length <= 40 && at.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="2.4" fill={i ? '#17558a' : '#c07d0a'} />)}</svg>;
};

export interface AreaDraft { ring: LatLng[] | null; changed: boolean; ok: boolean; was: string | null }
/** The coordinates field in Edit Market. Tells the window what would be saved, and whether it may be saved. */
export const AreaField: React.FC<AreaStyles & { market: AreaMarket; onDraft: (d: AreaDraft) => void }> = ({ market: opened, onDraft, inset, muted }) => {
  const [market] = useState(opened);   // as it was when the window opened: a change by another Admin meanwhile is refused, not overwritten
  const saved = useMemo(() => cornersText(market.ring), [market]);
  const [text, setText] = useState(saved);
  const [prev, setPrev] = useState<AreaPreview | null>(null);
  const [err, setErr] = useState('');
  const { ring, error } = useMemo(() => parseCorners(text), [text]);
  const changed = cornersText(ring) !== saved || !!error, empty = !text.trim();
  const tell = useRef(onDraft); tell.current = onDraft;
  const seq = useRef(0);
  useEffect(() => {
    const my = ++seq.current;
    setPrev(null); setErr('');
    tell.current({ ring: empty ? null : ring, changed, ok: !changed || empty, was: market.updated_at });
    if (empty || error) return;
    const t = window.setTimeout(() => previewArea(market.id, ring).then(
      (p) => { if (my === seq.current) { setPrev(p); tell.current({ ring, changed, ok: true, was: market.updated_at }); } },
      (e) => { if (my === seq.current) setErr(String(e?.message || e)); }), 400);
    return () => { window.clearTimeout(t); seq.current++; };
  }, [ring, error, changed, empty, market.id]);
  const km = ring.length > 2 ? fromBranch(market, ring) : null, [la, ln] = ring[0] || [];
  return (
    <div className="sm:col-span-2 flex flex-col gap-2">
      <label className="flex flex-col text-xs gap-1">Market area coordinates
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-invalid={!!(error || err)} placeholder={'11.569400, 104.921100\n11.569400, 104.923000\n11.568000, 104.923000'} className={`${inset} rounded-lg px-2.5 py-2 text-sm tabular-nums`} />
      </label>
      <p className={`text-xs ${muted}`}>One corner per line, as latitude, longitude, in order around the edge. In Google Maps, right-click a corner and click its coordinates to copy them.</p>
      {(error || err) && <div role="alert"><Note>{error || err}</Note></div>}
      {empty && market.ring && <Note>The saved area will be removed when you save. Its work will no longer count for this market.</Note>}
      {!empty && !error && !err && (prev ? (
        <div className={`${inset} rounded-xl p-3 flex flex-col sm:flex-row gap-3`} data-area-preview>
          <Outline ring={ring} />
          <div className="flex-1 flex flex-col gap-1 text-sm">
            <span><b className="font-semibold">{num(prev.merchants)}</b> merchants and <b className="font-semibold">{num(prev.tasks)}</b> tasks inside, all dates</span>
            <span className={`text-xs ${muted}`}>{PIN_KINDS.map((k) => `${k.label} ${num(prev[k.key])}`).join(', ')}</span>
            <span className="text-xs">{ring.length} corners, {size(prev.area_m2)}{km == null ? '' : `, ${km.toFixed(1)} km from ${market.branch || 'the branch'}`}</span>
            <span className="text-xs">{num(prev.near)} more within 25 m of the edge, not counted until confirmed</span>
            <a href={mapUrlOf({ lat: la, lng: ln })} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold underline underline-offset-2 self-start">Check the first corner in Google Maps</a>
          </div>
        </div>) : <p className={`text-xs ${muted}`}>Counting…</p>)}
      {prev && km != null && km > FAR_KM && <Note>This area is {km.toFixed(1)} km from {market.branch || 'its branch'}. Check that the coordinates belong to this market.</Note>}
      {prev && prev.overlaps.length > 0 && <Note>Overlaps {prev.overlaps.join(', ')}. In the shared part, the smaller market gets the pin.</Note>}
      {prev && prev.same >= 10 && <Note>One point holds {num(prev.same)} entries. Check that staff pinned the shops and not one fixed place.</Note>}
    </div>);
};

const Shell: React.FC<{ title: string; sub: string; isLight: boolean; onClose: () => void; children: React.ReactNode }> = ({ title, sub, isLight, onClose, children }) => {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`w-full sm:max-w-6xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden ${isLight ? 'bg-white text-[#002f49]' : 'bg-[#11141e] text-slate-100 border border-white/10'}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 p-5 pb-3"><div><h2 className="text-lg font-semibold">{title}</h2><p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{sub}</p></div>
          <button type="button" aria-label="Close" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X className="w-5 h-5" aria-hidden="true" /></button></div>
        {children}
      </div>
    </div>);
};
const th = 'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap text-center';
const td = 'px-3 py-2 text-sm text-center tabular-nums whitespace-nowrap';

interface Row { name: string; ring: LatLng[]; market: number; on: boolean; prev?: AreaPreview; err?: string; done?: boolean }
/** Many markets at once: a KML file from Google My Maps. Every shape is checked and shown; only ticked rows are saved. */
export const KmlUpload: React.FC<AreaStyles & { markets: AreaMarket[]; onClose: (saved: number) => void }> = ({ markets, onClose, isLight, inset, btn, btnPrimary, muted }) => {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = useRef(0), alive = useRef(true), input = useRef<HTMLInputElement | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const byId = useMemo(() => new Map(markets.map((m) => [m.id, m])), [markets]);
  const patch = (i: number, market: number, p: Partial<Row>) => setRows((l) => l && l.map((r, k) => (k === i && r.market === market ? { ...r, ...p } : r)));   // an answer for a market no longer chosen is ignored
  const check = async (i: number, ring: LatLng[], market: number) => {
    try { const prev = await previewArea(market, ring); const m = byId.get(market); patch(i, market, { prev, err: undefined, on: !m || (fromBranch(m, ring) || 0) <= FAR_KM }); } catch (e: any) { patch(i, market, { err: String(e?.message || e), on: false }); }
  };
  const read = async (f?: File) => {
    if (!f) return;
    setMsg(''); setRows(null);
    if (f.size > 5e6) { setMsg('This file is larger than 5 MB.'); return; }
    const k = parseKml(await f.text());
    if (k.error) { setMsg(k.error); return; }
    const list: Row[] = k.shapes.map((s) => ({ ...s, market: matchMarket(s.name, markets)?.id || 0, on: false }));
    setRows(list);
    if (k.skipped) setMsg(`${num(k.skipped)} ${k.skipped === 1 ? 'point or line was' : 'points or lines were'} left out: only closed shapes are used.`);
    const todo = list.map((r, i) => ({ r, i })).filter(({ r }) => r.market);
    await Promise.all([0, 1, 2, 3].map(async () => { for (let n = todo.shift(); n && alive.current; n = todo.shift()) await check(n.i, n.r.ring, n.r.market); }));
  };
  const choose = (i: number, market: number) => {
    setRows((l) => l && l.map((r, k) => (k === i ? { ...r, market, on: false, prev: undefined, err: undefined } : r)));
    if (market && rows) void check(i, rows[i].ring, market);
  };
  const twice = useMemo(() => { const n = new Map<number, number>(); (rows || []).forEach((r) => r.market && n.set(r.market, (n.get(r.market) || 0) + 1)); return n; }, [rows]);
  const ready = (r: Row) => !r.done && !!r.prev && twice.get(r.market) === 1;
  // overlaps with the other shapes of the file and with saved areas the file does not replace
  const clash = useMemo(() => (rows || []).map((r, i) => (r.ring.length < 3 ? [] : [
    ...(rows || []).filter((o, k) => k !== i && o.ring.length > 2 && overlaps(r.ring, o.ring)).map((o) => byId.get(o.market)?.name || o.name),
    ...markets.filter((m) => m.ring && m.id !== r.market && !twice.has(m.id) && overlaps(r.ring, m.ring)).map((m) => m.name)])), [rows, markets, twice, byId]);
  const picked = (rows || []).filter((r) => r.on && ready(r)), can = (rows || []).filter(ready);
  const save = async () => {
    if (!rows) return;
    setBusy(true);
    let n = 0, bad = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.on || !ready(r)) continue;
      try { await saveArea(r.market, r.ring, byId.get(r.market)?.updated_at || null); n++; saved.current++; patch(i, r.market, { done: true, on: false }); }
      catch (e: any) { bad++; patch(i, r.market, { err: String(e?.message || e), prev: undefined, on: false }); }
    }
    setBusy(false);
    if (!bad) onClose(saved.current); else setMsg(`${n} saved. ${bad} could not be saved: see the notes below.`);
  };
  const close = useCallback(() => { if (!busy) onClose(saved.current); }, [busy, onClose]);
  const waiting = (rows || []).filter((r) => r.market && !r.prev && !r.err).length, noMarket = (rows || []).filter((r) => !r.market).length;
  return (
    <Shell title="Upload market areas" sub="A KML file from Google My Maps, with one closed shape per market named like the market." isLight={isLight} onClose={close}>
      <input ref={input} type="file" accept=".kml,.kmz,application/vnd.google-earth.kml+xml" className="hidden" aria-label="KML file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      {msg && <div className="px-5 pb-3" role="alert"><Note>{msg}</Note></div>}
      {!rows ? <div className="px-5 pb-6 flex flex-col gap-4">
        <ol className="list-decimal pl-5 text-sm flex flex-col gap-1.5">
          <li>In Google My Maps, draw a line around each market and close it at the first corner.</li>
          <li>Name each shape like the market in the portal. The Tag also works.</li>
          <li>Open the menu of the map, choose Export to KML/KMZ, and tick "Export as KML instead of KMZ".</li>
          <li>Choose the file here and check the list before you save.</li></ol>
        <p className={`text-sm ${muted}`}>Put only market outlines in My Maps. Do not add merchant names, MIDs or phone numbers.</p>
        <button type="button" className={`${btnPrimary} self-start`} onClick={() => input.current?.click()}><Upload className="w-4 h-4" aria-hidden="true" />Choose KML file</button></div> : <>
        <div className="overflow-auto border-t border-slate-200 dark:border-white/10 flex-1 min-h-[180px]"><table className="w-full">
          <thead className={`${isLight ? 'sb-card-header-light' : 'sb-card-header-dark'} sticky top-0 z-10`}><tr>
            <th className={th}><input type="checkbox" aria-label="Select all" disabled={busy || !can.length} checked={can.length > 0 && picked.length === can.length} onChange={(e) => { const on = e.target.checked; setRows((l) => l && l.map((r) => (ready(r) ? { ...r, on } : r))); }} /></th>
            {['No.', 'Shape in the file', 'Market', 'Merchants', 'Tasks', 'Size', 'From branch', 'Note'].map((h) => <th key={h} className={`${th} ${/Shape|Note/.test(h) ? '!text-left' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => {
            const m = byId.get(r.market), km = m ? fromBranch(m, r.ring) : null, warn = !r.done && (!m || !!r.err || (twice.get(r.market) || 0) > 1 || clash[i].length > 0 || (km || 0) > FAR_KM);
            const note = r.done ? 'Saved' : !m ? 'Choose the market' : r.err || ((twice.get(r.market) || 0) > 1 ? 'Two shapes for this market. Keep one.' : !r.prev ? 'Counting…'
              : [m.ring ? 'Replaces the saved area' : 'New area', clash[i].length ? `Overlaps ${clash[i].slice(0, 3).join(', ')}${clash[i].length > 3 ? ` and ${clash[i].length - 3} more` : ''}` : '', (km || 0) > FAR_KM ? 'Far from the branch' : ''].filter(Boolean).join('. '));
            return <tr key={i} className="border-t border-slate-100 dark:border-white/5">
              <td className={td}><input type="checkbox" aria-label={`Select ${r.name}`} disabled={busy || !ready(r)} checked={r.on && ready(r)} onChange={(e) => setRows((l) => l && l.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /></td>
              <td className={td}>{i + 1}</td><td className={`${td} !text-left`}>{r.name}</td>
              <td className={td}><select aria-label={`Market for ${r.name}`} value={r.market} disabled={busy || r.done} onChange={(e) => choose(i, Number(e.target.value))} className={`${inset} rounded-lg px-2 py-1.5 text-sm max-w-[230px]`}>
                <option value={0}>Not in the list</option>{markets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
              <td className={`${td} font-semibold`}>{r.prev ? num(r.prev.merchants) : '—'}</td><td className={td}>{r.prev ? num(r.prev.tasks) : '—'}</td>
              <td className={td}>{r.prev ? size(r.prev.area_m2) : '—'}</td><td className={td}>{km == null ? '—' : `${km.toFixed(1)} km`}</td>
              <td className={`${td} !text-left !whitespace-normal min-w-[220px] ${warn ? 'text-amber-800 dark:text-amber-300' : ''}`}>{note}</td></tr>;
          })}</tbody></table></div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-slate-200 dark:border-white/10 text-sm">
          <span className="tabular-nums">{rows.length} shapes, {picked.length} selected{noMarket ? `, ${noMarket} without a market` : ''}{waiting ? `, checking ${waiting}…` : ''}</span>
          <div className="flex gap-2"><button type="button" className={btn} disabled={busy} onClick={() => input.current?.click()}>Choose another file</button>
            <button type="button" className={btnPrimary} disabled={busy || !!waiting || !picked.length} onClick={() => void save()}>{busy ? 'Saving…' : `Save ${picked.length} ${picked.length === 1 ? 'area' : 'areas'}`}</button></div></div></>}
    </Shell>);
};

const LISTS: Array<{ id: EntryList; label: string; hint: string }> = [
  { id: 'in', label: 'Counted', hint: 'Every task with its pin inside the area, in the chosen dates.' },
  { id: 'near', label: 'Near the edge', hint: 'Pins up to 25 m outside. Not counted until you confirm the ones that belong to the market.' },
  { id: 'check', label: 'To check', hint: 'The Tag names one market and the pin shows another place. The pin decides until you answer.' },
];
const SIZE = 50;
/** The entries of one market's area; near and to-check ones can be answered, one or many at once. */
export const AreaEntries: React.FC<AreaStyles & { market: AreaMarket; first: EntryList; range: { from: string; to: string }; period: string; markets: AreaMarket[]; onClose: (changed: boolean) => void }> = ({ market, first, range, period, markets, onClose, isLight, btn, btnPrimary, muted }) => {
  const [list, setList] = useState<EntryList>(first);
  const [page, setPage] = useState(0);
  const [res, setRes] = useState<{ total: number; rows: AreaEntry[] } | null>(null);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [last, setLast] = useState<Array<{ src: PinSrc; id: number }>>([]);   // the last answer, for Undo
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const changed = useRef(false), seq = useRef(0);
  const nameOf = useMemo(() => new Map(markets.map((m) => [m.id, m.name])), [markets]);
  const load = useCallback(async () => {
    const my = ++seq.current;
    try {
      const r = await fetchAreaEntries({ ...range, list, market_id: market.id, limit: SIZE, offset: page * SIZE });
      if (my !== seq.current) return;
      if (!r.rows.length && page > 0) setPage(Math.max(0, Math.ceil(r.total / SIZE) - 1)); else setRes(r);
    } catch (e: any) { if (my === seq.current) setErr(String(e?.message || e)); }
  }, [range, list, market.id, page]);
  useEffect(() => { void load(); }, [load]);
  const go = (l: EntryList, p = 0) => { setList(l); setPage(p); setOn(new Set()); if (l !== list) setRes(null); };
  const key = (e: AreaEntry) => `${e.src}:${e.id}`, rows = res?.rows || [], sel = rows.filter((r) => on.has(key(r))), ask = list !== 'in';
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); changed.current = true; setOn(new Set()); } catch (e: any) { setErr(String(e?.message || e)); } await load(); setBusy(false); };
  const answer = (action: 'count' | 'leave', useTag = false) => run(async () => {
    const by = new Map<number, AreaEntry[]>();
    sel.forEach((r) => { const m = action === 'leave' ? 0 : (useTag && r.tag_market) || r.market_id; by.set(m, [...(by.get(m) || []), r]); });
    for (const [m, items] of by) await decideEntries(items.map(({ src, id }) => ({ src, id })), action, m || undefined);
    setLast(sel.map(({ src, id }) => ({ src, id })));
  });
  const close = useCallback(() => { if (!busy) onClose(changed.current); }, [busy, onClose]);
  const pages = Math.max(1, Math.ceil((res?.total || 0) / SIZE));
  return (
    <Shell title={market.name} sub={`Work inside the market area, ${period}`} isLight={isLight} onClose={close}>
      <div className="px-5 pb-3 flex flex-wrap items-center gap-2">
        {LISTS.map((l) => <button key={l.id} type="button" aria-pressed={list === l.id} disabled={busy} onClick={() => go(l.id)} className={list === l.id ? btnPrimary : btn}>{l.label}</button>)}
        <span className={`text-sm ${muted}`}>{LISTS.find((l) => l.id === list)?.hint}</span>
      </div>
      {err && <div className="px-5 pb-3" role="alert"><Note>{err}</Note></div>}
      {ask && <div className="px-5 pb-3 flex flex-wrap items-center gap-2 text-sm"><span className="tabular-nums min-w-[76px]">{sel.length} selected</span>
        <button type="button" className={btnPrimary} disabled={!sel.length || busy} onClick={() => void answer('count')}>Count for {market.name}</button>
        {list === 'check' && <button type="button" className={btn} disabled={!sel.length || busy} onClick={() => void answer('count', true)}>Count for the Tag's market</button>}
        <button type="button" className={btn} disabled={!sel.length || busy} onClick={() => void answer('leave')}>{list === 'near' ? 'Leave out' : 'Follow the pin'}</button>
        {last.length > 0 && <button type="button" className={btn} disabled={busy} onClick={() => void run(async () => { await decideEntries(last, 'undo'); setLast([]); })}><Undo2 className="w-3.5 h-3.5" aria-hidden="true" />Undo last ({last.length})</button>}</div>}
      <div className="overflow-auto border-t border-slate-200 dark:border-white/10 flex-1 min-h-[180px]"><table className="w-full">
        <thead className={`${isLight ? 'sb-card-header-light' : 'sb-card-header-dark'} sticky top-0 z-10`}><tr>
          {ask && <th className={th}><input type="checkbox" aria-label="Select all on this page" checked={rows.length > 0 && sel.length === rows.length} onChange={(e) => setOn(e.target.checked ? new Set(rows.map(key)) : new Set())} /></th>}
          {['No.', 'Date', 'Type', 'Merchant Name', 'MID', 'Tag', ...(list === 'check' ? ["Tag's Market"] : []), 'Staff', 'Branch', 'Map'].map((h) => <th key={h} className={`${th} ${/Merchant|Staff|Branch/.test(h) ? '!text-left' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={key(r)} className="border-t border-slate-100 dark:border-white/5">
          {ask && <td className={td}><input type="checkbox" aria-label={`Select ${r.record_id || r.id}`} checked={on.has(key(r))} onChange={() => setOn((s) => { const n = new Set(s); if (!n.delete(key(r))) n.add(key(r)); return n; })} /></td>}
          <td className={td}>{page * SIZE + i + 1}</td><td className={td}>{areaTime(r.at)}<span className={`block text-xs ${muted}`}>{r.record_id}</span></td>
          <td className={td}>{PIN_KINDS.find((k) => k.id === r.kind)?.label}<span className={`block text-xs ${muted}`}>{r.work}</span></td>
          <td className={`${td} !text-left`}>{r.merchant || '—'}</td><td className={td}>{r.mid || '—'}</td><td className={td}>{r.tag || '—'}</td>
          {list === 'check' && <td className={td}>{(r.tag_market && nameOf.get(r.tag_market)) || '—'}</td>}
          <td className={`${td} !text-left`}>{r.staff || '—'}</td><td className={`${td} !text-left`}>{r.branch || '—'}</td>
          <td className={td}><a href={mapUrlOf(r)} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Open</a></td></tr>)}
          {!rows.length && <tr><td colSpan={11} className={`p-8 text-center text-sm ${muted}`}>{res ? 'Nothing here for these dates.' : err ? 'Could not load.' : 'Loading…'}</td></tr>}</tbody></table></div>
      <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-slate-200 dark:border-white/10 text-sm"><span className="tabular-nums">{num(res?.total || 0)} entries</span>
        <div className="flex items-center gap-2"><button type="button" className={btn} disabled={busy || page <= 0} onClick={() => go(list, page - 1)}>Previous</button><span className="tabular-nums">Page {page + 1} of {pages}</span><button type="button" className={btn} disabled={busy || page + 1 >= pages} onClick={() => go(list, page + 1)}>Next</button></div></div>
    </Shell>);
};
