/**
 * (31 Dec 2026) The KPI result of each branch in a month, for the Map: the same figures and levels as the branch table of KPI
 * Performance (enrichedStaff, branchRows and periodPacing in KpiPerformanceTab). A change of the rules there belongs here too.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeKpiPoints, fetchKpiSummary, type KpiDashboardData, type KpiPointRule, type KpiRawCounts, type KpiStaffRaw } from '../../services/kpiService';
import { fetchTeamLeads } from '../../services/kpiTeamLeadService';
import { useMvStaff, type MvStaff } from '../../services/mvStaffService';
import { getCambodiaHoliday } from '../../utils/cambodiaHolidays';
import { KPI_MANAGEMENT_EXEMPT_EVENT, getHoSupportSet, getManagementExemptSet, getSpecialShiftSet, isStaffManagementExempt as within, loadManagementList, watchManagementList } from '../../utils/kpiManagementUtils';
import { normalizeStaffName } from '../../utils/staffUtils';
import { addDaysYmd, todayPP } from '../../utils/time';
import { OP_HALL_BRANCH_ID, SPLIT_BOOTH, accumulateRawCounts, emptyRawCounts, getKpiRating, isOperationalHallName, splitBranchText, type KpiRating } from '../kpi/kpiShared';

export interface BranchKpi { rating: KpiRating; pct: number; points: number; target: number; /** its staff in the KPI figures */ staff: number; /** the tasks, by kind */ raw: KpiRawCounts }
export const KPI_LEVELS: KpiRating[] = ['Outstanding', 'Meet Target', 'Near/Below Target', 'Needs Improvement'];

const nextMonth = (month: string) => addDaysYmd(`${month}-01`, 32).slice(0, 7);

/** The part of the month's work days that is over: 1 for a finished month. */
export function monthPace(month: string, targets: KpiDashboardData['targets'], today = todayPP()): number {
  const last = addDaysYmd(`${nextMonth(month)}-01`, -1);
  if (last <= today) return 1;
  let total = 0, over = 0;
  for (let d = `${month}-01`; d <= last; d = addDaysYmd(d, 1)) {
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (dow === 0 || (dow === 6 && targets.workingDaysMode !== 'mon_sat') || (targets.excludeHolidays !== false && getCambodiaHoliday(d))) continue;
    total++; if (d <= today) over++;
  }
  total = Math.max(1, total);
  return Math.min(1, Math.max(0.01, Math.max(1, Math.min(total, over)) / total));
}

