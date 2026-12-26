/**
 * (18 Dec 2026) KHQR Refreshment Plan (OVERVIEW › KHQR Refreshment Plan) — replaces the plan workbook.
 *   Markets   : the market list (Tag, type, nearest branch, estimated merchants).              Admin HQ / Super Admin edit.
 *   Schedule  : which staff (from the Staff Directory) cover which market, from / to.          Admin HQ / Super Admin edit.
 *   Results   : counted from the portal only — KHQR Installations and Merchant Visits whose Tag is the market's Tag, dated
 *               inside the market's schedule. Branch = the staff member's branch in the Staff Directory.
 *   Areas     : (25 Dec 2026, SQL 56) a market's corner coordinates; work with its pin inside is shown beside the Results, never mixed in.
 *   Merchant Log: every counted entry. Excel download in the workbook's layout. No bank name in any label or export.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle, Building2, CalendarRange, Check, FileSpreadsheet, LayoutGrid, Lock, MapPin, MapPinned, Pencil, Plus, RefreshCw,
  Search, Store, Trash2, Upload, X,
} from 'lucide-react';
import type { ThemeMode, UserRole } from '../types';
import { MeasuredChart } from './MeasuredChart';
import { NoCell, SelectBox, SelectionBar, useRecordSelection } from './DeleteRecordsDialog';
import { Pager } from './Pager';
import {
  KRP_MARKET_TYPES, KRP_OUTCOMES, fetchKrpLog, fetchKrpPage, krpCoverage, krpOutcomeLabel, removeKrpMarket, removeKrpSchedule,
  saveKrpMarket, saveKrpSchedule, BOOTH_OWNERS, BOOTH_ROLES, KHANS, boothRoleLabel, khanName, boothOwnerLabel, boothPlace, boothTagCode, boothTagOn, boothProgress, removeBoothSchedule, saveBoothSchedule,
  fetchScheduleAnswers, decideScheduleRequest, undoScheduleDecision, type RequestDecisionInput, type ScheduleDecision, type ScheduleAnswers, type ScheduleAnswerStatus,
  type BoothPlan, type BoothPlanLine, type BoothRole, type BoothScheduleInput, type BoothStatus,
  type KrpCounts, type KrpData, type KrpLogRow, type KrpMarket, type KrpPage, type KrpReport, type KrpScheduleLine, type KrpStaff,
} from '../services/reportsService';
import { RequestReview, RequestStrip, decisionText, hoursOnDay, teamOnDay, type OpenRequest, type SchedKind, type SchedLine } from './ScheduleRequests';
import { TEAM_REQ_CHANGED } from '../utils/teamRequests';
import { AreaEntries, AreaField, KmlUpload, areaTime, type AreaDraft } from './MarketArea';
import { PIN_KINDS, fetchAreaEntries, fetchMarketAreas, saveArea, type AreaMarket, type EntryList } from '../services/marketAreaService';
import { dayLong, rangeLong } from '../utils/reportPeriods';
import { safeMapLink } from '../utils/mapLink';
import { addDaysYmd, todayPP } from '../utils/time';
import { shareRequest, tabDataById } from '../utils/tabData';
import { ReportStatus } from './ReportStatus';
import { usePager, type Pager as PagerState } from '../utils/usePager';
import { downloadXlsx, type XRow, type XSheet } from '../utils/xlsx';

type TabId = 'summary' | 'markets' | 'schedule' | 'booth' | 'branch' | 'log';
const TABS: Array<{ id: TabId; label: string; icon: React.ElementType }> = [
  { id: 'markets', label: 'Markets', icon: MapPinned },
  { id: 'schedule', label: 'Schedule', icon: CalendarRange },
  { id: 'booth', label: 'Booth Events', icon: Store },
  { id: 'branch', label: 'By Branch', icon: Building2 },
  { id: 'summary', label: 'Summary', icon: LayoutGrid },   // (20 Dec 2026) last tab
  // (19 Dec 2026) the Merchant Log tab is no longer shown on the page; the Excel download still has the Merchant Log sheet
];
type RangeId = 'all' | 'month' | 'lastmonth' | 'custom';
const DEPT = 'Merchant Support Department';
const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
const zero: KrpCounts = { replaced: 0, new: 0, good: 0, competitor: 0, issue: 0, declined: 0, visited: 0 };

// (19 Dec 2026) kept while the portal is open (not only while this page is shown): coming back to the page shows the last
// result at once; one older than 2 minutes is shown too and refreshed quietly. Refresh and every save ask the server again.
const KRP_CACHE_MS = 2 * 60 * 1000;
type KrpCached = { at: number; data: KrpData; report: KrpReport; booths: BoothPlan | null; boothErr: string };
const krpCache = new Map<string, KrpCached>();
const areaCache = new Map<string, { at: number; list: AreaMarket[] }>();   // market areas, kept the same way
// (20 Dec 2026) first open lands on Markets; after that the last tab and date range are remembered while the portal is open.
const krpView: { tab: TabId; rangeId: RangeId; custom: { from: string; to: string } | null } = { tab: 'markets', rangeId: 'all', custom: null };
const krpKey = (r: { from: string; to: string }) => `${r.from}|${r.to}`;
function keepKrp(key: string, got: KrpPage): number {
  const at = Date.now() - got.age * 1000;
  krpCache.delete(key); krpCache.set(key, { at, data: got.data, report: got.report, booths: got.booths, boothErr: got.booth_error });
  if (krpCache.size > 12) krpCache.delete(krpCache.keys().next().value as string);
  return at;
}
let krpSaves = 0;   // a result asked for before a save is not kept
const quickKrp = (r: { from: string; to: string }) => shareRequest(`krp|${krpKey(r)}`, async () => {
  const n = krpSaves, got = await fetchKrpPage(r.from, r.to, true);
  if (n === krpSaves) keepKrp(krpKey(r), got);
  return got;
});
function krpRange(id: RangeId, custom: { from: string; to: string }): { from: string; to: string } {
  const t = todayPP(), [Y, M] = t.split('-').map(Number);
  const first = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`;
  if (id === 'month') return { from: first(Y, M), to: t };
  if (id === 'lastmonth') { const y = M === 1 ? Y - 1 : Y, m = M === 1 ? 12 : M - 1; return { from: first(y, m), to: addDaysYmd(first(Y, M), -1) }; }
  if (id === 'custom') return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
  return { from: '', to: '' };
}
tabDataById.set('khqr_refreshment', () => {   // the pointer is on the menu item: read the dates the page will open with
  const r = krpRange(krpView.rangeId, krpView.custom || { from: todayPP().slice(0, 8) + '01', to: todayPP() });
  if (!krpCache.has(krpKey(r))) quickKrp(r).catch(() => {});
});

interface Props {
  role: UserRole; theme?: ThemeMode; triggerToast?: (msg: string) => void;
  /** (23 Dec 2026) an alert was opened: show this tab */
  openTab?: { tab: 'schedule' | 'booth'; at: number } | null;
  /** new change requests / declines not seen yet; a tab that is opened reports them as seen */
  newRequests?: { market: number; booth: number }; onSeen?: (kind: 'market' | 'booth') => void;
}
let openedAt = 0; // the last alert followed, so coming back to the page keeps the tab chosen by hand

