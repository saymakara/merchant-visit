/**
 * (27 Dec 2026, SQL 82) Resource Management: who is where, which branch is too busy, who can go to a booth or market, and the
 * leave records entered by Admin HQ. The rules are in utils/resourcePlan.ts; each tab has its own file in components/resource.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapIcon, Building2, CalendarDays, ClipboardList, RefreshCw, SlidersHorizontal, Sun, UserCheck, UsersRound } from 'lucide-react';
import { fetchRmPage, fetchRmWork, saveLimits, type RmPage, type RmWork } from '../services/resourceService';
import type { UserRole } from '../types';
import { seesAllBranches } from '../utils/access';
import { Roster, branchLoads } from '../utils/resourcePlan';
import { shareRequest, tabDataById } from '../utils/tabData';
import { addDaysYmd, diffDaysYmd, todayPP } from '../utils/time';
import { ReportStatus } from './ReportStatus';
import { BranchesView, type WorkPeriod } from './resource/BranchesView';
import { CalendarView } from './resource/CalendarView';
import { LeaveForm, type LeaveDraft } from './resource/LeaveForm';
import { LeaveRecords, type RecPeriod } from './resource/LeaveRecords';
import { LeaveApprovers, LeaveRequests } from './resource/LeaveRequests';
import { SetupView } from './resource/SetupView';
import { TodayView } from './resource/TodayView';
import { ZoneLeadView } from './resource/ZoneLeadView';
import { Empty, Seg, card, muted } from './resource/rmUi';

/** Read only when the tab is opened. */
const MapViewTab = React.lazy(() => import('./resource/MapView'));

type TabId = 'today' | 'map' | 'zone' | 'branches' | 'calendar' | 'records' | 'setup';
const TABS: Array<{ id: TabId; label: string; icon: React.ElementType }> = [
  { id: 'today', label: 'Today', icon: Sun }, { id: 'map', label: 'Map', icon: MapIcon }, { id: 'zone', label: 'Zone-Lead', icon: UserCheck }, { id: 'branches', label: 'Branches', icon: Building2 },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays }, { id: 'records', label: 'Leave records', icon: ClipboardList }, { id: 'setup', label: 'Setup', icon: SlidersHorizontal }];

const firstOf = (d: string) => `${d.slice(0, 7)}-01`;
const nextFirst = (first: string) => firstOf(addDaysYmd(first, 32));
interface Range { from: string; to: string }
/** What is read at first: from the 1st of last month to three months ahead (every normal view fits into it). */
const homeRange = (): Range => { const t = todayPP(); return { from: firstOf(addDaysYmd(firstOf(t), -1)), to: addDaysYmd(t, 92) }; };
const workRange = (p: WorkPeriod, today: string): Range => {
  const first = firstOf(today), y = addDaysYmd(today, -1);
  if (p === 'lastmonth') { const e = addDaysYmd(first, -1); return { from: firstOf(e), to: e }; }
  if (p === 'month') return { from: first, to: y < first ? first : y };
  return { from: addDaysYmd(today, -30), to: y };
};