export function branchKpi(data: KpiDashboardData, list: MvStaff[], teamLeads: Set<string>, pace: number): Map<string, BranchKpi> {
  const management = getManagementExemptSet(), support = getHoSupportSet(), special = getSpecialShiftSet();
  const rules = new Map<string, KpiPointRule>(data.rules.map((r) => [r.code, r]));
  type Member = { id: string; name: string; branch: string };
  const byId = new Map<string, Member>(), byName = new Map<string, Member>(), members: Member[] = [];
  list.filter((m) => m.active && m.inSheet).forEach((m) => {
    const id = String(m.staffId || '').trim(), name = String(m.name || '').trim(), own = splitBranchText(m.branchText), code = String(m.branchId || own.code || '').trim();
    if ((!id && !name) || byId.has(id.toLowerCase())) return;
    const x = { id, name, branch: (!code || code === '100') && isOperationalHallName(own.name) ? OP_HALL_BRANCH_ID : code };
    members.push(x);
    if (id) byId.set(id.toLowerCase(), x);
    if (name) { byName.set(normalizeStaffName(name).toLowerCase(), x); byName.set(name.toLowerCase(), x); }
  });
  // the points of a person count for the branch they belong to now
  const rows = new Map<Member, KpiStaffRaw>();
  data.staff.forEach((s) => {
    const name = String(s.staffName || '').trim(), m = byId.get(String(s.staffId || '').trim().toLowerCase()) || byName.get(normalizeStaffName(name).toLowerCase()) || byName.get(name.toLowerCase());
    if (!m) return;
    const had = rows.get(m);
    if (!had) { rows.set(m, { ...s, extra: s.extra ? { ...s.extra } : undefined }); return; }
    accumulateRawCounts(had, s); had.posSubmitted += s.posSubmitted; had.sbSubmitted += s.sbSubmitted; had.ccSubmitted += s.ccSubmitted;
  });
  const sums = new Map<string, { raw: ReturnType<typeof emptyRawCounts>; all: number; field: number }>();
  members.forEach((m) => {
    const s = rows.get(m), exempt = within(m.id, m.name, management), ho = !exempt && within(m.id, m.name, support);
    const works = !!s && (computeKpiPoints(s, rules, SPLIT_BOOTH).totalTasks > 0 || s.posSubmitted > 0 || s.sbSubmitted > 0 || s.ccSubmitted > 0);
    if (!works && !exempt && !ho && !within(m.id, m.name, teamLeads)) return;             // no task yet: not in the branch figures
    const branch = !exempt && !ho && within(m.id, m.name, special) ? '100' : m.branch;
    let b = sums.get(branch); if (!b) sums.set(branch, (b = { raw: emptyRawCounts(), all: 0, field: 0 }));
    b.all++; if (!exempt) b.field++;
    if (s) accumulateRawCounts(b.raw, s);
  });
  return new Map([...sums].map(([id, b]) => {
    const points = computeKpiPoints(b.raw, rules, SPLIT_BOOTH).totalPoints, target = Math.max(1, Math.round(Math.max(1, b.field || b.all) * data.targets.staffMonthlyTarget * pace));
    const pct = Math.min(999, Math.round((points / target) * 1000) / 10);
    return [id, { rating: getKpiRating(pct), pct, points, target, staff: b.field || b.all, raw: b.raw }];
  }));
}

/** The KPI result of the branches in a month (YYYY-MM). null while it is read, or when it cannot be read (failed). */
export function useBranchKpi(month: string, again: number): { rows: Map<string, BranchKpi> | null; rules: Map<string, KpiPointRule>; failed: boolean } {
  const staff = useMvStaff(), [got, setGot] = useState<{ month: string; data: KpiDashboardData | null } | null>(null);
  const [leads, setLeads] = useState<Set<string> | null>(null), [version, setVersion] = useState(0), first = useRef(again);
  useEffect(() => {
    let on = true;
    const start = (m: string) => new Date(`${m}-01T00:00:00+07:00`).toISOString(), running = month >= todayPP().slice(0, 7);
    // the same request as "This month" of KPI Performance, so both pages share one answer
    fetchKpiSummary(start(month), running ? null : start(nextMonth(month)), again !== first.current).then((data) => { if (on) setGot({ month, data }); }).catch(() => { if (on) setGot((x) => (x?.month === month && x.data ? x : { month, data: null })); });
    return () => { on = false; };
  }, [month, again]);
  useEffect(() => {
    let on = true; const changed = () => setVersion((v) => v + 1);
    window.addEventListener(KPI_MANAGEMENT_EXEMPT_EVENT, changed); watchManagementList(); void loadManagementList().catch(() => undefined);
    fetchTeamLeads(60_000).catch(() => []).then((l) => { if (on) setLeads(new Set(l.filter((t) => t.active !== false && t.staffId).flatMap((t) => [t.staffId, t.staffName]).filter(Boolean).map((x) => x.trim().toLowerCase()))); });
    return () => { on = false; window.removeEventListener(KPI_MANAGEMENT_EXEMPT_EVENT, changed); };
  }, []);
  const data = got?.month === month ? got.data : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (data && staff?.staff.length && leads ? branchKpi(data, staff.staff, leads, monthPace(month, data.targets)) : null), [data, staff, leads, month, version]);
  const rules = useMemo(() => new Map((data?.rules || []).map((r) => [r.code, r])), [data]);
  return { rows, rules, failed: got?.month === month && !got.data };
}
