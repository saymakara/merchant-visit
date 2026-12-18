/**
 * (18 Dec 2026) KHQR Refreshment Plan (OVERVIEW › KHQR Refreshment Plan) — replaces the plan workbook.
 *   Markets   : the market list (Tag, type, nearest branch, estimated merchants).              Admin HQ / Super Admin edit.
 *   Schedule  : which staff (from the Staff Directory) cover which market, from / to.          Admin HQ / Super Admin edit.
 *   Results   : counted from the portal only — KHQR Installations and Merchant Visits whose Tag is the market's Tag, dated
 *               inside the market's schedule. Branch = the staff member's branch in the Staff Directory.
 *   Merchant Log: every counted entry. Excel download in the workbook's layout. No bank name in any label or export.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle, Building2, CalendarRange, ClipboardList, FileSpreadsheet, LayoutGrid, Lock, MapPinned, Pencil, Plus, RefreshCw,
  Search, Trash2, X,
} from 'lucide-react';
import type { ThemeMode, UserRole } from '../types';
import { MeasuredChart } from './MeasuredChart';
import {
  KRP_MARKET_TYPES, KRP_OUTCOMES, fetchKrpData, fetchKrpLog, fetchKrpReport, krpCoverage, krpOutcomeLabel, removeKrpSchedule,
  saveKrpMarket, saveKrpSchedule,
  type KrpCounts, type KrpData, type KrpLogRow, type KrpMarket, type KrpReport, type KrpScheduleLine,
} from '../services/reportsService';
import { dayLong, rangeLong } from '../utils/reportPeriods';
import { addDaysYmd, todayPP } from '../utils/time';
import { downloadXlsx, type XRow, type XSheet } from '../utils/xlsx';

type TabId = 'summary' | 'markets' | 'schedule' | 'branch' | 'log';
const TABS: Array<{ id: TabId; label: string; icon: React.ElementType }> = [
  { id: 'summary', label: 'Summary', icon: LayoutGrid },
  { id: 'markets', label: 'Markets', icon: MapPinned },
  { id: 'schedule', label: 'Schedule', icon: CalendarRange },
  { id: 'branch', label: 'By Branch', icon: Building2 },
  { id: 'log', label: 'Merchant Log', icon: ClipboardList },
];
type RangeId = 'all' | 'month' | 'lastmonth' | 'custom';
const DEPT = 'Merchant Support Department';
const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
const zero: KrpCounts = { replaced: 0, new: 0, good: 0, competitor: 0, issue: 0, declined: 0, visited: 0 };

interface Props { role: UserRole; theme?: ThemeMode; triggerToast?: (msg: string) => void }

export const KhqrRefreshmentTab: React.FC<Props> = ({ role, theme = 'light', triggerToast }) => {
  const isLight = theme === 'light';
  const allowed = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const [tab, setTab] = useState<TabId>('summary');
  const [rangeId, setRangeId] = useState<RangeId>('all');
  const [custom, setCustom] = useState(() => ({ from: todayPP().slice(0, 8) + '01', to: todayPP() }));
  const [data, setData] = useState<KrpData | null>(null);
  const [report, setReport] = useState<KrpReport | null>(null);
  const [log, setLog] = useState<KrpLogRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [logLoading, setLogLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [zone, setZone] = useState('');
  const [status, setStatus] = useState('');
  const [logOutcome, setLogOutcome] = useState('');
  const [editMarket, setEditMarket] = useState<Partial<KrpMarket> | null>(null);
  const [editLine, setEditLine] = useState<Partial<KrpScheduleLine> | null>(null);
  const [saving, setSaving] = useState(false);

  const range = useMemo(() => {
    const t = todayPP(), [Y, M] = t.split('-').map(Number);
    const first = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`;
    if (rangeId === 'month') return { from: first(Y, M), to: t };
    if (rangeId === 'lastmonth') { const y = M === 1 ? Y - 1 : Y, m = M === 1 ? 12 : M - 1; return { from: first(y, m), to: addDaysYmd(first(Y, M), -1) }; }
    if (rangeId === 'custom') return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
    return { from: '', to: '' };
  }, [rangeId, custom]);

  const load = useCallback(async () => {
    if (!allowed) return;
    setLoading(true); setError(''); setLog(null);
    try {
      const [d, r] = await Promise.all([fetchKrpData(), fetchKrpReport(range.from, range.to)]);
      setData(d); setReport(r);
    } catch (e: any) { setError(String(e?.message || e)); } finally { setLoading(false); }
  }, [allowed, range]);
  useEffect(() => { void load(); }, [load]);

  const loadLog = useCallback(async () => {
    setLogLoading(true);
    try { setLog(await fetchKrpLog({ from: range.from, to: range.to })); } catch (e: any) { setError(String(e?.message || e)); } finally { setLogLoading(false); }
  }, [range]);
  useEffect(() => { if (tab === 'log' && log === null && !logLoading && report) void loadLog(); }, [tab, log, logLoading, report, loadLog]);

  const canEdit = !!data?.can_edit;
  const staffById = useMemo(() => new Map((data?.staff || []).map((s) => [s.id, s])), [data]);
  const marketById = useMemo(() => new Map((data?.markets || []).map((m) => [m.id, m])), [data]);
  const zones = useMemo(() => [...new Set((data?.staff || []).map((s) => s.zone_lead).filter(Boolean) as string[])].sort(), [data]);

  const markets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (report?.markets || []).filter((m) =>
      (!q || `${m.name} ${m.name_kh || ''} ${m.tag} ${m.branch_name || ''}`.toLowerCase().includes(q))
      && (!zone || (m.zone_lead || '').split(', ').includes(zone))
      && (!status || m.status === status));
  }, [report, search, zone, status]);

  const totals = useMemo(() => {
    const t = { ...zero, estimate: 0, scheduled: 0, completed: 0, staff: 0 };
    markets.forEach((m) => {
      (Object.keys(zero) as Array<keyof KrpCounts>).forEach((k) => { t[k] += m[k] || 0; });
      if (m.status !== 'Not Yet Scheduled') { t.scheduled++; t.estimate += m.estimate || 0; }
      if (m.status === 'Completed') t.completed++;
      t.staff += m.staff;
    });
    return t;
  }, [markets]);

  const branches = useMemo(() => (report?.branches || []).filter((b) => !zone || (b.zone_lead || '') === zone), [report, zone]);

  const chart = useMemo(() => markets.filter((m) => m.status !== 'Not Yet Scheduled').slice(0, 40).map((m) => ({
    name: m.name.replace(/ (Market|Vendor Area)$/i, ''), Visited: m.visited, Coverage: Math.round((krpCoverage(m, m.estimate) || 0) * 1000) / 10,
  })), [markets]);

  const scheduleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.schedule || []).map((l) => ({ l, m: marketById.get(l.market_id) }))
      .filter(({ l, m }) => (!q || `${m?.name || ''} ${m?.tag || ''} ${l.staff_ids.map((id) => staffById.get(id)?.name || id).join(' ')}`.toLowerCase().includes(q))
        && (!zone || l.staff_ids.some((id) => staffById.get(id)?.zone_lead === zone))
        && (!status || l.status === status))
      .sort((a, b) => (a.l.start_date < b.l.start_date ? 1 : a.l.start_date > b.l.start_date ? -1 : b.l.id - a.l.id));
  }, [data, marketById, staffById, search, zone, status]);

  const logRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (log || []).filter((r) => (!logOutcome || r.outcome === logOutcome)
      && (!q || `${r.market} ${r.tag} ${r.staff_name} ${r.staff_id} ${r.merchant || ''} ${r.mid || ''} ${r.branch}`.toLowerCase().includes(q)));
  }, [log, logOutcome, search]);

  // ---------------------------------------------------------------- saving
  const doSaveMarket = async () => {
    if (!editMarket) return;
    setSaving(true);
    try {
      await saveKrpMarket(editMarket);
      triggerToast?.(`Market saved: ${editMarket.name}`);
      setEditMarket(null); await load();
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setSaving(false); }
  };
  const doSaveLine = async () => {
    if (!editLine) return;
    setSaving(true);
    try {
      await saveKrpSchedule({ id: editLine.id, market_id: Number(editLine.market_id), start_date: editLine.start_date || '', end_date: editLine.end_date || '', staff_ids: editLine.staff_ids || [], note: editLine.note || '' });
      triggerToast?.('Schedule saved.');
      setEditLine(null); await load();
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setSaving(false); }
  };
  const doRemoveLine = async (l: KrpScheduleLine) => {
    const m = marketById.get(l.market_id);
    if (!window.confirm(`Remove this schedule line?\n\n${m?.name || 'Market'} · ${rangeLong(l.start_date, l.end_date)} · ${l.staff_ids.length} staff\n\nThe staff's entries are kept; they no longer count for this market on these days.`)) return;
    try { await removeKrpSchedule(l.id); triggerToast?.('Schedule line removed.'); await load(); } catch (e: any) { triggerToast?.(String(e?.message || e)); }
  };

  // ---------------------------------------------------------------- Excel
  const exportExcel = async () => {
    if (!report || !data) return;
    let rows = log;
    if (!rows) { try { rows = await fetchKrpLog({ from: range.from, to: range.to }); setLog(rows); } catch (e: any) { triggerToast?.(String(e?.message || e)); return; } }
    const period = range.from ? rangeLong(range.from, range.to) : 'All dates';
    const head = (title: string): XRow[] => [{ s: 14, c: [DEPT] }, { s: 1, c: [title] }, { s: 8, c: [`KHQR Refreshment Plan · Phnom Penh · ${period}`] }, { c: [] }];
    const cnt = (c: KrpCounts) => [{ n: c.visited }, { n: c.replaced }, { n: c.good }, { n: c.new }, { n: c.competitor }, { n: c.issue }, { n: c.declined }];
    const cntHead = ['Merchants Visited', 'KHQR Replaced', 'Existing QR (Good)', 'New QR Onboarding', 'Competitor Advantages', 'General KHQR Issue', 'No QR / Declined (Cash Only)'].map((t) => ({ t, s: 16 }));
    const sheets: XSheet[] = [];
    const ms: XRow[] = [...head('Market Master & Summary'), { s: 2, w: 21, c: ['No.', 'Market', 'Market (Khmer)', 'Tag', 'Type', 'Branch Code', 'Nearest Branch', 'Zone Lead', 'Start Date', 'End Date', 'Status', { t: 'Staff', s: 16 }, { t: 'Estimated Merchants', s: 16 }, ...cntHead, { t: 'KHQR Coverage %', s: 16 }] }];
    markets.forEach((m, i) => {
      const cov = krpCoverage(m, m.estimate);
      ms.push({ s: 12, w: 21, c: [{ n: i + 1, s: 20 }, m.name, m.name_kh || '', m.tag, m.market_type, m.branch_code || '', m.branch_name || '', m.zone_lead || '', m.start ? dayLong(m.start) : '-', m.end ? dayLong(m.end) : '-', m.status, { n: m.staff }, m.estimate == null ? '' : { n: m.estimate }, ...cnt(m), cov == null ? '—' : { n: cov, s: 13 }] });
    });
    const tc = krpCoverage(totals, totals.estimate);
    ms.push({ s: 5, w: 21, c: ['', 'Total', '', '', '', '', '', '', '', '', `${totals.completed} completed`, { n: totals.staff }, { n: totals.estimate }, ...cnt(totals), tc == null ? '—' : { n: tc, s: 11 }] });
    sheets.push({ name: 'Market Summary', rows: ms, widths: [6, 30, 24, 16, 11, 8, 24, 20, 12, 12, 16, 7, 11, 11, 10, 11, 11, 12, 11, 13, 11], freeze: 5, filter: true, filterRow: 5 });
    const ts: XRow[] = [...head('Team Schedule'), { s: 2, w: 12, c: ['No.', 'Staff ID', 'Name', 'Branch', 'Zone Lead', 'Start Date', 'End Date', 'Market', 'Tag', 'Status', 'Note', 'Updated By'] }];
    let n = 0;
    scheduleRows.forEach(({ l, m }) => l.staff_ids.forEach((id) => {
      const s = staffById.get(id);
      ts.push({ s: 12, w: 12, c: [{ n: ++n, s: 20 }, id, s?.name || id, s?.branch || '—', s?.zone_lead || '—', dayLong(l.start_date), dayLong(l.end_date), m?.name || '', m?.tag || '', l.status, l.note || '', l.updated_by || ''] });
    }));
    sheets.push({ name: 'Team Schedule', rows: ts, widths: [6, 10, 26, 24, 20, 12, 12, 28, 16, 12, 24, 22], freeze: 5, filter: true, filterRow: 5 });
    const bs: XRow[] = [...head('Branch Summary'), { s: 2, w: 12, c: ['No.', 'Branch', 'Zone Lead', { t: 'Staff', s: 16 }, { t: 'Markets', s: 16 }, ...cntHead] }];
    branches.forEach((b, i) => bs.push({ s: 12, w: 12, c: [{ n: i + 1, s: 20 }, b.branch, b.zone_lead || '—', { n: b.staff }, { n: b.markets }, ...cnt(b)] }));
    sheets.push({ name: 'Branch Summary', rows: bs, widths: [6, 28, 20, 8, 9, 11, 10, 11, 11, 12, 11, 13], freeze: 5, filter: true, filterRow: 5 });
    const ml: XRow[] = [...head('Merchant Log'), { s: 2, w: 14, c: ['No.', 'Date', 'Record ID', 'Staff ID', 'Field By', 'Branch', 'Market', 'Tag', 'Merchant Name', 'MID', 'Outcome / Category', 'Location', 'Khan', 'Remark'] }];
    (rows || []).forEach((r, i) => ml.push({ s: 12, w: 14, c: [{ n: i + 1, s: 20 }, dayLong(r.day), r.record_id, r.staff_id, r.staff_name, r.branch, r.market, r.tag, r.merchant || '', r.mid || '', krpOutcomeLabel(r.outcome), r.location || '', r.khan || '', r.remark || ''] }));
    sheets.push({ name: 'Merchant Log', rows: ml, widths: [7, 12, 20, 9, 24, 24, 26, 16, 28, 17, 26, 14, 16, 30], freeze: 5, filter: true, filterRow: 5 });
    const name = `KHQR_Refreshment_Plan_${range.from ? `${dayLong(range.from)}_to_${dayLong(range.to)}` : `All_${dayLong(todayPP())}`}.xlsx`;
    downloadXlsx(name, sheets);
    triggerToast?.('Excel downloaded: ' + name);
  };

  // ---------------------------------------------------------------- styles
  const card = isLight ? 'surface-card-light text-[#002f49]' : 'surface-card-dark text-slate-100';
  const cardHeader = isLight ? 'sb-card-header-light' : 'sb-card-header-dark';
  const navy = isLight ? 'text-[#002F4A]' : 'text-[#5cc8ff]';
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const inset = isLight ? 'surface-inset-light text-[#002f49]' : 'surface-inset-dark text-white';
  const th = 'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap'; // portal-wide navy header, white text
  const td = 'px-3 py-2 text-sm whitespace-nowrap';
  const rowLine = isLight ? 'border-t border-slate-100' : 'border-t border-white/5';
  const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${on
    ? 'bg-[#002F4A] text-white border-[#002F4A] dark:bg-[#5cc8ff] dark:text-[#002F4A] dark:border-[#5cc8ff]'
    : isLight ? 'bg-white text-slate-600 border-slate-200 hover:border-slate-300' : 'bg-white/5 text-slate-300 border-white/10 hover:border-white/20'}`;
  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border shadow-2xs cursor-pointer disabled:opacity-50';
  const btnPrimary = `${btn} bg-[#002F4A] text-white border-[#002F4A] hover:bg-[#013b5c] dark:bg-[#5cc8ff] dark:text-[#002F4A] dark:border-[#5cc8ff]`;
  const statusPill = (s: string) => `inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
    s === 'Completed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
      : s === 'In Progress' ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
        : s === 'Scheduled' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`;

  if (!allowed) {
    return (
      <div className={`${card} rounded-2xl p-8 flex flex-col items-center text-center gap-3`}>
        <Lock className={`w-8 h-8 ${navy}`} aria-hidden="true" />
        <h2 className="text-lg font-semibold">KHQR Refreshment Plan</h2>
        <p className={`text-sm ${muted}`}>Only Admin HQ and Super Admin can open the KHQR Refreshment Plan.</p>
      </div>
    );
  }

  const Cnt: React.FC<{ c: KrpCounts }> = ({ c }) => (
    <>
      <td className={`${td} text-right tabular-nums font-semibold`}>{c.visited}</td>
      <td className={`${td} text-right tabular-nums`}>{c.replaced}</td>
      <td className={`${td} text-right tabular-nums`}>{c.good}</td>
      <td className={`${td} text-right tabular-nums`}>{c.new}</td>
      <td className={`${td} text-right tabular-nums`}>{c.competitor}</td>
      <td className={`${td} text-right tabular-nums`}>{c.issue}</td>
      <td className={`${td} text-right tabular-nums`}>{c.declined}</td>
    </>
  );
  const CntHead = () => (
    <>{['Visited', 'Replaced', 'Good QR', 'New QR', 'Competitor', 'KHQR Issue', 'Declined'].map((h) => <th key={h} className={`${th} text-right`}>{h}</th>)}</>
  );

  return (
    <div className="flex flex-col gap-4">
      <section
        className={`relative overflow-hidden rounded-3xl p-6 sm:p-8 border shadow-sm ${isLight
          ? 'bg-slate-100 border-slate-200/90 text-slate-900'
          : 'bg-gradient-to-br from-slate-900 via-[#001f3f] to-slate-950 text-white border-slate-800'}`}
        aria-label="KHQR Refreshment Plan header"
      >
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-medium tracking-tight flex items-center gap-3 leading-tight">
              <MapPinned className={`w-7 h-7 sm:w-8 sm:h-8 shrink-0 ${navy}`} aria-hidden="true" />
              <span>KHQR Refreshment Plan</span>
            </h1>
            <p className={`text-sm sm:text-base leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
              Onsite KHQR refreshment by market: plan the markets and teams, and follow coverage from the KHQR Installations and
              Merchant Visits tagged with each market.
            </p>
          </div>
          <div className="flex items-center flex-wrap gap-2.5 shrink-0">
            <button type="button" onClick={() => void load()} disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm border shadow-2xs cursor-pointer bg-[#eaf4f2] hover:bg-[#d5eae6] text-[#1d5c55] border-[#c3e0da] disabled:opacity-60">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />{loading ? 'Loading…' : 'Refresh'}
            </button>
            <button type="button" onClick={() => void exportExcel()} disabled={!report || loading}
              className="btn btn-secondary px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />Download Excel
            </button>
          </div>
        </div>
      </section>

      <div className={`${card} rounded-2xl p-4 flex flex-col gap-3`}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Dates">
          {([['all', 'All Dates'], ['month', 'This Month'], ['lastmonth', 'Last Month'], ['custom', 'Custom']] as Array<[RangeId, string]>).map(([id, label]) => (
            <button key={id} type="button" className={chip(rangeId === id)} aria-pressed={rangeId === id} onClick={() => setRangeId(id)}>{label}</button>
          ))}
        </div>
        <div className="flex flex-col md:flex-row md:items-end gap-3 flex-wrap">
          {rangeId === 'custom' && (
            <div className="flex gap-2">
              <label className="flex flex-col text-xs gap-1">From<input type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} /></label>
              <label className="flex flex-col text-xs gap-1">To<input type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} /></label>
            </div>
          )}
          <label className="flex flex-col text-xs gap-1 min-w-[180px]">Zone Lead
            <select value={zone} onChange={(e) => setZone(e.target.value)} className={`${inset} rounded-lg px-2.5 py-2 text-sm`}>
              <option value="">All zone leads</option>{zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </label>
          <label className="flex flex-col text-xs gap-1 min-w-[170px]">Status
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inset} rounded-lg px-2.5 py-2 text-sm`}>
              <option value="">All</option>{['Not Yet Scheduled', 'Scheduled', 'In Progress', 'Completed'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className={`${inset} rounded-lg flex items-center gap-2 px-3 py-2 md:min-w-[260px]`}>
            <Search className={`w-4 h-4 ${muted}`} aria-hidden="true" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search market, Tag, staff, merchant" className="bg-transparent outline-none text-sm w-full" aria-label="Search" />
          </label>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800 p-3.5 flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />{error}</span>
          <button type="button" onClick={() => void load()} className="px-3 py-1.5 rounded-lg font-bold bg-rose-700 hover:bg-rose-800 text-white text-xs cursor-pointer">Try again</button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3" aria-busy={loading}>
        {[
          { label: 'Markets Scheduled', v: `${totals.scheduled}`, sub: `${totals.completed} completed · ${markets.length} markets` },
          { label: 'Merchants Visited', v: totals.visited.toLocaleString(), sub: `of ${totals.estimate.toLocaleString()} estimated` },
          { label: 'KHQR Replaced', v: totals.replaced.toLocaleString(), sub: `${totals.new.toLocaleString()} new QR onboarding` },
          { label: 'Existing QR (Good)', v: totals.good.toLocaleString(), sub: 'kept in good condition' },
          { label: 'Competitor / Declined', v: `${totals.competitor} / ${totals.declined}`, sub: `${totals.issue} KHQR issues` },
          { label: 'KHQR Coverage', v: pct(krpCoverage(totals, totals.estimate)), sub: '(replaced + new + good) ÷ estimate' },
        ].map((c) => (
          <div key={c.label} className={`${card} rounded-2xl p-4 flex flex-col gap-1`}>
            <span className={`text-xs font-semibold ${muted}`}>{c.label}</span>
            {loading && !report ? <span className="h-7 w-16 rounded-md bg-slate-200/70 dark:bg-white/10 animate-pulse" /> : <span className="text-2xl font-semibold tabular-nums">{c.v}</span>}
            <span className={`text-[11px] ${muted}`}>{c.sub}</span>
          </div>
        ))}
      </div>

      <div className={`${card} rounded-2xl overflow-hidden`}>
        <div className={`${cardHeader} px-3 pt-3 flex flex-wrap items-end gap-1 border-b ${isLight ? 'border-slate-200' : 'border-white/10'}`} role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-t-lg border-b-2 -mb-px cursor-pointer ${tab === t.id
                ? `border-[#002F4A] dark:border-[#5cc8ff] ${navy}` : `border-transparent ${muted} hover:text-current`}`}>
              <t.icon className="w-4 h-4" aria-hidden="true" />{t.label}
            </button>
          ))}
          <div className="ml-auto pb-2 flex gap-2">
            {canEdit && tab === 'markets' && (
              <button type="button" className={btnPrimary} onClick={() => setEditMarket({ market_type: 'Local', active: true })}><Plus className="w-4 h-4" aria-hidden="true" />Add Market</button>
            )}
            {canEdit && tab === 'schedule' && (
              <button type="button" className={btnPrimary} onClick={() => setEditLine({ start_date: todayPP(), end_date: todayPP(), staff_ids: [] })}><Plus className="w-4 h-4" aria-hidden="true" />Add Schedule</button>
            )}
          </div>
        </div>

        {tab === 'summary' && (
          <div className="p-3 flex flex-col gap-4">
            <MeasuredChart height={280}>
              {(w) => (
                <ComposedChart width={w} height={280} data={chart} margin={{ top: 8, right: 8, bottom: 28, left: -10 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#e2e8f0' : 'rgba(255,255,255,0.08)'} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: isLight ? '#64748b' : '#94a3b8' }} angle={-35} textAnchor="end" interval={0} height={60} />
                  <YAxis yAxisId="l" allowDecimals={false} tick={{ fontSize: 11, fill: isLight ? '#64748b' : '#94a3b8' }} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="r" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: isLight ? '#64748b' : '#94a3b8' }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12, background: isLight ? '#fff' : '#0f172a', border: '1px solid rgba(148,163,184,.3)', color: isLight ? '#0f172a' : '#e2e8f0' }} />
                  <Legend verticalAlign="top" wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="l" dataKey="Visited" fill={isLight ? '#0B3D5C' : '#5cc8ff'} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Line yAxisId="r" dataKey="Coverage" unit="%" type="monotone" stroke="#10b981" strokeWidth={2} dot={{ r: 2 }} />
                </ComposedChart>
              )}
            </MeasuredChart>
            {!chart.length && <p className={`text-sm text-center ${muted}`}>{loading ? 'Loading…' : 'No scheduled markets yet. Add markets and a schedule to see results.'}</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr><th className={th}>Outcome / Category</th><th className={`${th} text-right`}>Count</th><th className={`${th} text-right`}>Share of visited</th></tr></thead>
                <tbody>
                  {KRP_OUTCOMES.map((o) => (
                    <tr key={o.k} className={rowLine}>
                      <td className={td}>{o.label}</td>
                      <td className={`${td} text-right tabular-nums`}>{(totals[o.k] || 0).toLocaleString()}</td>
                      <td className={`${td} text-right tabular-nums ${muted}`}>{totals.visited ? pct((totals[o.k] || 0) / totals.visited) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'markets' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr>
                <th className={th}>Market</th><th className={th}>Tag</th><th className={th}>Nearest Branch</th><th className={th}>Status</th><th className={th}>Dates</th>
                <th className={`${th} text-right`}>Staff</th><th className={`${th} text-right`}>Estimate</th><CntHead /><th className={`${th} text-right`}>Coverage</th>{canEdit && <th className={th} />}
              </tr></thead>
              <tbody>
                {markets.map((m) => (
                  <tr key={m.id} className={`${rowLine} ${m.active ? '' : 'opacity-60'}`}>
                    <td className={td}><div className="font-medium">{m.name}</div><div className={`text-[11px] ${muted}`}>{m.name_kh || ''} · {m.market_type}{m.active ? '' : ' · inactive'}</div></td>
                    <td className={`${td} font-mono text-xs`}>{m.tag}</td>
                    <td className={td}>{m.branch_name || '—'}{m.branch_code ? <span className={`text-[11px] ${muted}`}> ({m.branch_code})</span> : null}</td>
                    <td className={td}><span className={statusPill(m.status)}>{m.status}</span>{m.zone_lead && <div className={`text-[11px] ${muted}`}>{m.zone_lead}</div>}</td>
                    <td className={`${td} text-xs`}>{m.start ? rangeLong(m.start, m.end || m.start) : '—'}</td>
                    <td className={`${td} text-right tabular-nums`}>{m.staff}</td>
                    <td className={`${td} text-right tabular-nums`}>{m.estimate ?? '—'}</td>
                    <Cnt c={m} />
                    <td className={`${td} text-right tabular-nums font-semibold`}>{pct(krpCoverage(m, m.estimate))}</td>
                    {canEdit && (
                      <td className={td}>
                        <button type="button" aria-label={`Edit ${m.name}`} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          onClick={() => setEditMarket({ ...(data?.markets.find((x) => x.id === m.id) || m) })}><Pencil className="w-4 h-4" aria-hidden="true" /></button>
                      </td>
                    )}
                  </tr>
                ))}
                {!markets.length && <tr><td colSpan={16} className={`${td} text-center ${muted} py-8`}>{loading ? 'Loading…' : 'No markets found.'}</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'schedule' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr><th className={th}>Market</th><th className={th}>Dates</th><th className={th}>Status</th><th className={th}>Team (Staff Directory)</th><th className={th}>Note</th>{canEdit && <th className={th} />}</tr></thead>
              <tbody>
                {scheduleRows.map(({ l, m }) => (
                  <tr key={l.id} className={`${rowLine} align-top`}>
                    <td className={td}><div className="font-medium">{m?.name || `Market ${l.market_id}`}</div><div className={`text-[11px] font-mono ${muted}`}>{m?.tag}</div></td>
                    <td className={`${td} text-xs`}>{rangeLong(l.start_date, l.end_date)}</td>
                    <td className={td}><span className={statusPill(l.status)}>{l.status}</span></td>
                    <td className="px-3 py-2 text-sm">
                      <div className="flex flex-wrap gap-1 max-w-[520px]">
                        {l.staff_ids.map((id) => {
                          const s = staffById.get(id);
                          return <span key={id} className={`px-2 py-0.5 rounded-full text-[11px] ${isLight ? 'bg-slate-100' : 'bg-white/10'}`} title={`${id} · ${s?.branch || ''} · ${s?.zone_lead || ''}`}>{s?.name || id}</span>;
                        })}
                      </div>
                    </td>
                    <td className={`px-3 py-2 text-xs ${muted} max-w-[220px]`}>{l.note || ''}</td>
                    {canEdit && (
                      <td className={`${td} text-right`}>
                        <button type="button" aria-label="Edit schedule line" className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer" onClick={() => setEditLine({ ...l })}><Pencil className="w-4 h-4" aria-hidden="true" /></button>
                        <button type="button" aria-label="Remove schedule line" className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-600 cursor-pointer" onClick={() => void doRemoveLine(l)}><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                      </td>
                    )}
                  </tr>
                ))}
                {!scheduleRows.length && <tr><td colSpan={6} className={`${td} text-center ${muted} py-8`}>{loading ? 'Loading…' : canEdit ? 'No schedule yet. Use Add Schedule to plan a market.' : 'No schedule yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'branch' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr><th className={th}>Branch (Staff Directory)</th><th className={th}>Zone Lead</th><th className={`${th} text-right`}>Staff</th><th className={`${th} text-right`}>Markets</th><CntHead /></tr></thead>
              <tbody>
                {branches.map((b) => (
                  <tr key={b.branch} className={rowLine}>
                    <td className={`${td} font-medium`}>{b.branch}</td><td className={td}>{b.zone_lead || '—'}</td>
                    <td className={`${td} text-right tabular-nums`}>{b.staff}</td><td className={`${td} text-right tabular-nums`}>{b.markets}</td><Cnt c={b} />
                  </tr>
                ))}
                {!branches.length && <tr><td colSpan={11} className={`${td} text-center ${muted} py-8`}>{loading ? 'Loading…' : 'No results yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'log' && (
          <div className="flex flex-col">
            <div className="p-3 flex flex-wrap gap-2 items-center">
              <select value={logOutcome} onChange={(e) => setLogOutcome(e.target.value)} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} aria-label="Outcome">
                <option value="">All outcomes</option>{KRP_OUTCOMES.map((o) => <option key={o.k} value={o.k}>{o.label}</option>)}
              </select>
              <span className={`text-xs ${muted}`}>{logLoading ? 'Loading…' : `${logRows.length.toLocaleString()} entries${logRows.length > 300 ? ' · first 300 shown, all in Excel' : ''}`}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr><th className={th}>Date</th><th className={th}>Market</th><th className={th}>Field By</th><th className={th}>Branch</th><th className={th}>Merchant</th><th className={th}>MID</th><th className={th}>Outcome</th><th className={th}>Remark</th></tr></thead>
                <tbody>
                  {logRows.slice(0, 300).map((r) => (
                    <tr key={r.record_id} className={rowLine}>
                      <td className={`${td} text-xs`}>{dayLong(r.day)}<div className={`text-[11px] ${muted}`}>{r.record_id}</div></td>
                      <td className={td}>{r.market}</td>
                      <td className={td}>{r.staff_name}<div className={`text-[11px] ${muted}`}>{r.staff_id}</div></td>
                      <td className={td}>{r.branch}</td>
                      <td className={td}>{r.merchant || '—'}</td>
                      <td className={`${td} font-mono text-xs`}>{r.mid || '—'}</td>
                      <td className={td}>{krpOutcomeLabel(r.outcome)}</td>
                      <td className={`px-3 py-2 text-xs ${muted} max-w-[260px] truncate`}>{r.remark || ''}</td>
                    </tr>
                  ))}
                  {!logRows.length && !logLoading && <tr><td colSpan={8} className={`${td} text-center ${muted} py-8`}>No tagged entries in the scheduled days yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <p className={`text-[11px] px-1 ${muted}`}>
        An entry counts for a market when its Tag is the market's Tag and its date is inside the market's schedule. Merchants visited are
        counted once per merchant (MID). Branch results use each staff member's branch in the Staff Directory.
      </p>

      {editMarket && (
        <Modal title={editMarket.id ? 'Edit Market' : 'Add Market'} onClose={() => !saving && setEditMarket(null)} isLight={isLight}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([['name', 'Market name *'], ['name_kh', 'Market name (Khmer)'], ['tag', 'Tag * (e.g. IS_PrekPra)'], ['khan', 'Khan'], ['branch_code', 'Nearest branch code'], ['branch_name', 'Nearest branch'], ['estimate', 'Estimated merchants'], ['map_link', 'Google Map link']] as Array<[keyof KrpMarket, string]>).map(([k, label]) => (
              <label key={k} className="flex flex-col text-xs gap-1">{label}
                <input value={(editMarket[k] as string | number | null | undefined) ?? ''} inputMode={k === 'estimate' ? 'numeric' : undefined}
                  onChange={(e) => setEditMarket((m) => ({ ...m, [k]: k === 'estimate' ? e.target.value.replace(/\D/g, '') : e.target.value }))}
                  className={`${inset} rounded-lg px-2.5 py-2 text-sm`} />
              </label>
            ))}
            <label className="flex flex-col text-xs gap-1">Market type
              <select value={editMarket.market_type || 'Local'} onChange={(e) => setEditMarket((m) => ({ ...m, market_type: e.target.value as KrpMarket['market_type'] }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`}>
                {KRP_MARKET_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm mt-5">
              <input type="checkbox" checked={editMarket.active !== false} onChange={(e) => setEditMarket((m) => ({ ...m, active: e.target.checked }))} />Active (offered in the app's Tag list)
            </label>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" className={btn} onClick={() => setEditMarket(null)} disabled={saving}>Cancel</button>
            <button type="button" className={btnPrimary} onClick={() => void doSaveMarket()} disabled={saving || !editMarket.name || !editMarket.tag}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </Modal>
      )}

      {editLine && data && (
        <ScheduleModal line={editLine} setLine={setEditLine} data={data} saving={saving} onSave={() => void doSaveLine()} onClose={() => !saving && setEditLine(null)}
          isLight={isLight} inset={inset} btn={btn} btnPrimary={btnPrimary} muted={muted} />
      )}
    </div>
  );
};

const Modal: React.FC<{ title: string; onClose: () => void; isLight: boolean; children: React.ReactNode }> = ({ title, onClose, isLight, children }) => (
  <div className="fixed inset-0 z-[80] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
    <div className={`w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 shadow-xl ${isLight ? 'bg-white text-[#002f49]' : 'bg-[#11141e] text-slate-100 border border-white/10'}`} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X className="w-5 h-5" aria-hidden="true" /></button>
      </div>
      {children}
    </div>
  </div>
);

const ScheduleModal: React.FC<{
  line: Partial<KrpScheduleLine>; setLine: React.Dispatch<React.SetStateAction<Partial<KrpScheduleLine> | null>>; data: KrpData; saving: boolean;
  onSave: () => void; onClose: () => void; isLight: boolean; inset: string; btn: string; btnPrimary: string; muted: string;
}> = ({ line, setLine, data, saving, onSave, onClose, isLight, inset, btn, btnPrimary, muted }) => {
  const [q, setQ] = useState('');
  const [mq, setMq] = useState('');
  const picked = new Set(line.staff_ids || []);
  const staff = data.staff.filter((s) => s.active || picked.has(s.id));
  const shown = staff.filter((s) => !q.trim() || `${s.name} ${s.id} ${s.branch || ''} ${s.zone_lead || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const marketsShown = data.markets.filter((m) => (m.active || m.id === line.market_id) && (!mq.trim() || `${m.name} ${m.tag}`.toLowerCase().includes(mq.trim().toLowerCase())));
  const toggle = (id: string) => setLine((l) => {
    const s = new Set(l?.staff_ids || []);
    if (s.has(id)) s.delete(id); else s.add(id);
    return { ...l, staff_ids: [...s] };
  });
  return (
    <Modal title={line.id ? 'Edit Schedule' : 'Add Schedule'} onClose={onClose} isLight={isLight}>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col text-xs gap-1">Market *
          <input value={mq} onChange={(e) => setMq(e.target.value)} placeholder="Type to find a market" className={`${inset} rounded-lg px-2.5 py-2 text-sm`} />
          <select size={5} value={line.market_id ? String(line.market_id) : ''} onChange={(e) => setLine((l) => ({ ...l, market_id: Number(e.target.value) }))} className={`${inset} rounded-lg px-2 py-1 text-sm`}>
            {marketsShown.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.tag}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col text-xs gap-1">Start date *<input type="date" value={line.start_date || ''} onChange={(e) => setLine((l) => ({ ...l, start_date: e.target.value }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} /></label>
          <label className="flex flex-col text-xs gap-1">End date *<input type="date" value={line.end_date || ''} min={line.start_date} onChange={(e) => setLine((l) => ({ ...l, end_date: e.target.value }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} /></label>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs">Team * <span className={muted}>({picked.size} selected · from the Staff Directory)</span></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID, branch or zone lead" className={`${inset} rounded-lg px-2.5 py-2 text-sm`} />
          <div className={`max-h-60 overflow-y-auto rounded-lg border ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
            {shown.map((s) => (
              <label key={s.id} className={`flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer ${isLight ? 'hover:bg-slate-50' : 'hover:bg-white/5'}`}>
                <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                <span className="flex-1">{s.name} <span className={`text-[11px] ${muted}`}>{s.id}</span></span>
                <span className={`text-[11px] ${muted} text-right`}>{s.branch || '—'}{s.zone_lead ? ` · ${s.zone_lead}` : ''}</span>
              </label>
            ))}
            {!shown.length && <p className={`px-3 py-4 text-sm ${muted}`}>No staff found.</p>}
          </div>
        </div>
        <label className="flex flex-col text-xs gap-1">Note<input value={line.note || ''} maxLength={500} onChange={(e) => setLine((l) => ({ ...l, note: e.target.value }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} /></label>
        <p className={`text-[11px] ${muted}`}>On the scheduled days, the Merchant Visit app pre-selects this market's Tag for each team member.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className={btnPrimary} onClick={onSave} disabled={saving || !line.market_id || !line.start_date || !line.end_date || !picked.size}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
};

export default KhqrRefreshmentTab;