export const KhqrRefreshmentTab: React.FC<Props> = ({ role, theme = 'light', triggerToast, openTab, newRequests, onSeen }) => {
  const isLight = theme === 'light';
  const allowed = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const [tab, setTab] = useState<TabId>(krpView.tab);
  const [rangeId, setRangeId] = useState<RangeId>(krpView.rangeId);
  const [custom, setCustom] = useState(() => krpView.custom || { from: todayPP().slice(0, 8) + '01', to: todayPP() });
  useEffect(() => { Object.assign(krpView, { tab, rangeId, custom }); }, [tab, rangeId, custom]);
  useEffect(() => { if (openTab && openTab.at > openedAt) { openedAt = openTab.at; setTab(openTab.tab); } }, [openTab]);
  const newHere = tab === 'schedule' ? newRequests?.market || 0 : tab === 'booth' ? newRequests?.booth || 0 : 0;
  const [data, setData] = useState<KrpData | null>(null);
  const [report, setReport] = useState<KrpReport | null>(null);
  const [log, setLog] = useState<KrpLogRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);   // any read on the way, also a quiet one
  const [shown, setShown] = useState<{ key: string; at: number } | null>(null);   // the dates the figures on the page belong to
  const [logLoading, setLogLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [zone, setZone] = useState('');
  const [status, setStatus] = useState('');
  const [logOutcome, setLogOutcome] = useState('');
  const [editMarket, setEditMarket] = useState<Partial<KrpMarket> | null>(null);
  const [editLine, setEditLine] = useState<Partial<KrpScheduleLine> | null>(null);
  const [saving, setSaving] = useState(false);
  const [booths, setBooths] = useState<BoothPlan | null>(null);
  const [boothErr, setBoothErr] = useState('');
  const [editBooth, setEditBooth] = useState<Partial<BoothScheduleInput> | null>(null);
  const [answers, setAnswers] = useState<ScheduleAnswers | null>(null);
  const [review, setReview] = useState<{ kind: SchedKind; r: OpenRequest } | null>(null);
  const [undoing, setUndoing] = useState<number | null>(null);
  const [areas, setAreas] = useState<AreaMarket[] | null>(null);
  const [areaDraft, setAreaDraft] = useState<AreaDraft | null>(null);
  const [areaView, setAreaView] = useState<{ market: AreaMarket; first: EntryList } | null>(null);
  const [kmlOpen, setKmlOpen] = useState(false);

  const range = useMemo(() => krpRange(rangeId, custom), [rangeId, custom]);

  // fresh = true (Refresh, Try again, after a save): always ask the server, with the loading signs.
  // Otherwise a kept result shows at once; one older than 2 minutes is refreshed in the background without loading signs.
  // The last request wins: an older, slower answer is ignored.
  const seq = useRef(0);
  const load = useCallback(async (fresh = false) => {
    if (!allowed) return;
    const key = krpKey(range);
    const my = ++seq.current;
    setLog(null);
    const hit = krpCache.get(key);
    if (!fresh && hit) {
      setData(hit.data); setReport(hit.report); setBooths(hit.booths); setBoothErr(hit.boothErr); setError(''); setLoading(false); setShown({ key, at: hit.at });
      if (Date.now() - hit.at < KRP_CACHE_MS) { setBusy(false); return; }
    } else {
      if (fresh) { krpSaves++; krpCache.clear(); areaCache.clear(); } // a save can change every date range, so none of the kept results is used again
      setLoading(true); setError('');
    }
    setBusy(true);
    try {
      // (26 Dec 2026) first open of a date range: the last result from the database shows at once; an older one is then
      // refreshed (the Refresh button says Loading until the fresh figures are in)
      let got = !fresh && !hit ? await quickKrp(range) : await fetchKrpPage(range.from, range.to, false);
      const show = () => {
        if (my !== seq.current) return;   // (a newer read, for example after a save, has taken over)
        setShown({ key, at: keepKrp(key, got) });
        setData(got.data); setReport(got.report); setBooths(got.booths); setBoothErr(got.booth_error);
      };
      show();
      if (got.age * 1000 >= KRP_CACHE_MS && my === seq.current) { got = await fetchKrpPage(range.from, range.to, false); show(); }
    } catch (e: any) { if (my === seq.current) setError(String(e?.message || e)); } finally { if (my === seq.current) { setLoading(false); setBusy(false); } }
  }, [allowed, range]);
  useEffect(() => { void load(); }, [load]);

  // (25 Dec 2026, SQL 56) market areas: read after the page's own figures and only for Markets, so nothing waits for them.
  // Without SQL 56 the page works as before (no area columns).
  const areaSeq = useRef(0);
  const areasWanted = tab === 'markets';
  useEffect(() => {
    if (!allowed || !data || !areasWanted || loading) return;   // once per load, after the fresh figures
    const k = krpKey(range), hit = areaCache.get(k), my = ++areaSeq.current;
    if (hit) { setAreas(hit.list); if (Date.now() - hit.at < KRP_CACHE_MS) return; }
    fetchMarketAreas(range).then(({ markets: list }) => {
      if (areaCache.size > 11) areaCache.clear();
      areaCache.set(k, { at: Date.now(), list });
      if (my === areaSeq.current) setAreas(list);
    }, () => { if (my === areaSeq.current && !hit) setAreas(null); });
  }, [allowed, data, range, areasWanted, loading]);
  const areaOf = useMemo(() => (areas ? new Map(areas.map((a) => [a.id, a])) : null), [areas]);

  // (22 Dec 2026, SQL 33) Today's answers from the app: read with the page, then every minute while Schedule or Booth
  // Events is open and the window is shown. Without SQL 33 the page works as before (no Today column).
  const loadAnswers = useCallback(async () => {
    if (!allowed) return;
    try { setAnswers(await fetchScheduleAnswers()); } catch { setAnswers(null); }
  }, [allowed]);
  useEffect(() => { void loadAnswers(); }, [loadAnswers, data]);
  useEffect(() => {
    if (tab !== 'schedule' && tab !== 'booth') return;
    const t = window.setInterval(() => { if (!document.hidden) void loadAnswers(); }, 60_000);
    return () => window.clearInterval(t);
  }, [tab, loadAnswers]);
  // a new request on the open tab: its answers are read again, then it counts as seen (the alert card stays until dismissed)
  useEffect(() => {
    if (!newHere) return;
    const seen = () => { if (document.hidden) return; void loadAnswers(); onSeen?.(tab === 'booth' ? 'booth' : 'market'); };
    const t = window.setTimeout(seen, 1500); // after the alert card has been shown
    document.addEventListener('visibilitychange', seen);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', seen); };
  }, [newHere, tab, loadAnswers, onSeen]);
  const answerOf = useMemo(() => {
    const m = new Map<string, { status: ScheduleAnswerStatus; note: string }>(), d = new Map<string, number>();
    (answers?.rows || []).forEach((r) => m.set(`${r.kind}|${r.schedule_id}|${r.staff_id}`, { status: r.status, note: r.note }));
    (answers?.accepted_days || []).forEach((r) => d.set(`${r.kind}|${r.schedule_id}|${r.staff_id}`, r.days));
    return answers ? { get: (k: string) => m.get(k) || { status: 'PENDING' as ScheduleAnswerStatus, note: '' }, days: (k: string) => d.get(k) || 0, today: answers.today,
      team: (kind: SchedKind, l: { id: number; staff_ids: string[]; start_date: string; end_date: string }) => teamOnDay(answers.changes, kind, l, answers.today),
      hours: (kind: SchedKind, id: number, sid: string) => hoursOnDay(answers.changes, kind, id, sid, answers.today) } : null;
  }, [answers]);

  const loadLog = useCallback(async () => {
    setLogLoading(true);
    try { setLog(await fetchKrpLog({ from: range.from, to: range.to })); } catch (e: any) { setError(String(e?.message || e)); } finally { setLogLoading(false); }
  }, [range]);
  useEffect(() => { if (tab === 'log' && log === null && !logLoading && report) void loadLog(); }, [tab, log, logLoading, report, loadLog]);

  const canEdit = !!data?.can_edit;
  const sameView = shown?.key === krpKey(range), dim = data && !sameView ? 'opacity-60' : '';   // only figures of other dates are dimmed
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
  // an earlier result is on the page and the fresh one is on its way: a line opened now could hold values someone has changed since
  const waitFresh = () => {
    if (!busy || !shown || Date.now() - shown.at < KRP_CACHE_MS) return false;
    triggerToast?.('The latest figures are loading. Please try again in a moment.');
    return true;
  };
  const openMarket = (m: Partial<KrpMarket>) => { if (m.id && waitFresh()) return; setAreaDraft(null); setEditMarket(m); };
  const doSaveMarket = async () => {
    if (!editMarket) return;
    setSaving(true);
    try {
      if (editMarket.id && areaDraft?.changed) {   // first the area: when it is refused, nothing of the window is saved
        await saveArea(editMarket.id, areaDraft.ring, areaDraft.was);
        setAreaDraft(null); areaCache.clear();
      }
      await saveKrpMarket(editMarket);
      triggerToast?.(`Market saved: ${editMarket.name}`);
      setEditMarket(null); await load(true);
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setSaving(false); }
  };
  const [deleting, setDeleting] = useState<number | null>(null);
  const doRemoveMarket = async (m: { id: number; name: string; tag: string }) => {
    if (deleting !== null) return;
    if (!window.confirm(`Delete this market?\n\n${m.name} · ${m.tag}\n\nIt leaves the portal and the staff Tag list, with its saved area. Submitted entries are kept. This cannot be undone.`)) return;
    setDeleting(m.id);
    try { await removeKrpMarket(m.id); triggerToast?.(`Market deleted: ${m.name}`); await load(true); } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setDeleting(null); }
  };
  const doSaveLine = async () => {
    if (!editLine) return;
    setSaving(true);
    try {
      await saveKrpSchedule({ id: editLine.id, market_id: Number(editLine.market_id), start_date: editLine.start_date || '', end_date: editLine.end_date || '', staff_ids: editLine.staff_ids || [], note: editLine.note || '' });
      triggerToast?.('Schedule saved.');
      setEditLine(null); await load(true);
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setSaving(false); }
  };
  const doRemoveLine = async (l: KrpScheduleLine) => {
    const m = marketById.get(l.market_id);
    if (!window.confirm(`Remove this schedule line?\n\n${m?.name || 'Market'} · ${rangeLong(l.start_date, l.end_date)} · ${l.staff_ids.length} staff\n\nThe staff's entries are kept; they no longer count for this market on these days.`)) return;
    try { await removeKrpSchedule(l.id); triggerToast?.('Schedule line removed.'); await load(true); } catch (e: any) { triggerToast?.(String(e?.message || e)); }
  };

  const doSaveBooth = async () => {
    if (!editBooth) return;
    setSaving(true);
    try {
      await saveBoothSchedule(editBooth as BoothScheduleInput);
      triggerToast?.(`Booth saved: ${editBooth.name}`);
      setEditBooth(null); await load(true);
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setSaving(false); }
  };
  const doRemoveBooth = async (b: BoothPlanLine) => {
    if (!window.confirm(`Remove this booth from the plan?\n\n${b.name} · ${b.tag} · ${rangeLong(b.start_date, b.end_date)} · ${b.staff_ids.length} staff\n\nSubmitted Booth Events are kept.`)) return;
    try { await removeBoothSchedule(b.id); triggerToast?.('Booth removed from the plan.'); await load(true); } catch (e: any) { triggerToast?.(String(e?.message || e)); }
  };
  // (23 Dec 2026) several schedule lines or booths ticked at once: removed one after the other with the same server rule as the
  // single button. Only ticked rows that the current filters show are removed; one that fails stays ticked.
  const schedSel = useRecordSelection(), boothSel = useRecordSelection();
  const [removing, setRemoving] = useState(false);
  const removeMany = async (ids: number[], remove: (id: number) => Promise<unknown>, sel: ReturnType<typeof useRecordSelection>, word: string) => {
    if (removing || !ids.length) return;
    setRemoving(true);
    const done: number[] = []; let err = '';
    for (const id of ids) { try { await remove(id); done.push(id); } catch (e: any) { err = err || String(e?.message || e); } }
    sel.setMany(done.map((id) => ({ id, rec: '' })), false);
    triggerToast?.(done.length === ids.length ? `${done.length} ${word}${done.length === 1 ? '' : 's'} removed.` : `${done.length} of ${ids.length} removed. ${err}`);
    try { if (done.length) await load(true); } finally { setRemoving(false); }
  };
  const doRemoveLines = (rows: typeof scheduleRows) => {
    const names = rows.slice(0, 10).map(({ l, m }) => `• ${m?.name || 'Market'} · ${rangeLong(l.start_date, l.end_date)} · ${l.staff_ids.length} staff`).join('\n');
    if (!window.confirm(`Remove ${rows.length} schedule line${rows.length === 1 ? '' : 's'}?\n\n${names}${rows.length > 10 ? `\n… and ${rows.length - 10} more` : ''}\n\nThe staff's entries are kept; they no longer count for these markets on these days.`)) return;
    void removeMany(rows.map(({ l }) => l.id), removeKrpSchedule, schedSel, 'schedule line');
  };
  const doRemoveBooths = (rows: BoothPlanLine[]) => {
    const names = rows.slice(0, 10).map((b) => `• ${b.name} · ${rangeLong(b.start_date, b.end_date)} · ${b.staff_ids.length} staff`).join('\n');
    if (!window.confirm(`Remove ${rows.length} booth${rows.length === 1 ? '' : 's'} from the plan?\n\n${names}${rows.length > 10 ? `\n… and ${rows.length - 10} more` : ''}\n\nSubmitted Booth Events are kept.`)) return;
    void removeMany(rows.map((b) => b.id), removeBoothSchedule, boothSel, 'booth');
  };
  // (22 Dec 2026) lines running today and their answers (cards over Schedule / Booth Events)
  const todayYmd = answerOf?.today || todayPP();
  const onToday = (l: { start_date: string; end_date: string }) => !!answerOf && l.start_date <= todayYmd && todayYmd <= l.end_date;
  const schedToday = useMemo(() => {
    const ls = scheduleRows.map((r) => r.l).filter((l) => !!answerOf && l.start_date <= todayYmd && todayYmd <= l.end_date);
    const team = (l: (typeof ls)[number]) => answerOf?.team('market', l) || l.staff_ids;
    return { n: ls.reduce((a, l) => a + team(l).length, 0), c: sumCounts(ls.map((l) => answerCounts(answerOf, 'market', l.id, team(l)))) };
  }, [scheduleRows, answerOf, todayYmd]);
  const boothRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (booths?.booths || []).filter((b) =>
      (!q || `${b.name} ${b.tag} ${b.location || ''} ${boothOwnerLabel(b)} ${b.staff_ids.map((id) => staffById.get(id)?.name || id).join(' ')}`.toLowerCase().includes(q))
      && (!zone || b.staff_ids.some((id) => staffById.get(id)?.zone_lead === zone)));
  }, [booths, search, zone, staffById]);

  // (23 Dec 2026, SQL 43) today's open requests, approved changes, and the decision on one request
  const marketLines = useMemo<SchedLine[]>(() => (data?.schedule || []).map((l) => ({ ...l, name: marketById.get(l.market_id)?.name || `Market ${l.market_id}` })), [data, marketById]);
  const boothLines = useMemo<SchedLine[]>(() => booths?.booths || [], [booths]);
  const canDecide = canEdit && !!answers?.decisions;
  const openRequests = (kind: SchedKind, lines: SchedLine[]): OpenRequest[] => (canDecide && answers ? answers.rows : []).flatMap((a) => {
    const line = a.kind === kind && (a.status === 'CHANGE_REQUESTED' || a.status === 'DECLINED') ? lines.find((l) => l.id === a.schedule_id) : undefined;
    return line && teamOnDay(answers?.changes, kind, line, answers!.today).includes(a.staff_id) ? [{ line, staff_id: a.staff_id, status: a.status as OpenRequest['status'], note: a.note }] : [];
  });
  const approved = (kind: SchedKind, lines: SchedLine[]) => (canDecide && answers?.decisions || []).filter((d) => d.active && d.kind === kind && lines.some((l) => l.id === d.schedule_id));
  const afterDecision = async () => { window.dispatchEvent(new Event(TEAM_REQ_CHANGED)); await Promise.all([loadAnswers(), load(true)]); };
  const doDecide = async (d: RequestDecisionInput) => {
    setSaving(true);
    try {
      const res = await decideScheduleRequest(d);
      triggerToast?.(d.decision === 'APPROVE' ? `Approved. ${res.text}` : 'Not approved. The staff member is asked to answer again.');
      setReview(null); await afterDecision();
    } catch (e: any) { triggerToast?.(String(e?.message || e)); void loadAnswers(); } finally { setSaving(false); }
  };
  const doUndo = async (d: ScheduleDecision) => {
    const who = staffById.get(d.staff_id)?.name || d.staff_id;
    if (!window.confirm(`Undo this change?\n\n${who} returns to the original schedule from today on. Days already worked stay as they were.`)) return;
    setUndoing(d.id);
    try { await undoScheduleDecision(d.id); triggerToast?.(`Change undone: ${who}`); await afterDecision(); } catch (e: any) { triggerToast?.(String(e?.message || e)); void loadAnswers(); } finally { setUndoing(null); }
  };
  const strip = (kind: SchedKind) => {
    const lines = kind === 'market' ? marketLines : boothLines;
    return <RequestStrip requests={openRequests(kind, lines)} decisions={approved(kind, lines)} lines={lines} staffById={staffById} isLight={isLight} muted={muted} btn={btn} btnPrimary={btnPrimary}
      undoing={undoing} onReview={(r) => setReview({ kind, r })} onUndo={(d) => void doUndo(d)} />;
  };

  const schedTicked = scheduleRows.filter(({ l }) => schedSel.sel.has(l.id));
  const marketsPg = usePager(markets.length, [range.from, range.to, search, zone, status], tab);
  const schedulePg = usePager(scheduleRows.length, [range.from, range.to, search, zone, status], tab);
  const boothPg = usePager(boothRows.length, [range.from, range.to, search, zone], tab);
  const branchPg = usePager(branches.length, [range.from, range.to, zone], tab);
  const logPg = usePager(logRows.length, [range.from, range.to, search, logOutcome], tab);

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
    // (SQL 43) an approved change is written in the Note of that person's row; a replacement or moved person gets a row with the own dates
    const nameOf = (id: string) => staffById.get(id)?.name || id, placeOf = (id: number) => marketLines.find((x) => x.id === id)?.name || '';
    const decs = (answers?.decisions || []).filter((d) => d.kind === 'market');
    scheduleRows.forEach(({ l, m }) => l.staff_ids.forEach((id) => {
      const s = staffById.get(id), chg = decs.filter((d) => d.schedule_id === l.id && d.staff_id === id).map((d) => decisionText(d, nameOf, placeOf)).join('; ');
      ts.push({ s: 12, w: 12, c: [{ n: ++n, s: 20 }, id, s?.name || id, s?.branch || '—', s?.zone_lead || '—', dayLong(l.start_date), dayLong(l.end_date), m?.name || '', m?.tag || '', l.status, [chg, l.note].filter(Boolean).join(' · '), l.updated_by || ''] });
    }));
    decs.forEach((d) => {
      const add = (sch: number, id: string, note: string) => {
        const row = scheduleRows.find(({ l }) => l.id === sch), s = staffById.get(id);
        if (row) ts.push({ s: 12, w: 12, c: [{ n: ++n, s: 20 }, id, s?.name || id, s?.branch || '—', s?.zone_lead || '—', dayLong(d.from), dayLong(d.to), row.m?.name || '', row.m?.tag || '', row.l.status, note, d.by || ''] });
      };
      if (d.replacement_id) add(d.schedule_id, d.replacement_id, `Replacement for ${nameOf(d.staff_id)}`);
      if (d.move_to) add(d.move_to, d.staff_id, `Moved from ${placeOf(d.schedule_id)}`);
    });
    sheets.push({ name: 'Team Schedule', rows: ts, widths: [6, 10, 26, 24, 20, 12, 12, 28, 16, 12, 24, 22], freeze: 5, filter: true, filterRow: 5 });
    const bs: XRow[] = [...head('Branch Summary'), { s: 2, w: 12, c: ['No.', 'Branch', 'Zone Lead', { t: 'Staff', s: 16 }, { t: 'Markets', s: 16 }, ...cntHead] }];
    branches.forEach((b, i) => bs.push({ s: 12, w: 12, c: [{ n: i + 1, s: 20 }, b.branch, b.zone_lead || '—', { n: b.staff }, { n: b.markets }, ...cnt(b)] }));
    sheets.push({ name: 'Branch Summary', rows: bs, widths: [6, 28, 20, 8, 9, 11, 10, 11, 11, 12, 11, 13], freeze: 5, filter: true, filterRow: 5 });
    const ml: XRow[] = [...head('Merchant Log'), { s: 2, w: 14, c: ['No.', 'Date', 'Record ID', 'Staff ID', 'Field By', 'Branch', 'Market', 'Tag', 'Merchant Name', 'MID', 'Outcome / Category', 'Location', 'Khan', 'Remark'] }];
    (rows || []).forEach((r, i) => ml.push({ s: 12, w: 14, c: [{ n: i + 1, s: 20 }, dayLong(r.day), r.record_id, r.staff_id, r.staff_name, r.branch, r.market, r.tag, r.merchant || '', r.mid || '', krpOutcomeLabel(r.outcome), r.location || '', r.khan || '', r.remark || ''] }));
    sheets.push({ name: 'Merchant Log', rows: ml, widths: [7, 12, 20, 9, 24, 24, 26, 16, 28, 17, 26, 14, 16, 30], freeze: 5, filter: true, filterRow: 5 });
    // (SQL 56) the market areas, for the markets shown. Without SQL 56 or without any area: no extra sheet
    const al = areaCache.get(krpKey(range))?.list || await fetchMarketAreas(range).then((x) => x.markets, () => [] as AreaMarket[]);
    const drawn = markets.flatMap((m) => { const a = al.find((x) => x.id === m.id); return a?.ring ? [{ m, a }] : []; });
    if (drawn.length) {
      const ids = new Map(drawn.map(({ a }) => [a.id, a.name]));
      let ent: Awaited<ReturnType<typeof fetchAreaEntries>>;
      try { ent = await fetchAreaEntries({ ...range, list: 'in', limit: 20000 }); } catch (e: any) { triggerToast?.(String(e?.message || e)); return; }
      const as: XRow[] = [...head('Market Areas (pin inside the market coordinates)'), { s: 2, w: 15, c: ['No.', 'Market', 'Tag', 'Nearest Branch', ...['Merchants in Area', 'Tasks in Area', ...PIN_KINDS.map((k) => k.label), 'Estimated Merchants', 'Near the Edge', 'To Check', 'Size (m²)'].map((t) => ({ t, s: 16 })), 'Coordinates (latitude, longitude)'] }];
      drawn.forEach(({ m, a }, i) => as.push({ s: 12, w: 15, c: [{ n: i + 1, s: 20 }, a.name, a.tag, m.branch_name || '', { n: a.merchants }, { n: a.tasks }, ...PIN_KINDS.map((k) => ({ n: a[k.key] })), m.estimate == null ? '' : { n: m.estimate }, { n: a.near }, { n: a.check }, { n: a.area_m2 || 0 },
        (a.ring || []).map((c) => c.join(', ')).join('; ').slice(0, 32000)] }));
      sheets.push({ name: 'Market Areas', rows: as, widths: [6, 28, 16, 24, 11, 9, 9, 10, 10, 10, 11, 10, 9, 10, 44], freeze: 5, filter: true, filterRow: 5 });
      const ae: XRow[] = [...head('Entries in Market Areas'), { s: 2, w: 14, c: ['No.', 'Market', 'Date', 'Record ID', 'Type', 'Work', 'Merchant Name', 'MID', 'Tag', 'Staff ID', 'Staff', 'Branch', 'Latitude', 'Longitude'] }];
      let q = 0;
      ent.rows.forEach((x) => { const mk = ids.get(x.market_id); if (mk) ae.push({ s: 12, w: 14, c: [{ n: ++q, s: 20 }, mk, areaTime(x.at), x.record_id || '', PIN_KINDS.find((k) => k.id === x.kind)?.label || '', x.work, x.merchant || '', x.mid || '', x.tag || '', x.staff_id || '', x.staff || '', x.branch || '', x.lat.toFixed(6), x.lng.toFixed(6)] }); });
      sheets.push({ name: 'Area Entries', rows: ae, widths: [7, 26, 18, 20, 14, 24, 28, 17, 16, 10, 24, 24, 11, 11], freeze: 5, filter: true, filterRow: 5 });
      if (ent.total > ent.rows.length) triggerToast?.(`Area Entries has the latest ${ent.rows.length.toLocaleString()} of ${ent.total.toLocaleString()}. Choose fewer dates for the rest.`);
    }
    if (booths) {
      const bs2: XRow[] = [...head('Booth Event Schedule'), { s: 2, w: 17, c: ['No.', 'Booth Name', 'Booth Tag', 'Booth Owner', 'Start Date', 'End Date', 'Hours', 'Location', 'Status',
        { t: 'Team', s: 16 }, { t: 'Days Done', s: 16 }, { t: 'Days Missed', s: 16 }, { t: 'KHQR New', s: 16 }, { t: 'KHQR Replaced', s: 16 }, { t: 'Target (KHQR)', s: 16 }, { t: 'Target Achieved %', s: 16 }, { t: 'Merchant Visits', s: 16 }] }];
      boothRows.forEach((b, i) => {
        const pr = boothProgress(b);
        bs2.push({ s: 12, w: 17, c: [{ n: i + 1, s: 20 }, b.name, b.tag, boothOwnerLabel(b), dayLong(b.start_date), dayLong(b.end_date), b.hours, boothPlace(b), b.status,
          { n: b.staff_ids.length }, { n: b.days.filter((d) => d.status === 'Done').length }, { n: b.days.filter((d) => d.status === 'Missed').length },
          { n: b.qr_new }, { n: b.qr_rep }, b.target_khqr == null ? '' : { n: b.target_khqr }, pr == null ? '—' : { n: pr, s: 13 }, { n: b.visits }] });
      });
      sheets.push({ name: 'Booth Schedule', rows: bs2, widths: [6, 26, 18, 20, 12, 12, 13, 24, 12, 7, 9, 9, 10, 10, 10, 11, 10], freeze: 5, filter: true, filterRow: 5 });
      const bm: XRow[] = [...head('Booth Event Results by Staff'), { s: 2, w: 13, c: ['No.', 'Booth Name', 'Booth Tag', 'Dates', 'Staff ID', 'Name', 'Branch', 'Role',
        { t: 'Days Submitted', s: 16 }, { t: 'KHQR New', s: 16 }, { t: 'KHQR Replaced', s: 16 }, { t: 'Merchant Visits', s: 16 }, { t: 'QR Onboarding', s: 16 }] }];
      let k = 0;
      boothRows.forEach((b) => b.members.forEach((m) => bm.push({ s: 12, w: 13, c: [{ n: ++k, s: 20 }, b.name, b.tag, rangeLong(b.start_date, b.end_date), m.id, m.name, m.branch, boothRoleLabel(m.role) || '—',
        { n: m.days_submitted }, { n: m.qr_new }, { n: m.qr_rep }, { n: m.visits }, { n: m.onb }] })));
      sheets.push({ name: 'Booth by Staff', rows: bm, widths: [6, 26, 18, 26, 10, 26, 24, 11, 10, 10, 10, 10, 10], freeze: 5, filter: true, filterRow: 5 });
    }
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
  const thc = `${th} text-center`;
  const td = 'px-3 py-2 text-sm whitespace-nowrap';
  const rowLine = isLight ? 'border-t border-slate-100' : 'border-t border-white/5';
  const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${on
    ? 'bg-[#eaf4f2] text-[#1d5c55] border-[#c3e0da]'
    : isLight ? 'bg-white text-slate-600 border-slate-200 hover:border-slate-300' : 'bg-white/5 text-slate-300 border-white/10 hover:border-white/20'}`;
  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border shadow-2xs cursor-pointer disabled:opacity-50';
  const btnPrimary = `${btn} bg-[#eaf4f2] text-[#1d5c55] border-[#c3e0da] hover:bg-[#d5eae6] hover:text-[#144741] hover:border-[#9fd0c7]`;
  const statusPill = (s: string) => `inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
    s === 'Completed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
      : s === 'In Progress' ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
        : s === 'Scheduled' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`;

  const areaStyles = { isLight, inset, btn, btnPrimary, muted };

  const schedPage = scheduleRows.slice(schedulePg.start, schedulePg.end);
  const schedAll = schedPage.length > 0 && schedPage.every(({ l }) => schedSel.sel.has(l.id));
  const flipSchedPage = () => schedSel.setMany(schedPage.map(({ l }) => ({ id: l.id, rec: '' })), !schedAll);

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
      <td className={`${td} text-center tabular-nums font-semibold`}>{c.visited}</td>
      <td className={`${td} text-center tabular-nums`}>{c.replaced}</td>
      <td className={`${td} text-center tabular-nums`}>{c.good}</td>
      <td className={`${td} text-center tabular-nums`}>{c.new}</td>
      <td className={`${td} text-center tabular-nums`}>{c.competitor}</td>
      <td className={`${td} text-center tabular-nums`}>{c.issue}</td>
      <td className={`${td} text-center tabular-nums`}>{c.declined}</td>
    </>
  );
  const CntHead = () => (
    <>{['Visited', 'Replaced', 'Good QR', 'New QR', 'Competitor', 'KHQR Issue', 'Declined'].map((h) => <th key={h} className={`${th} text-center`}>{h}</th>)}</>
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
              Plan market teams and booth events, assign staff by date, and track KHQR coverage and merchant visits across all branches.
            </p>
          </div>
          <div className="flex items-center flex-wrap gap-2.5 shrink-0">
            <button type="button" onClick={() => void load(true)} disabled={loading}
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
          <button type="button" onClick={() => void load(true)} className="px-3 py-1.5 rounded-lg font-bold bg-rose-700 hover:bg-rose-800 text-white text-xs cursor-pointer">Try again</button>
        </div>
      )}

      <ReportStatus busy={busy} at={shown?.at ?? null} sameView={sameView} muted={muted} />
      <div className={`grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 transition-opacity duration-200 ${dim}`} aria-busy={loading}>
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

      <div className={`${card} rounded-2xl overflow-hidden transition-opacity duration-200 ${dim}`}>
        <div className={`${cardHeader} px-3 pt-3 flex flex-wrap items-end gap-1 border-b ${isLight ? 'border-slate-200' : 'border-white/10'}`} role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-t-lg border-b-2 -mb-px cursor-pointer ${tab === t.id
                ? `border-[#002F4A] dark:border-[#5cc8ff] ${navy}` : `border-transparent ${muted} hover:text-current`}`}>
              <t.icon className="w-4 h-4" aria-hidden="true" />{t.label}
              {((t.id === 'schedule' && newRequests?.market) || (t.id === 'booth' && newRequests?.booth)) ? (
                <span className="px-1.5 py-0.5 rounded-full border border-slate-200 bg-slate-100 text-slate-700 text-[10px] font-semibold leading-none tabular-nums" title="New requests from the team">{t.id === 'booth' ? newRequests.booth : newRequests.market}</span>
              ) : null}
            </button>
          ))}
          <div className="ml-auto pb-2 flex gap-2">
            {canEdit && tab === 'markets' && areas && (
              <button type="button" className={btnPrimary} onClick={() => setKmlOpen(true)}><Upload className="w-4 h-4" aria-hidden="true" />Upload KML</button>
            )}
            {canEdit && tab === 'markets' && (
              <button type="button" className={btnPrimary} onClick={() => openMarket({ market_type: 'Local', active: true })}><Plus className="w-4 h-4" aria-hidden="true" />Add Market</button>
            )}
            {booths?.can_edit && tab === 'booth' && (
              <button type="button" className={btnPrimary} onClick={() => setEditBooth({ tag_auto: true, owner: 'Branch', start_date: todayPP(), end_date: todayPP(), hours: '08:00–16:00', location: 'Phnom Penh', staff_ids: [] })}><Plus className="w-4 h-4" aria-hidden="true" />Add Booth</button>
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
                  <Bar yAxisId="l" dataKey="Visited" fill={isLight ? '#0B3D5C' : '#5cc8ff'} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={350} />
                  <Line yAxisId="r" dataKey="Coverage" unit="%" type="monotone" stroke="#10b981" strokeWidth={2} dot={{ r: 2 }} animationDuration={350} />
                </ComposedChart>
              )}
            </MeasuredChart>
            {!chart.length && <p className={`text-sm text-center ${muted}`}>{loading ? 'Loading…' : 'No scheduled markets yet. Add markets and a schedule to see results.'}</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr><th className={th}>Outcome / Category</th><th className={`${th} text-center`}>Count</th><th className={`${th} text-center`}>Share of visited</th></tr></thead>
                <tbody>
                  {KRP_OUTCOMES.map((o) => (
                    <tr key={o.k} className={rowLine}>
                      <td className={td}>{o.label}</td>
                      <td className={`${td} text-center tabular-nums`}>{(totals[o.k] || 0).toLocaleString()}</td>
                      <td className={`${td} text-center tabular-nums ${muted}`}>{totals.visited ? pct((totals[o.k] || 0) / totals.visited) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'markets' && (
          <div className="flex flex-col">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr>
                  <th className={`${th} text-center`}>No.</th><th className={th}>Market</th><th className={thc}>Type</th><th className={thc}>Tag</th><th className={th}>Nearest Branch</th><th className={thc}>Status</th><th className={thc}>Dates</th>
                  <th className={`${th} text-center`}>Staff</th><th className={`${th} text-center`}>Estimate</th>{areaOf && ['Merchants in Area', 'Tasks in Area', 'To Review'].map((h) => <th key={h} className={thc}>{h}</th>)}<CntHead /><th className={`${th} text-center`}>Coverage</th>{canEdit && <th className={thc}>Actions</th>}
                </tr></thead>
                <tbody>
                  {markets.slice(marketsPg.start, marketsPg.drawEnd).map((m, i) => (
                    <tr key={m.id} className={`${rowLine} ${m.active ? '' : 'opacity-60'}`}>
                      <td className={`${td} text-center tabular-nums ${muted}`}>{marketsPg.start + i + 1}</td>
                      <td className={td}><div className="font-medium">{m.name}</div>{(m.name_kh || !m.active) && <div className={`text-[13px] leading-snug ${muted}`}>{m.name_kh || ''}{m.active ? '' : `${m.name_kh ? ' · ' : ''}inactive`}</div>}</td>
                      <td className={`${td} text-center text-xs`}>{m.market_type || '—'}</td>
                      <td className={`${td} text-center font-mono text-xs`}>{m.tag}</td>
                      <td className={td}>{m.branch_name || '—'}{m.branch_code ? <span className={`text-[11px] ${muted}`}> ({m.branch_code})</span> : null}</td>
                      <td className={`${td} text-center`}><span className={statusPill(m.status)}>{m.status}</span>{m.zone_lead && <div className={`text-[11px] ${muted}`}>{m.zone_lead}</div>}</td>
                      <td className={`${td} text-center text-xs`}>{m.start ? rangeLong(m.start, m.end || m.start) : '—'}</td>
                      <td className={`${td} text-center tabular-nums`}>{m.staff}</td>
                      <td className={`${td} text-center tabular-nums`}>{m.estimate ?? '—'}</td>
                      {areaOf && ((a) => (a?.ring
                        ? <>
                          <td className={`${td} text-center tabular-nums font-semibold`}>{a.merchants.toLocaleString()}</td>
                          <td className={`${td} text-center tabular-nums`}><button type="button" className="underline underline-offset-2 cursor-pointer" aria-label={`View entries in ${m.name}`} onClick={() => setAreaView({ market: a, first: 'in' })}>{a.tasks.toLocaleString()}</button></td>
                          <td className={`${td} text-center tabular-nums`}>{a.near + a.check ? <button type="button" className="underline underline-offset-2 cursor-pointer" aria-label={`Review entries of ${m.name}`} onClick={() => setAreaView({ market: a, first: a.near ? 'near' : 'check' })}>{(a.near + a.check).toLocaleString()}</button> : 0}</td>
                        </>
                        : ['—', m.active ? 'No coordinates yet' : '—', '—'].map((t, k) => <td key={k} className={`${td} text-center text-xs ${muted}`}>{t}</td>)))(areaOf.get(m.id))}
                      <Cnt c={m} />
                      <td className={`${td} text-center tabular-nums font-semibold`}>{pct(krpCoverage(m, m.estimate))}</td>
                      {canEdit && (
                        <td className={td}>
                          <button type="button" aria-label={`Edit ${m.name}`} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                            onClick={() => openMarket({ ...(data?.markets.find((x) => x.id === m.id) || m) })}><Pencil className="w-4 h-4" aria-hidden="true" /></button>
                          <button type="button" aria-label={`Delete ${m.name}`} disabled={deleting !== null} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-600 cursor-pointer disabled:opacity-40"
                            onClick={() => void doRemoveMarket(m)}><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {!markets.length && <tr><td colSpan={21} className={`${td} text-center ${muted} py-8`}>{loading ? 'Loading…' : 'No markets found.'}</td></tr>}
                </tbody>
              </table>
            </div>
            <Pager pg={marketsPg} label="markets" />
          </div>
        )}

        {tab === 'schedule' && (
          <div className="flex flex-col">
            <AnswerCards c={schedToday.c} n={schedToday.n} isLight={isLight} muted={muted} />
            {strip('market')}
            {canEdit && schedTicked.length > 0 && <div className="px-3 py-3"><SelectionBar count={schedTicked.length} onClear={schedSel.clear} busy={removing} action={removing ? 'Removing…' : `Remove ${schedTicked.length} schedule${schedTicked.length === 1 ? '' : 's'}`} onDelete={() => doRemoveLines(schedTicked)} /></div>}
            <div className="overflow-x-auto">
              <table className="w-full text-center">
                <thead><tr>
                  <th className={`${th} w-[76px]`}><NoCell header box={canEdit && schedPage.length > 0 && <SelectBox light checked={schedAll} onChange={flipSchedPage} label={schedAll ? 'Unselect this page' : 'Select this page'} />} onBoxClick={canEdit && schedPage.length > 0 ? flipSchedPage : undefined}>No.</NoCell></th>
                  <th className={thc}>Market</th><th className={thc}>Tag</th><th className={thc}>Dates</th><th className={thc}>Status</th>{answerOf && <th className={thc}>Today</th>}<th className={thc}>Team (Staff Directory)</th><th className={thc}>Note</th>{canEdit && <th className={thc}>Actions</th>}</tr></thead>
                <tbody>
                  {scheduleRows.slice(schedulePg.start, schedulePg.drawEnd).map(({ l, m }, i) => (
                    <tr key={l.id} className={`${rowLine} align-middle`}>
                      <td className={td}><NoCell className={muted} onBoxClick={canEdit ? () => schedSel.toggle(l.id, '') : undefined}
                        box={canEdit && <SelectBox checked={schedSel.sel.has(l.id)} onChange={() => schedSel.toggle(l.id, '')} label={`Select ${m?.name || 'schedule'} ${rangeLong(l.start_date, l.end_date)}`} />}>{schedulePg.start + i + 1}</NoCell></td>
                      <td className={`${td} font-medium`}>{m?.name || `Market ${l.market_id}`}</td>
                      <td className={`${td} font-mono text-xs`}>{m?.tag || '—'}</td>
                      <td className={`${td} text-xs`}>{rangeLong(l.start_date, l.end_date)}</td>
                      <td className={td}>
                        <span className={statusPill(l.status)}>{l.status}</span>
                      </td>
                      {answerOf && <td className={td}>{onToday(l) ? <TodayCell c={answerCounts(answerOf, 'market', l.id, answerOf.team('market', l))} n={answerOf.team('market', l).length} isLight={isLight} /> : <span className={muted}>—</span>}</td>}
                      <td className="px-3 py-2 text-sm">
                        <div className="flex flex-wrap justify-center gap-1 mx-auto max-w-[520px]">
                          {[...new Set([...l.staff_ids, ...(onToday(l) && answerOf ? answerOf.team('market', l) : [])])].map((id) => {
                            const s = staffById.get(id), k = `market|${l.id}|${id}`, dd = answerOf ? answerOf.days(k) : 0;
                            const off = onToday(l) && !!answerOf && !answerOf.team('market', l).includes(id), a = onToday(l) && answerOf && !off ? answerOf.get(k) : null;
                            const hrs = a && answerOf ? answerOf.hours('market', l.id, id) : '';
                            return <span key={id} className={a ? answerPill(a.status) : `px-2 py-0.5 rounded-full text-[11px] ${isLight ? 'bg-slate-100' : 'bg-white/10'}`}
                              title={`${id} · ${s?.branch || ''} · ${s?.zone_lead || ''}${a ? ` · Today: ${ANSWER_LABEL[a.status]}${a.note ? ` (${a.note})` : ''}` : ''}${dd ? ` · Accepted ${dd} day${dd === 1 ? '' : 's'}` : ''}`}>{s?.name || id}{off ? ' · off today' : hrs ? ` · ${hrs}` : ''}</span>;
                          })}
                        </div>
                        {onToday(l) && answerOf && answerOf.team('market', l).map((id) => ({ id, a: answerOf.get(`market|${l.id}|${id}`) })).filter((x) => x.a.note && x.a.status !== 'ACCEPTED').map((x) => (
                          <div key={x.id} className="text-[11px] mt-1"><b>{staffById.get(x.id)?.name || x.id}</b> <span className={muted}>· {ANSWER_LABEL[x.a.status]}: {x.a.note}</span>
                            {canDecide && x.a.status !== 'PENDING' && <button type="button" className="ml-1.5 font-semibold text-[#1d5c55] dark:text-emerald-300 underline underline-offset-2 cursor-pointer"
                              onClick={() => { const r = openRequests('market', marketLines).find((o) => o.line.id === l.id && o.staff_id === x.id); if (r) setReview({ kind: 'market', r }); }}>Review</button>}</div>
                        ))}
                      </td>
                      <td className={`px-3 py-2 text-xs ${muted} max-w-[220px]`}>{l.note || '—'}</td>
                      {canEdit && (
                        <td className={td}>
                          <button type="button" aria-label="Edit schedule line" className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer" onClick={() => { if (!waitFresh()) setEditLine({ ...l }); }}><Pencil className="w-4 h-4" aria-hidden="true" /></button>
                          <button type="button" aria-label="Remove schedule line" className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-600 cursor-pointer" onClick={() => void doRemoveLine(l)}><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {!scheduleRows.length && <tr><td colSpan={(canEdit ? 8 : 7) + (answerOf ? 1 : 0)} className={`${td} text-center ${muted} py-8`}>{loading ? 'Loading…' : canEdit ? 'No schedule yet. Use Add Schedule to plan a market.' : 'No schedule yet.'}</td></tr>}
                </tbody>
              </table>
            </div>
            <Pager pg={schedulePg} label="schedules" />
          </div>
        )}

        {tab === 'branch' && (
          <div className="flex flex-col">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr><th className={th}>Branch (Staff Directory)</th><th className={th}>Zone Lead</th><th className={`${th} text-center`}>Staff</th><th className={`${th} text-center`}>Markets</th><CntHead /></tr></thead>
                <tbody>
                  {branches.slice(branchPg.start, branchPg.drawEnd).map((b) => (
                    <tr key={b.branch} className={rowLine}>
                      <td className={`${td} font-medium`}>{b.branch}</td><td className={td}>{b.zone_lead || '—'}</td>
                      <td className={`${td} text-center tabular-nums`}>{b.staff}</td><td className={`${td} text-center tabular-nums`}>{b.markets}</td><Cnt c={b} />
                    </tr>
                  ))}
                  {!branches.length && <tr><td colSpan={11} className={`${td} text-center ${muted} py-8`}>{loading ? 'Loading…' : 'No results yet.'}</td></tr>}
                </tbody>
              </table>
            </div>
            <Pager pg={branchPg} label="branches" />
          </div>
        )}

        {tab === 'booth' && (
          <BoothPanel strip={strip('booth')} rows={boothRows} pg={boothPg} plan={booths} error={boothErr} loading={loading} staffById={staffById} isLight={isLight} answerOf={answerOf}
            th={th} td={td} rowLine={rowLine} muted={muted} onEdit={(b) => !waitFresh() && setEditBooth({ ...b, target_khqr: b.target_khqr ?? '', owner_other: b.owner_other || '', location: b.location || '', khan: khanName(b.khan), map_link: b.map_link || '', note: b.note || '' })}
            onRemove={(b) => void doRemoveBooth(b)} sel={boothSel} onRemoveMany={doRemoveBooths} removing={removing} />
        )}

        {tab === 'log' && (
          <div className="flex flex-col">
            <div className="p-3 flex flex-wrap gap-2 items-center">
              <select value={logOutcome} onChange={(e) => setLogOutcome(e.target.value)} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} aria-label="Outcome">
                <option value="">All outcomes</option>{KRP_OUTCOMES.map((o) => <option key={o.k} value={o.k}>{o.label}</option>)}
              </select>
              <span className={`text-xs ${muted}`}>{logLoading ? 'Loading…' : `${logRows.length.toLocaleString()} entries`}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr><th className={th}>Date</th><th className={th}>Market</th><th className={th}>Field By</th><th className={th}>Branch</th><th className={th}>Merchant</th><th className={th}>MID</th><th className={th}>Outcome</th><th className={th}>Remark</th></tr></thead>
                <tbody>
                  {logRows.slice(logPg.start, logPg.drawEnd).map((r) => (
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
            <Pager pg={logPg} label="entries" />
          </div>
        )}
      </div>
      <p className={`text-[11px] px-1 ${muted}`}>
        Counts entries tagged with the market during its schedule. Each merchant (MID) counts once.{areaOf && tab === 'markets' ? ' The Area columns count work with its pin inside the market coordinates, with or without a Tag.' : ''}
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
            {editMarket.id && areaOf?.get(editMarket.id)
              ? <AreaField key={editMarket.id} market={areaOf.get(editMarket.id) as AreaMarket} onDraft={setAreaDraft} {...areaStyles} />
              : areaOf && !editMarket.id ? <p className={`sm:col-span-2 text-xs ${muted}`}>Save the market first, then open it again to add its area coordinates.</p> : null}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" className={btn} onClick={() => setEditMarket(null)} disabled={saving}>Cancel</button>
            <button type="button" className={btnPrimary} onClick={() => void doSaveMarket()} disabled={saving || !editMarket.name || !editMarket.tag || areaDraft?.ok === false}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </Modal>
      )}

      {kmlOpen && areas && <KmlUpload markets={areas} {...areaStyles} onClose={(n) => { setKmlOpen(false); if (n) { triggerToast?.(`${n} market ${n === 1 ? 'area' : 'areas'} saved.`); void load(true); } }} />}
      {areaView && areas && <AreaEntries market={areaView.market} first={areaView.first} range={range} period={range.from ? rangeLong(range.from, range.to) : 'all dates'} markets={areas} {...areaStyles}
        onClose={(changed) => { setAreaView(null); if (changed) void load(true); }} />}

      {review && data && answers && (
        <Modal title="Review request" onClose={() => !saving && setReview(null)} isLight={isLight}>
          <RequestReview kind={review.kind} request={review.r} lines={review.kind === 'market' ? marketLines : boothLines} staff={data.staff} changes={answers.changes} today={answers.today} saving={saving}
            onDecide={(d) => void doDecide(d)} onClose={() => setReview(null)} isLight={isLight} inset={inset} btn={btn} btnPrimary={btnPrimary} muted={muted} />
        </Modal>
      )}

      {editBooth && data && (
        <BoothModal booth={editBooth} setBooth={setEditBooth} data={data} saving={saving} onSave={() => void doSaveBooth()} onClose={() => !saving && setEditBooth(null)}
          isLight={isLight} inset={inset} btn={btn} btnPrimary={btnPrimary} muted={muted} />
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
  const selectedMarket = data.markets.find((m) => m.id === line.market_id);
  const marketsShown = data.markets.filter((m) => (m.active || m.id === line.market_id) && (!mq.trim() || `${m.name} ${m.name_kh || ''} ${m.tag}`.toLowerCase().includes(mq.trim().toLowerCase())));
  const toggle = (id: string) => setLine((l) => {
    const s = new Set(l?.staff_ids || []);
    if (s.has(id)) s.delete(id); else s.add(id);
    return { ...l, staff_ids: [...s] };
  });
  return (
    <Modal title={line.id ? 'Edit Schedule' : 'Add Schedule'} onClose={onClose} isLight={isLight}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs">
            Market * {selectedMarket && <span className={muted}>({selectedMarket.name} · {selectedMarket.tag})</span>}
          </span>
          <input value={mq} onChange={(e) => setMq(e.target.value)} placeholder="Type to find a market" aria-label="Search market" className={`${inset} rounded-lg px-2.5 py-2 text-sm`} />
          <div role="listbox" aria-label="Market" className={`max-h-40 overflow-y-auto rounded-lg border ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
            {marketsShown.map((m) => {
              const active = line.market_id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => setLine((l) => ({ ...l, market_id: m.id }))}
                  className={`w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer transition-colors ${
                    active
                      ? isLight ? 'bg-[#E3EEF6] text-[#002F4A] font-semibold' : 'bg-white/15 text-white font-semibold'
                      : isLight ? 'hover:bg-slate-50' : 'hover:bg-white/5'
                  }`}
                >
                  <Check className={`w-3.5 h-3.5 shrink-0 ${active ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />
                  <span className="flex-1 truncate">{m.name}</span>
                  <span className={`text-[11px] font-mono shrink-0 ${muted}`}>{m.tag}</span>
                </button>
              );
            })}
            {!marketsShown.length && <p className={`px-3 py-4 text-sm ${muted}`}>No markets found.</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col text-xs gap-1">Start date *<input type="date" value={line.start_date || ''} onChange={(e) => setLine((l) => ({ ...l, start_date: e.target.value }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} /></label>
          <label className="flex flex-col text-xs gap-1">End date *<input type="date" value={line.end_date || ''} min={line.start_date} onChange={(e) => setLine((l) => ({ ...l, end_date: e.target.value }))} className={`${inset} rounded-lg px-2.5 py-2 text-sm`} /></label>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs">Team * <span className={muted}>({picked.size} selected · from the Staff Directory)</span></span>
          <TeamSearch ids={line.staff_ids || []} staff={data.staff} q={q} setQ={setQ} onRemove={toggle} isLight={isLight} inset={inset} muted={muted} />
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

const boothPill = (st: BoothStatus) => `inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
  st === 'Done' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
    : st === 'In Progress' ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
      : st === 'Missed' ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'}`;

/** (22 Dec 2026, SQL 33) Today's answer of one staff member, as the app shows it. */
type AnswerOf = {
  get: (k: string) => { status: ScheduleAnswerStatus; note: string }; days: (k: string) => number; today: string;
  /** (SQL 43) who works on the line today, and one person's own hours today */
  team: (kind: SchedKind, l: { id: number; staff_ids: string[]; start_date: string; end_date: string }) => string[]; hours: (kind: SchedKind, id: number, sid: string) => string;
} | null;
const ANSWER_LABEL: Record<ScheduleAnswerStatus, string> = { ACCEPTED: 'Accepted', CHANGE_REQUESTED: 'Change requested', DECLINED: 'Declined', PENDING: 'Pending' };
const answerPill = (st: ScheduleAnswerStatus) => `inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
  st === 'ACCEPTED' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
    : st === 'CHANGE_REQUESTED' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
      : st === 'DECLINED' ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
        : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`;
/** Today's answers of one schedule line: counts by answer. */
const answerCounts = (ans: AnswerOf, kind: 'market' | 'booth', id: number, ids: string[]) => {
  const c: Record<ScheduleAnswerStatus, number> = { ACCEPTED: 0, CHANGE_REQUESTED: 0, DECLINED: 0, PENDING: 0 };
  if (ans) ids.forEach((sid) => { c[ans.get(`${kind}|${id}|${sid}`).status] += 1; });
  return c;
};
/** The "Today" cell: 2/3 accepted with a bar, then what needs a look. */
const TodayCell: React.FC<{ c: Record<ScheduleAnswerStatus, number>; n: number; isLight: boolean }> = ({ c, n, isLight }) => (
  <div className="min-w-[130px] max-w-[200px] mx-auto text-center">
    <div className="text-xs"><b className="tabular-nums">{c.ACCEPTED}/{n}</b> accepted</div>
    <div className={`h-1.5 mt-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-100' : 'bg-white/10'}`}><div className="h-full rounded-full bg-emerald-500" style={{ width: `${n ? (c.ACCEPTED / n) * 100 : 0}%` }} /></div>
    <div className="flex flex-wrap justify-center gap-1 mt-1">
      {c.CHANGE_REQUESTED > 0 && <span className={answerPill('CHANGE_REQUESTED')}>{c.CHANGE_REQUESTED} change</span>}
      {c.DECLINED > 0 && <span className={answerPill('DECLINED')}>{c.DECLINED} declined</span>}
      {c.PENDING > 0 && <span className={answerPill('PENDING')}>{c.PENDING} pending</span>}
    </div>
  </div>
);
/** Cards over Schedule / Booth Events: everyone scheduled today and their answers. */
const AnswerCards: React.FC<{ c: Record<ScheduleAnswerStatus, number>; n: number; isLight: boolean; muted: string }> = ({ c, n, isLight, muted }) => {
  if (!n) return null;
  const card = `rounded-xl border px-3 py-2 ${isLight ? 'bg-white border-slate-200' : 'bg-white/[0.03] border-white/10'}`;
  const items: [string, number, string][] = [['Staff scheduled today', n, ''], ['Accepted', c.ACCEPTED, 'text-emerald-700 dark:text-emerald-300'],
    ['Change requests', c.CHANGE_REQUESTED, 'text-amber-700 dark:text-amber-300'], ['Declined', c.DECLINED, 'text-rose-700 dark:text-rose-300'], ['No answer yet', c.PENDING, '']];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 px-3 py-4" aria-label="Today's answers from the app">
      {items.map(([t, v, cl]) => <div key={t} className={card}><div className={`text-xl font-bold tabular-nums ${cl}`}>{v}</div><div className={`text-[11px] ${muted}`}>{t}</div></div>)}
    </div>
  );
};
const sumCounts = (list: Record<ScheduleAnswerStatus, number>[]) => list.reduce((a, c) => ({ ACCEPTED: a.ACCEPTED + c.ACCEPTED,
  CHANGE_REQUESTED: a.CHANGE_REQUESTED + c.CHANGE_REQUESTED, DECLINED: a.DECLINED + c.DECLINED, PENDING: a.PENDING + c.PENDING }), { ACCEPTED: 0, CHANGE_REQUESTED: 0, DECLINED: 0, PENDING: 0 });

/** (23 Dec 2026) The slim progress line of an opened booth. Its colour follows the progress: blue on track, amber a day was missed, green complete. */
type LineTone = 'blue' | 'amber' | 'green';
const LINE_TONE: Record<LineTone, string> = { blue: 'bg-sky-600', amber: 'bg-amber-500', green: 'bg-emerald-600' };
const ProgressLine: React.FC<{ value: number; total: number; tone: LineTone; isLight: boolean; label: string }> = ({ value, total, tone, isLight, label }) => (
  <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} data-tone={tone}
    className={`h-1.5 flex-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-200/80' : 'bg-white/10'}`}>
    <div className={`h-full rounded-full transition-[width,background-color] duration-300 ${LINE_TONE[tone]}`} style={{ width: `${total ? Math.min(100, (value / total) * 100) : 0}%` }} />
  </div>
);
/** a member is behind when the booth missed a day (nobody submitted), or fewer days are submitted than have passed (today is still open) */
const memberTone = ({ days_submitted: submitted, planned, planned_past: past }: BoothPlanLine['members'][number], b: BoothPlanLine): LineTone => (
  submitted >= (planned ?? b.days.length) ? 'green'
    : past != null && planned !== b.days.length ? (submitted < past ? 'amber' : 'blue') // (SQL 43) own days: after an approved change
    : b.days.some((d) => d.status === 'Missed') || submitted < b.days.filter((d) => d.status === 'Done').length ? 'amber' : 'blue');
const BoothDayLine: React.FC<{ b: BoothPlanLine; isLight: boolean; muted: string }> = ({ b, isLight, muted }) => {
  const n = b.days.length, left = b.days.filter((d) => d.status === 'Scheduled').length, at = n - left;
  const done = b.days.filter((d) => d.status === 'Done').length, missed = b.days.filter((d) => d.status === 'Missed');
  const names = missed.slice(0, 5).map((d) => dayLong(d.day).slice(0, 6)).join(', ') + (missed.length > 5 ? ` +${missed.length - 5}` : '');
  const pct = n ? Math.round((at / n) * 100) : 0;
  const parts = [done && `${done} done`, missed.length && `${missed.length} missed (${names})`, left && at && `${left} to come`].filter(Boolean).join(' · ');
  return (
    <div className={`rounded-xl border px-5 py-4 mb-3 ${isLight ? 'bg-white border-slate-200' : 'bg-white/[0.03] border-white/10'}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mb-3">
        <span className="text-base font-bold">{at ? `Day ${at} of ${n}` : `Not started · ${n} day${n === 1 ? '' : 's'}`}</span>
        <span className={`text-xs ${muted}`}>{parts}</span>
        <span className="ml-auto text-base font-bold tabular-nums">{pct}%</span>
      </div>
      <div className="flex"><ProgressLine value={at} total={n} tone={missed.length ? 'amber' : at === n && done === n ? 'green' : 'blue'} isLight={isLight} label={`${b.name}: booth days`} /></div>
      <div className={`flex justify-between mt-2 text-xs ${muted}`}><span>{dayLong(b.start_date)}</span><span>{dayLong(b.end_date)}</span></div>
    </div>
  );
};

/** (18 Dec 2026) Booth Events: the booths planned in the portal against what each team submitted (Performance Report rules). */
const BoothPanel: React.FC<{
  rows: BoothPlanLine[]; pg: PagerState; plan: BoothPlan | null; error: string; loading: boolean; staffById: Map<string, { name: string; branch: string | null; zone_lead: string | null }>;
  isLight: boolean; th: string; td: string; rowLine: string; muted: string; onEdit: (b: BoothPlanLine) => void; onRemove: (b: BoothPlanLine) => void; answerOf: AnswerOf;
  sel: ReturnType<typeof useRecordSelection>; onRemoveMany: (rows: BoothPlanLine[]) => void; removing: boolean; strip: React.ReactNode;
}> = ({ rows, pg, plan, error, loading, staffById, isLight, th, td, rowLine, muted, onEdit, onRemove, answerOf, sel, onRemoveMany, removing, strip }) => {
  const [open, setOpen] = useState<number | null>(null);
  const canEdit = !!plan?.can_edit;
  // (22 Dec 2026, SQL 33) today's answers of the booths running today
  const today = answerOf?.today || '';
  const onToday = (b: BoothPlanLine) => !!answerOf && b.start_date <= today && today <= b.end_date;
  const tot = useMemo(() => {
    const ls = rows.filter((b) => !!answerOf && b.start_date <= today && today <= b.end_date);
    const team = (b: BoothPlanLine) => answerOf?.team('booth', b) || b.staff_ids;
    return { n: ls.reduce((a, b) => a + team(b).length, 0), c: sumCounts(ls.map((b) => answerCounts(answerOf, 'booth', b.id, team(b)))) };
  }, [rows, answerOf, today]);
  const extra = answerOf ? 1 : 0;
  const thc = `${th} text-center`;
  const ticked = rows.filter((b) => sel.sel.has(b.id)), page = rows.slice(pg.start, pg.end), all = page.length > 0 && page.every((b) => sel.sel.has(b.id));
  const flipPage = () => sel.setMany(page.map((b) => ({ id: b.id, rec: '' })), !all);
  if (error) return <p className="p-6 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2"><AlertTriangle className="w-4 h-4" aria-hidden="true" />{error}</p>;
  return (
    <div className="flex flex-col">
      <AnswerCards c={tot.c} n={tot.n} isLight={isLight} muted={muted} />
      {strip}
      {canEdit && ticked.length > 0 && <div className="px-3 py-3"><SelectionBar count={ticked.length} onClear={sel.clear} busy={removing} action={removing ? 'Removing…' : `Remove ${ticked.length} booth${ticked.length === 1 ? '' : 's'}`} onDelete={() => onRemoveMany(ticked)} /></div>}
      <div className="overflow-x-auto">
        <table className="w-full text-center">
          <thead><tr>
            <th className={`${th} w-[76px]`}><NoCell header box={canEdit && page.length > 0 && <SelectBox light checked={all} onChange={flipPage} label={all ? 'Unselect this page' : 'Select this page'} />} onBoxClick={canEdit && page.length > 0 ? flipPage : undefined}>No.</NoCell></th>
            <th className={`${th} text-left`}>Booth Name</th><th className={`${th} text-left`}>Tag</th><th className={`${th} text-left`}>Owner</th><th className={`${th} text-left`}>Location</th><th className={thc}>Dates · Hours</th><th className={thc}>Status</th>{answerOf && <th className={thc}>Today</th>}<th className={thc}>Team</th>
            <th className={thc}>KHQR New</th><th className={thc}>Replaced</th><th className={thc}>Visits</th>
            <th className={thc}>Target</th>{canEdit && <th className={thc}>Actions</th>}
          </tr></thead>
          <tbody>
            {rows.slice(pg.start, pg.drawEnd).map((b, i) => {
            const pr = boothProgress(b), isOpen = open === b.id;
            return (
              <React.Fragment key={b.id}>
                <tr className={`${rowLine} cursor-pointer ${isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.03]'}`} onClick={() => setOpen(isOpen ? null : b.id)} aria-expanded={isOpen}>
                  <td className={td}><NoCell className={muted} onBoxClick={canEdit ? () => sel.toggle(b.id, '') : undefined}
                    box={canEdit && <SelectBox checked={sel.sel.has(b.id)} onChange={() => sel.toggle(b.id, '')} label={`Select ${b.name}`} />}>{pg.start + i + 1}</NoCell></td>
                  <td className={`${td} font-medium text-left pl-[12px]`}>{b.name}</td>
                  <td className={`${td} font-mono text-xs text-left pl-[12px]`}>{b.tag || '—'}</td>
                  <td className={`${td} text-left pl-[12px]`}>{boothOwnerLabel(b) || '—'}</td>
                  <td className={`${td} text-left pl-[12px]`}>{boothPlace(b) || '—'}</td>
                  <td className={`${td} text-xs`}>{rangeLong(b.start_date, b.end_date)}<div className={muted}>{b.hours}</div></td>
                  <td className={td}><span className={boothPill(b.status)}>{b.status}</span></td>
                  {answerOf && <td className={td}>{onToday(b) ? <TodayCell c={answerCounts(answerOf, 'booth', b.id, answerOf.team('booth', b))} n={answerOf.team('booth', b).length} isLight={isLight} /> : <span className={muted}>—</span>}</td>}
                  <td className={`${td} text-center tabular-nums`}>{b.staff_ids.length}</td>
                  <td className={`${td} text-center tabular-nums`}>{b.qr_new}</td>
                  <td className={`${td} text-center tabular-nums`}>{b.qr_rep}</td>
                  <td className={`${td} text-center tabular-nums`}>{b.visits}</td>
                  <td className="px-3 py-2 text-sm text-center min-w-[150px]">
                    {pr == null ? <span className={muted}>—</span> : (
                      <div className="flex items-center justify-center gap-2">
                        <div className={`h-2 flex-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-100' : 'bg-white/10'}`}>
                          <div className={`h-full rounded-full ${pr >= 1 ? 'bg-emerald-500' : 'bg-[#0B3D5C] dark:bg-[#5cc8ff]'}`} style={{ width: `${Math.min(100, pr * 100)}%` }} />
                        </div>
                        <span className="text-xs tabular-nums whitespace-nowrap">{b.qr_new + b.qr_rep}/{b.target_khqr} · {Math.round(pr * 100)}%</span>
                      </div>
                    )}
                  </td>
                  {canEdit && (
                    <td className={td} onClick={(e) => e.stopPropagation()}>
                      <button type="button" aria-label={`Edit ${b.name}`} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer" onClick={() => onEdit(b)}><Pencil className="w-4 h-4" aria-hidden="true" /></button>
                      <button type="button" aria-label={`Remove ${b.name}`} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-600 cursor-pointer" onClick={() => onRemove(b)}><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                    </td>
                  )}
                </tr>
                {isOpen && (
                  <tr className={isLight ? 'bg-slate-50/70' : 'bg-white/[0.02]'}>
                    <td colSpan={(canEdit ? 13 : 12) + extra} className="px-4 py-3 text-left">
                      <BoothDayLine b={b} isLight={isLight} muted={muted} />
                      <table className="w-full text-center dash-light-table">
                        <thead><tr><th className={thc}>Team member</th><th className={thc}>Role</th><th className={thc}>Branch</th>{answerOf && <th className={thc}>Today</th>}<th className={`${thc} w-[300px]`}>Days submitted</th>
                          <th className={thc}>KHQR New</th><th className={thc}>Replaced</th><th className={thc}>Visits</th></tr></thead>
                        <tbody>
                          {b.members.map((m) => (
                            <tr key={m.id} className={rowLine}>
                              <td className={td}>{staffById.get(m.id)?.name || m.name} <span className={`text-[11px] ${muted}`}>{m.id}</span></td>
                              <td className={td}>{boothRoleLabel(m.role) || <span className={muted}>—</span>}</td>
                              <td className={td}>{m.branch}</td>
                              {answerOf && <td className={td}>{onToday(b) ? (() => { if (!answerOf.team('booth', b).includes(m.id)) return <span className={muted}>Off today</span>; const a = answerOf.get(`booth|${b.id}|${m.id}`), hrs = answerOf.hours('booth', b.id, m.id); return <><span className={answerPill(a.status)}>{ANSWER_LABEL[a.status]}</span>{(hrs || a.note) && <div className={`text-[11px] mt-0.5 ${muted}`}>{hrs || a.note}</div>}</>; })() : <span className={muted}>—</span>}</td>}
                              <td className={td} title={answerOf ? `Days accepted: ${answerOf.days(`booth|${b.id}|${m.id}`)}/${m.planned ?? b.days.length}` : undefined}>
                                <div className="flex items-center gap-3 min-w-[160px]">
                                  <ProgressLine value={m.days_submitted} total={m.planned ?? b.days.length} tone={memberTone(m, b)} isLight={isLight} label={`${m.name}: days submitted`} />
                                  <span className="w-10 text-right tabular-nums">{m.days_submitted}/{m.planned ?? b.days.length}</span>
                                </div>
                              </td>
                              <td className={`${td} text-center tabular-nums`}>{m.qr_new}</td><td className={`${td} text-center tabular-nums`}>{m.qr_rep}</td>
                              <td className={`${td} text-center tabular-nums`}>{m.visits}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {b.note && <p className={`text-xs mt-2 ${muted}`}>Note: {b.note}</p>}
                      {safeMapLink(b.map_link) && <a href={safeMapLink(b.map_link)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold mt-2 underline underline-offset-2">
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />Open Google Map</a>}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
            {!rows.length && <tr><td colSpan={(canEdit ? 13 : 12) + extra} className={`${td} text-center ${muted} py-8`}>{loading ? 'Loading…' : canEdit ? 'No booths planned yet. Use Add Booth to plan one.' : 'No booths planned yet.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager pg={pg} label="booths" />
    </div>
  );
};

/** (19 Dec 2026) The team search box: the picked staff show inside it as name tags (× removes one), the search text after them. */
const TeamSearch: React.FC<{
  ids: string[]; staff: KrpStaff[]; q: string; setQ: (v: string) => void; onRemove: (id: string) => void; isLight: boolean; inset: string; muted: string;
}> = ({ ids, staff, q, setQ, onRemove, isLight, inset, muted }) => {
  const byId = new Map(staff.map((s) => [s.id, s]));
  return (
    <div className={`${inset} rounded-lg px-2 py-1.5 flex flex-wrap items-center gap-1.5 min-h-[40px]`}>
      {ids.map((id) => (
        <span key={id} className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-xs font-semibold ${isLight ? 'bg-[#E3EEF6] text-[#002F4A]' : 'bg-white/10 text-white'}`}>
          {byId.get(id)?.name || id}<span className={`font-normal text-[10px] ${muted}`}>{id}</span>
          <button type="button" onClick={() => onRemove(id)} aria-label={`Remove ${byId.get(id)?.name || id}`}
            className={`w-4 h-4 inline-flex items-center justify-center rounded-full cursor-pointer ${isLight ? 'hover:bg-[#c9dcea]' : 'hover:bg-white/20'}`}>×</button>
        </span>
      ))}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={ids.length ? 'Search to add more' : 'Search name, ID, branch or zone lead'}
        aria-label="Search staff" className="flex-1 min-w-[160px] bg-transparent outline-none text-sm px-1 py-0.5" />
    </div>
  );
};

const BoothModal: React.FC<{
  booth: Partial<BoothScheduleInput>; setBooth: React.Dispatch<React.SetStateAction<Partial<BoothScheduleInput> | null>>; data: KrpData; saving: boolean;
  onSave: () => void; onClose: () => void; isLight: boolean; inset: string; btn: string; btnPrimary: string; muted: string;
}> = ({ booth, setBooth, data, saving, onSave, onClose, isLight, inset, btn, btnPrimary, muted }) => {
  const [q, setQ] = useState('');
  const picked = new Set(booth.staff_ids || []);
  const staff = data.staff.filter((s) => s.active || picked.has(s.id));
  const shown = staff.filter((s) => !q.trim() || `${s.name} ${s.id} ${s.branch || ''} ${s.zone_lead || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const [open, close] = String(booth.hours || '').split('–');
  const setHours = (o: string, c: string) => setBooth((b) => ({ ...b, hours: `${o}–${c}` }));
  const set = (k: keyof BoothScheduleInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBooth((b) => ({ ...b, [k]: e.target.value }));
  const setRole = (id: string, role: BoothRole | null) => setBooth((b) => {
    const { [id]: _was, ...rest } = b?.staff_roles || {};
    return { ...b, staff_roles: role ? { ...rest, [id]: role } : rest };
  });
  const toggle = (id: string) => setBooth((b) => {
    const x = new Set(b?.staff_ids || []);
    if (x.has(id)) x.delete(id); else x.add(id);
    return { ...b, staff_ids: [...x] };
  });
  const field = `${inset} rounded-lg px-2.5 py-2 text-sm`;
  const mapText = String(booth.map_link || '').trim(), mapBad = !!mapText && !safeMapLink(mapText.match(/https:\/\/\S+/i)?.[0]);
  const auto = !!booth.tag_auto, code = boothTagCode(booth.tag), days = !!booth.start_date && !!booth.end_date && booth.end_date > booth.start_date;
  const setAuto = (on: boolean) => on !== auto && setBooth((b) => ({ ...b, tag_auto: on, tag: on ? boothTagCode(b?.tag) : boothTagCode(b?.tag) ? boothTagOn(b?.start_date, b?.tag) : '' }));
  const ready = !mapBad && !!((auto ? code : booth.tag)?.trim() && booth.name?.trim() && booth.owner && (booth.owner !== 'Others' || booth.owner_other?.trim())
    && booth.start_date && booth.end_date && open && close && close > open && picked.size);
  return (
    <Modal title={booth.id ? 'Edit Booth' : 'Add Booth'} onClose={onClose} isLight={isLight}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col text-xs gap-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="booth-tag">Booth Tag *</label>
              <span role="radiogroup" aria-label="Booth Tag type" className={`inline-flex -my-1 rounded-lg border p-0.5 ${isLight ? 'border-slate-200 bg-white' : 'border-white/10'}`}>
                {([[true, 'Auto date'], [false, 'Fixed']] as const).map(([on, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={auto === on} onClick={() => setAuto(on)}
                    className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${auto === on ? 'bg-[#155484] text-white font-semibold' : muted}`}>{label}</button>
                ))}
              </span>
            </div>
            {auto ? (
              <div className={`${field} flex items-center focus-within:ring-2 focus-within:ring-[#155484]/30`}>
                <span className={`tabular-nums ${muted}`}>{boothTagOn(booth.start_date)}</span>
                <input id="booth-tag" value={code} maxLength={70} placeholder="Booth code, e.g. CCM" onChange={(e) => setBooth((b) => ({ ...b, tag: boothTagCode(e.target.value) }))}
                  className="flex-1 min-w-0 !bg-transparent !border-0 !p-0 !outline-none !ring-0 !shadow-none" />
              </div>
            ) : <input id="booth-tag" value={booth.tag || ''} maxLength={80} placeholder="e.g. Grab-HQ" onChange={set('tag')} className={field} />}
            <span className={muted}>{!auto ? 'The tag stays the same every day.'
              : days ? `The date follows the day of work: ${boothTagOn(booth.start_date, code)} to ${boothTagOn(booth.end_date, code)}.`
              : 'The date follows the day of work.'}</span>
          </div>
          <label className="flex flex-col text-xs gap-1">Booth Name *<input value={booth.name || ''} maxLength={80} placeholder="e.g. KHQR booth" onChange={set('name')} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">Booth Owner *
            <select value={booth.owner || 'Branch'} onChange={set('owner')} className={field}>{BOOTH_OWNERS.map((o) => <option key={o} value={o}>{o}</option>)}</select>
          </label>
          {booth.owner === 'Others'
            ? <label className="flex flex-col text-xs gap-1">Which owner? *<input value={booth.owner_other || ''} maxLength={80} placeholder="e.g. Partner team" onChange={set('owner_other')} className={field} /></label>
            : <div className="hidden sm:block" />}
          <label className="flex flex-col text-xs gap-1">Start date *<input type="date" value={booth.start_date || ''} onChange={set('start_date')} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">End date *<input type="date" value={booth.end_date || ''} min={booth.start_date} onChange={set('end_date')} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">Opens *<input type="time" value={open || ''} onChange={(e) => setHours(e.target.value, close || '')} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">Closes *<input type="time" value={close || ''} onChange={(e) => setHours(open || '', e.target.value)} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">Location<input value={booth.location || ''} maxLength={200} onChange={set('location')} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">Khan
            <select value={booth.khan || ''} onChange={set('khan')} className={field}>
              <option value="">Select Khan</option>
              {booth.khan && !KHANS.includes(booth.khan) && <option value={booth.khan}>{booth.khan}</option>}
              {KHANS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select></label>
          <label className="flex flex-col text-xs gap-1 sm:col-span-2">Google Map<input value={booth.map_link || ''} maxLength={600} inputMode="url" placeholder="Paste the Google Maps link, e.g. https://maps.app.goo.gl/…"
            onChange={set('map_link')} aria-invalid={mapBad} className={field} />
            {mapBad && <span className="text-amber-700 dark:text-amber-300">This is not a Google Maps link. In Google Maps, tap Share, then Copy link.</span>}</label>
          <label className="flex flex-col text-xs gap-1">Target: KHQR New + Replaced<input value={String(booth.target_khqr ?? '')} inputMode="numeric" placeholder="Whole booth, e.g. 50"
            onChange={(e) => setBooth((b) => ({ ...b, target_khqr: e.target.value.replace(/\D/g, '').slice(0, 6) }))} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">Note<input value={booth.note || ''} maxLength={500} onChange={set('note')} className={field} /></label>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs">Team * <span className={muted}>({picked.size} selected · from the Staff Directory)</span></span>
          <TeamSearch ids={booth.staff_ids || []} staff={data.staff} q={q} setQ={setQ} onRemove={toggle} isLight={isLight} inset={inset} muted={muted} />
          {picked.size > 0 && (
            <div className={`rounded-lg border divide-y ${isLight ? 'border-slate-200 divide-slate-100' : 'border-white/10 divide-white/5'}`}>
              {(booth.staff_ids || []).map((id) => {
                const name = data.staff.find((s) => s.id === id)?.name || id, role = booth.staff_roles?.[id];
                return (
                  <div key={id} role="group" aria-label={`Role of ${name}`} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <span className="flex-1 min-w-0">{name} <span className={`text-[11px] ${muted}`}>{id}</span></span>
                    {BOOTH_ROLES.map((r) => (
                      <button key={r.k} type="button" aria-pressed={role === r.k} onClick={() => setRole(id, role === r.k ? null : r.k)}
                        className={`min-w-[76px] px-3 py-1 rounded-full border text-xs font-semibold cursor-pointer ${role === r.k
                          ? 'bg-[#0B3D5C] border-[#0B3D5C] text-white' : isLight ? 'border-slate-300 hover:bg-slate-50' : 'border-white/20 hover:bg-white/5'}`}>{r.label}</button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
          <div className={`max-h-52 overflow-y-auto rounded-lg border ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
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
        <p className={`text-[11px] ${muted}`}>On these days, the Merchant Visit app fills in the Booth Event form for each team member.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className={btnPrimary} onClick={onSave} disabled={saving || !ready}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
};

export default KhqrRefreshmentTab;