// kept while the portal is open, so coming back to the page shows it at once; it is always read again in the background
let kept: { page: RmPage; at: number } | null = null;
const TAB_KEY = 'rm_active_tab_v1', PERIOD_KEY = 'rm_work_period_v1', WORK_CUSTOM_KEY = 'rm_work_custom_v1';
const isTabId = (v: unknown): v is TabId => TABS.some((t) => t.id === v);
const isWorkPeriod = (v: unknown): v is WorkPeriod => v === 'last30' || v === 'month' || v === 'lastmonth' || v === 'custom';
const isYmd = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
let keptTab: TabId = (() => { try { const s = sessionStorage.getItem(TAB_KEY); return isTabId(s) ? s : 'today'; } catch { return 'today'; } })();
let keptPeriod: WorkPeriod = (() => { try { const s = sessionStorage.getItem(PERIOD_KEY); return isWorkPeriod(s) ? s : 'last30'; } catch { return 'last30'; } })();
let keptWorkCustom: Range | null = (() => {
  try {
    const raw = sessionStorage.getItem(WORK_CUSTOM_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return isYmd(p?.from) && isYmd(p?.to) && p.from <= p.to && diffDaysYmd(p.from, p.to) <= 92 ? { from: p.from, to: p.to } : null;
  } catch { return null; }
})();
const works = new Map<string, { work: RmWork; at: number }>();
const readPage = (r: Range) => shareRequest(`rm|${r.from}|${r.to}`, () => fetchRmPage(r));
const readWork = (r: Range, fresh = false) => shareRequest(`rmw|${r.from}|${r.to}|${fresh}`, async () => { const work = await fetchRmWork(r.from, r.to, fresh); const x = { work, at: Date.now() - work.age * 1000 }; works.set(`${r.from}|${r.to}`, x); return x; });
tabDataById.set('resource_management', () => {
  if (!kept) void readPage(homeRange()).then((page) => { kept = { page, at: Date.now() }; }).catch(() => {});
  const w = workRange('last30', todayPP());
  if (!works.has(`${w.from}|${w.to}`)) void readWork(w).catch(() => {});
});

export const ResourceManagementTab: React.FC<{ role: UserRole; triggerToast?: (m: string) => void; onOpenPlan?: () => void }> = ({ role, triggerToast }) => {
  const allowed = seesAllBranches(role);
  const [tab, setTabRaw] = useState<TabId>(keptTab);
  const setTab = useCallback((t: TabId) => {
    keptTab = t;
    try { sessionStorage.setItem(TAB_KEY, t); } catch { /* ignore */ }
    setTabRaw(t);
  }, []);
  const [state, setState] = useState(kept);
  const [range, setRange] = useState<Range>(() => (kept ? { from: kept.page.from, to: kept.page.to } : homeRange()));
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [again, setAgain] = useState(0);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!allowed) return;
    const my = ++seq.current;
    setBusy(true);
    try { const page = await fetchRmPage(range); if (my !== seq.current) return; kept = { page, at: Date.now() }; setState(kept); setError(''); }
    catch (e: any) { if (my === seq.current) setError(String(e?.message || e)); } finally { if (my === seq.current) setBusy(false); }
  }, [allowed, range]);
  const first = useRef(true);
  useEffect(() => {
    // the first read shares the one started while the pointer was on the menu
    if (first.current && !kept) { first.current = false; const my = ++seq.current; setBusy(true); readPage(range).then((page) => { if (my !== seq.current) return; kept = { page, at: Date.now() }; setState(kept); setError(''); }).catch((e) => { if (my === seq.current) setError(String(e?.message || e)); }).finally(() => { if (my === seq.current) setBusy(false); }); return; }
    first.current = false; void load();
  }, [load]);   // eslint-disable-line react-hooks/exhaustive-deps
  /** Dates outside what was read: read more, never less. */
  const need = useCallback((from: string, to: string) => setRange((r) => (from >= r.from && to <= r.to ? r : { from: from < r.from ? from : r.from, to: to > r.to ? to : r.to })), []);

  const page = state?.page, today = page?.today || todayPP();
  const roster = useMemo(() => (page ? new Roster(page) : null), [page]);

  // KPI points: read on their own (heavier), for Branches, Planner and Setup
  const [period, setPeriodRaw] = useState<WorkPeriod>(keptPeriod);
  const [workCustom, setWorkCustomRaw] = useState<Range | null>(keptWorkCustom);
  const byPeriod = tab === 'branches' || tab === 'map';            // the map has the colours of the Branches tab: the same period
  const w: Range = byPeriod && period === 'custom' && workCustom ? workCustom : workRange(byPeriod && period !== 'custom' ? period : 'last30', today);
  const saveWorkCustom = useCallback((r: Range) => {
    keptWorkCustom = r;
    try { sessionStorage.setItem(WORK_CUSTOM_KEY, JSON.stringify(r)); } catch { /* ignore */ }
    setWorkCustomRaw(r);
  }, []);
  const setPeriod = useCallback((p: WorkPeriod) => {
    if (p === 'custom' && !keptWorkCustom) saveWorkCustom(w);
    keptPeriod = p;
    try { sessionStorage.setItem(PERIOD_KEY, p); } catch { /* ignore */ }
    setPeriodRaw(p);
  }, [saveWorkCustom, w]);
  const setWorkCustomRange = useCallback((from: string, to: string, changed: 'from' | 'to') => {
    let f = from, t = to > today ? today : to;
    if (f > t) { if (changed === 'from') t = f > today ? today : f; else f = t; if (f > t) f = t; }
    if (diffDaysYmd(f, t) > 92) {
      if (changed === 'from') { t = addDaysYmd(f, 92); if (t > today) t = today; }
      else f = addDaysYmd(t, -92);
    }
    saveWorkCustom({ from: f, to: t });
  }, [today, saveWorkCustom]);
  const workKey = `${w.from}|${w.to}`, wantsWork = byPeriod || tab === 'setup', wseq = useRef(0);
  const [work, setWork] = useState<{ key: string; work: RmWork; at: number } | null>(() => { const had = works.get(workKey); return had ? { key: workKey, ...had } : null; });
  const [workErr, setWorkErr] = useState(''), [workBusy, setWorkBusy] = useState(false);
  const loadWork = useCallback(async (fresh: boolean) => {
    const my = ++wseq.current, [from, to] = workKey.split('|'), had = works.get(workKey);
    if (had) setWork({ key: workKey, ...had });
    if (had && !fresh && Date.now() - had.at < 30 * 60_000) { setWorkErr(''); setWorkBusy(false); return; }
    setWorkBusy(true); setWorkErr('');
    try { const x = await readWork({ from, to }, fresh); if (my === wseq.current) setWork({ key: workKey, ...x }); }
    catch (e: any) { if (my === wseq.current) setWorkErr(String(e?.message || e)); } finally { if (my === wseq.current) setWorkBusy(false); }
  }, [workKey]);
  useEffect(() => { if (allowed && wantsWork) void loadWork(false); }, [allowed, wantsWork, loadWork]);
  useEffect(() => { need(w.from, w.to); }, [w.from, w.to, need]);   // the leave and booth days of the period are needed for its workload
  const loads = useMemo(() => { if (!roster || !work) return null; const [f, t] = work.key.split('|'); return branchLoads(roster, work.work, f, t); }, [roster, work]);

  const [day, setDayRaw] = useState(''), theDay = day || today;
  const [month, setMonthRaw] = useState(''), theMonth = month || firstOf(today);
  const setMonth = (m: string) => { setMonthRaw(m); need(m, addDaysYmd(nextFirst(m), -1)); };
  const [recPeriod, setRecPeriodRaw] = useState<RecPeriod>('month'), [custom, setCustom] = useState<Range | null>(null);
  const rec: Range = recPeriod === 'custom' && custom ? custom : recPeriod === 'lastmonth' ? workRange('lastmonth', today) : recPeriod === 'next' ? { from: today, to: addDaysYmd(today, 30) } : { from: firstOf(today), to: addDaysYmd(nextFirst(firstOf(today)), -1) };
  const setRecPeriod = (p: RecPeriod) => { if (p === 'custom') setCustom(rec); setRecPeriodRaw(p); };
  const setCustomRange = (from: string, to: string) => {
    const lo = addDaysYmd(today, -400), hi = addDaysYmd(today, 400), cut = (d: string) => (d < lo ? lo : d > hi ? hi : d);
    const r = { from: cut(from), to: cut(to) }; setCustom(r); need(r.from, r.to);
  };

  const [draft, setDraft] = useState<LeaveDraft | null>(null);
  const saved = (text: string) => { triggerToast?.(text); void load(); };
  const onSaveLimits = async (l: { busy: number; free: number; min_staff: number }) => {
    try { await saveLimits(l); triggerToast?.('Limits saved'); await load(); return true; } catch (e: any) { triggerToast?.(String(e?.message || e)); return false; }
  };
  const stale = !!page && (page.from > range.from || page.to < range.to);

  if (!allowed) return <div className={`${card} rounded-2xl`}><Empty title="Resource Management" text="Only Admin HQ and Super Admin can open this page." /></div>;
  return (
    <div className="flex flex-col gap-4">
      <section className="relative overflow-hidden rounded-3xl p-6 sm:p-8 border shadow-sm bg-slate-100 border-slate-200/90 text-slate-900" aria-label="Resource Management header">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-medium tracking-tight flex items-center gap-3 leading-tight"><UsersRound className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 text-[#002F4A]" aria-hidden /><span>Resource Management</span></h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-600">See where every staff member is, which branch needs help, and who can go to a booth or market.</p>
          </div>
          <button type="button" disabled={busy || workBusy} onClick={() => { void load(); setAgain((n) => n + 1); if (wantsWork) void loadWork(true); }}
            className="self-start lg:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm border shadow-2xs cursor-pointer bg-[#eaf4f2] hover:bg-[#d5eae6] text-[#1d5c55] border-[#c3e0da] disabled:opacity-60">
            <RefreshCw className={`w-3.5 h-3.5 ${busy || workBusy ? 'animate-spin' : ''}`} aria-hidden />{busy || workBusy ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </section>
      <Seg id="tab" name="Resource Management" big items={TABS} value={tab} onChange={(t) => React.startTransition(() => setTab(t))} />
      <ReportStatus busy={busy || (wantsWork && workBusy)} at={state?.at || null} sameView={!stale} muted={muted} />
      {error && page && <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-3 text-sm">The newest figures could not be read: {error}</p>}
      {!page || !roster ? (
        <section className={`${card} !rounded-3xl`}>{error ? <Empty title="The page could not be read" text={error}><button type="button" className="mt-2 text-sm font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => void load()}>Try again</button></Empty>
          : <div className="p-7 flex flex-col gap-4" aria-label="Loading"><div className="skeleton h-8 w-48 rounded-xl" /><div className="skeleton h-14 w-72 rounded-xl" /><div className="skeleton h-3.5 rounded-full" /><div className="skeleton h-40 rounded-2xl" /></div>}</section>
      ) : (
        <>
          {tab === 'today' && <TodayView roster={roster} day={theDay} setDay={setDayRaw} onRecord={setDraft} />}
          {tab === 'map' && <React.Suspense fallback={<section className={`${card} !rounded-3xl p-7`} aria-label="Loading"><div className="skeleton h-[60vh] rounded-2xl" /></section>}><MapViewTab again={again} loads={loads} range={w} roster={roster} day={theDay} setDay={(d) => { setDayRaw(d); need(d, d); }} onSaved={saved} triggerToast={triggerToast} /></React.Suspense>}
          {tab === 'zone' && <ZoneLeadView again={again} roster={roster} day={theDay} setDay={setDayRaw} triggerToast={triggerToast} />}
          {tab === 'branches' && <BranchesView loads={loads} error={workErr} limits={page.limits} target={page.target} canEdit={page.can_edit} period={period} setPeriod={setPeriod} from={w.from} to={w.to} maxDate={today} setRange={setWorkCustomRange} stale={work?.key !== workKey} onSaveLimits={onSaveLimits} triggerToast={triggerToast} />}
          {tab === 'calendar' && <div className={stale ? 'opacity-60' : ''}><CalendarView roster={roster} month={theMonth} setMonth={setMonth} canEdit={page.can_edit} onRecord={setDraft} onDay={(d) => { setDayRaw(d); setTab('today'); }} /></div>}
          {tab === 'records' && (
            <>
              {page.can_edit && <LeaveRequests again={again} onSaved={saved} />}
              <LeaveRecords roster={roster} period={recPeriod} setPeriod={setRecPeriod} from={rec.from} to={rec.to} setRange={setCustomRange} stale={stale} onRecord={setDraft} onSaved={saved} triggerToast={triggerToast} />
            </>
          )}
          {tab === 'setup' && (
            <>
              {page.can_edit && <LeaveApprovers again={again} branches={page.branches} onSaved={(t) => triggerToast?.(t)} />}
              <SetupView roster={roster} loads={loads} onSaveLimits={onSaveLimits} onSaved={saved} />
            </>
          )}
          {draft && page.can_edit && <LeaveForm key={draft.row?.id || 'new'} roster={roster} draft={draft} onClose={() => setDraft(null)} onSaved={(t) => { setDraft(null); saved(t); }} />}
        </>
      )}
    </div>
  );
};
