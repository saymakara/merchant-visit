/**
 * (27 Dec 2026) Resource Management: the rules of the page, without any drawing.
 *   At the branch  : not on leave that day (a half day counts as away) and not in a booth or market team. It is the plan, not proof of presence.
 *   Workload       : KPI points per staff a day across all actions (branch, booth, and market work). Counted days are Monday to Friday without public holidays, plus any
 *                    other day the person worked. Full leave days without work are left out; half-day leave counts as 0.5 day.
 *   Advice         : first a nearby branch that has time and can spare one person; only then one more person.
 */
import type { DutyKind, LeaveImportRow, LeaveKind, LeavePart, LeaveRow, RmBranch, RmLine, RmMove, RmPage, RmStaff, RmWork } from '../services/resourceService';
import { getCambodiaHoliday } from './cambodiaHolidays';
import { dateReader } from './importDate';
import { addDaysYmd, diffDaysYmd } from './time';

export const HEAD_OFFICE = '100';
export const OP_HALL = 'OP_HALL';
export const LEAVE_KINDS: Array<{ k: LeaveKind; label: string; short: string }> = [
  { k: 'ANNUAL', label: 'Annual Leave', short: 'Annual' }, { k: 'SICK', label: 'Sick Leave', short: 'Sick' },
  { k: 'LATE', label: 'Late', short: 'Late' }, { k: 'EARLY', label: 'Leave early', short: 'Early' }];
export const leaveLabel = (k: LeaveKind) => LEAVE_KINDS.find((x) => x.k === k)?.label || k;
export const LEAVE_PARTS: Array<{ k: LeavePart; label: string }> = [{ k: 'FULL', label: 'Full day' }, { k: 'AM', label: 'Morning' }, { k: 'PM', label: 'Afternoon' }];
export const isFullLeave = (l: { kind: LeaveKind }) => l.kind === 'ANNUAL' || l.kind === 'SICK';
/** "Sample Branch" without the word Branch at the end, to save room in lists. */
export const branchShort = (name: string) => name.replace(/\s+Branch$/i, '');
/** Display code for a branch ID (Operational Hall shares code 100 with Head Office). */
export const branchCode = (id?: string | null): string => (id === OP_HALL ? '100' : String(id || '').trim());
/** Sort branches by numeric branch code ascending (100, 101, 102, ..., 135, 801), then name. */
export const compareBranchCode = (a: { id: string; name: string }, b: { id: string; name: string }): number => {
  const ca = branchCode(a.id), cb = branchCode(b.id);
  const na = Number(ca), nb = Number(cb);
  if (Number.isFinite(na) && Number.isFinite(nb) && ca !== '' && cb !== '' && na !== nb) return na - nb;
  return ca.localeCompare(cb, undefined, { numeric: true }) || a.name.localeCompare(b.name);
};
/** "Sample (105)" — short branch name with its numeric/string code in brackets. */
export const branchLabel = (name: string, id?: string | null) => {
  const short = branchShort(name).trim();
  const code = branchCode(id);
  return code && short && !short.includes(`(${code})`) ? `${short} (${code})` : short;
};

const isWeekend = (day: string) => { const w = new Date(`${day}T00:00:00Z`).getUTCDay(); return w === 0 || w === 6; };
/** Why a day is not a normal working day ('' = it is one). */
export const restDay = (day: string): string => getCambodiaHoliday(day) || (isWeekend(day) ? 'Weekend' : '');
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 800; d = addDaysYmd(d, 1)) out.push(d);
  return out;
}

/** What the Zone-Lead answers for each staff member before Submit in the app (the same words as there). */
export const TOLD: Record<string, { label: string; kind: DutyKind | null }> = { DAILY: { label: 'Daily Operation', kind: null }, POS_MOBILE: { label: 'POS Mobile', kind: 'pos_mobile' }, LEAVE: { label: 'On Leave', kind: 'leave' }, BOOTH: { label: 'Booth Event', kind: 'booth' }, MARKET: { label: 'Market Schedule', kind: 'market' }, STANDBY: { label: 'Standby', kind: 'standby' }, OTHER_DUTY: { label: 'Other Duty', kind: 'other_duty' } };
/** exp: the KPI points the Zone-Lead expects of this person on that day */
export interface ToldStaff { sid: string; type: string; exp: number; text: string }
export const readTold = (duty: string[] | null | undefined): ToldStaff[] => (duty || []).map((x) => { const [sid, type, exp, ...t] = x.split('|'); return { sid, type, exp: Number(exp) || 0, text: t.join('|') }; }).filter((x) => x.sid && TOLD[x.type]);

/** What a person does away from the branch; the first one is shown when a day has more than one. */
export const DUTIES: Array<{ k: DutyKind; label: string; letter: string }> = [{ k: 'booth', label: 'Booth', letter: 'B' }, { k: 'standby', label: 'Standby VIP', letter: 'V' }, { k: 'pos_mobile', label: 'POS Mobile', letter: 'P' }, { k: 'other_duty', label: 'Other Duty', letter: 'O' }, { k: 'market', label: 'Market', letter: 'M' }];
const RANK = Object.fromEntries(DUTIES.map((d, i) => [d.k, i])) as Record<DutyKind, number>;
export const dutyOf = (k: DutyKind) => DUTIES.find((d) => d.k === k) || { k, label: 'On leave', letter: '–' };

/** Who is where on each day, from the page's data. */
export class Roster {
  readonly staffById: Map<string, RmStaff>;
  readonly allStaff: RmStaff[];                                 // every active staff member (incl. Special Shift & Management Level) for Leave Records
  readonly allStaffById: Map<string, RmStaff>;
  readonly team = new Map<string, RmStaff[]>();                 // branch -> its people
  readonly branches: RmBranch[];                                // branches with staff, without Head Office
  readonly branchById: Map<string, RmBranch>;
  private readonly moved = new Map<string, RmMove>();           // "staff|day": helps another branch on that day
  private readonly leaves = new Map<string, LeaveRow[]>();
  private readonly shifts = new Map<string, RmLine>();          // "staff|day"
  private readonly planned = new Map<string, RmLine>();         // "staff|day|kind": the plans and the staff's own Standby VIP entries

  constructor(readonly page: RmPage) {
    this.staffById = new Map(page.staff.map((s) => [s.id, s]));
    this.allStaff = page.all_staff?.length ? page.all_staff : page.staff;
    this.allStaffById = new Map(this.allStaff.map((s) => [s.id, s]));
    this.branchById = new Map(page.branches.map((b) => [b.id, b]));
    page.staff.forEach((s) => { if (s.branch_id) this.team.set(s.branch_id, [...(this.team.get(s.branch_id) || []), s]); });
    this.branches = page.branches.filter((b) => b.id !== HEAD_OFFICE && this.team.has(b.id)).sort(compareBranchCode);
    (page.moves || []).forEach((m) => { if (this.staffById.has(m.staff_id) && this.branchById.has(m.to_branch)) daysBetween(m.start > page.from ? m.start : page.from, m.end < page.to ? m.end : page.to).forEach((d) => this.moved.set(`${m.staff_id}|${d}`, m)); });
    page.leave.forEach((l) => this.leaves.set(l.staff_id, [...(this.leaves.get(l.staff_id) || []), l]));
    const byLine = new Map(page.lines.map((l) => [`${l.kind}|${l.id}`, l]));
    const off = new Set(page.changes.filter((c) => !c.on).map((c) => `${c.kind}|${c.id}|${c.staff_id}|${c.day}`));
    const put = (l: RmLine, sid: string, day: string) => {      // one per day, in the order of DUTIES
      const k = `${sid}|${day}`, had = this.shifts.get(k);
      this.planned.set(`${k}|${l.kind}`, l);
      if (!had || RANK[l.kind] < RANK[had.kind]) this.shifts.set(k, l);
    };
    page.lines.forEach((l) => daysBetween(l.start > page.from ? l.start : page.from, l.end < page.to ? l.end : page.to)
      .forEach((day) => l.staff_ids.forEach((sid) => { if (!off.has(`${l.kind}|${l.id}|${sid}|${day}`)) put(l, sid, day); })));
    page.changes.forEach((c) => { const l = c.on ? byLine.get(`${c.kind}|${c.id}`) : undefined; if (l) put(l, c.staff_id, c.day); });
    (page.duty || []).forEach((l) => l.staff_ids.forEach((sid) => put(l, sid, l.start)));
    // the Zone-Lead's answer of the day comes before the plan; a leave record of Admin HQ comes before both (awayOf), and a
    // Standby VIP entry of the staff member stays when the answer was Daily Operation
    // On Leave is never the Zone-Lead's answer: it follows the staff member's request and the leave record
    (page.zone_log || []).forEach((z) => readTold(z.duty).forEach((t) => {
      if (t.type === 'LEAVE') return;
      const k = `${t.sid}|${z.day}`, { kind, label } = TOLD[t.type];
      if (!kind) { const own = this.planned.get(`${k}|standby`); if (own) this.shifts.set(k, own); else this.shifts.delete(k); return; }
      this.shifts.set(k, { ...(this.planned.get(`${k}|${kind}`) || { kind, id: 0, name: t.text || label, start: z.day, end: z.day, hours: '', place: '', staff_ids: [t.sid] }), by: z.name });
    }));
  }
  leaveOf(sid: string, day: string): LeaveRow[] { return (this.leaves.get(sid) || []).filter((l) => l.start <= day && l.end >= day); }
  /** Annual or Sick Leave of that day (full or half) */
  awayOf(sid: string, day: string): LeaveRow | undefined { return this.leaveOf(sid, day).find(isFullLeave); }
  shiftOf(sid: string, day: string): RmLine | undefined { return this.shifts.get(`${sid}|${day}`); }
  /** Where the Zone-Lead's answer differs from the records ('' = it agrees). */
  toldCheck(t: ToldStaff, day: string): string {
    const rec = this.awayOf(t.sid, day), kind = TOLD[t.type].kind, plan = (k: DutyKind) => this.planned.get(`${t.sid}|${day}|${k}`);
    if (rec) return kind === 'leave' || rec.part !== 'FULL' ? '' : `${leaveLabel(rec.kind)} is recorded`;
    if (kind === 'leave') return 'Leave requested, no record yet';
    if ((kind === 'booth' || kind === 'market') && !plan(kind)) return `Not on the ${kind} plan`;
    const other = (['booth', 'market'] as DutyKind[]).map(plan).find((l) => l && l.kind !== kind);
    return other && !(kind && plan(kind)) ? `${dutyOf(other.kind).label} is planned: ${other.name}` : '';
  }
  isHere(sid: string, day: string): boolean { return !this.awayOf(sid, day) && !this.shiftOf(sid, day); }
  /** need: the fewest staff asked for; a branch with fewer people than that needs all of them. */
  cover(branchId: string, day: string): { total: number; here: number; need: number; short: boolean } {
    const t = this.teamOn(branchId, day), here = t.filter((s) => this.isHere(s.id, day)).length;
    const need = Math.min(this.page.limits.min_staff, (this.team.get(branchId) || []).length);
    return { total: t.length, here, need, short: !restDay(day) && here < need };
  }
  /** The temporary move of that day, if any. */
  moveOf(sid: string, day: string): RmMove | undefined { return this.moved.get(`${sid}|${day}`); }
  /** The branch the person works for on that day (their own, or the one they help). */
  branchOn(s: RmStaff, day: string): string { return this.moveOf(s.id, day)?.to_branch || s.branch_id || ''; }
  teamOn(branchId: string, day: string): RmStaff[] {
    if (!this.moved.size) return this.team.get(branchId) || [];
    const own = (this.team.get(branchId) || []).filter((s) => this.branchOn(s, day) === branchId);
    return [...own, ...this.page.staff.filter((s) => s.branch_id !== branchId && this.moveOf(s.id, day)?.to_branch === branchId)];
  }
  shiftDays(sid: string, from: string, to: string): number { return daysBetween(from, to).filter((d) => this.shiftOf(sid, d)).length; }
}

/** One task of a day with its people. branch: where the person works on that day; note: half day, late, or the branch they help. */
export interface TaskGroup { key: string; kind: 'here' | 'help' | DutyKind; label: string; name: string; hours: string; people: Array<{ s: RmStaff; branch: string; note: string }> }
/** Everyone of these branches on one day, each person once, under what they do: the duties first, then at the branch, then leave. */
export function tasksOn(r: Roster, branchIds: string[], day: string): TaskGroup[] {
  const ids = new Set(branchIds), out = new Map<string, TaskGroup>(), rest = !!restDay(day), short = (id: string) => branchShort(r.branchById.get(id)?.name || id);
  r.page.staff.forEach((s) => {
    const branch = r.branchOn(s, day), own = !!s.branch_id && ids.has(s.branch_id); if (!own && !ids.has(branch)) return;
    const away = r.awayOf(s.id, day), l = r.shiftOf(s.id, day), notes = r.leaveOf(s.id, day).filter((x) => !isFullLeave(x)).map((x) => `${leaveLabel(x.kind)}${x.time ? ` ${x.time.slice(0, 5)}` : ''}`);
    if (away && away.part !== 'FULL') notes.unshift(away.part === 'AM' ? 'Morning' : 'Afternoon');
    if (branch !== s.branch_id && ids.has(branch)) notes.push(`Helps from ${short(s.branch_id || '')}`);
    const g: Omit<TaskGroup, 'people'> = away ? { key: `leave|${away.kind}`, kind: 'leave', label: leaveLabel(away.kind), name: '', hours: '' }
      : l ? { key: `${l.kind}|${l.id || l.name}`, kind: l.kind, label: dutyOf(l.kind).label, name: l.name === dutyOf(l.kind).label ? '' : l.name, hours: l.hours }
      : !ids.has(branch) ? { key: 'help', kind: 'help', label: 'Helping another branch', name: '', hours: '' }
      : { key: 'here', kind: 'here', label: rest ? 'No task on this day' : 'At the branch', name: '', hours: '' };
    if (!out.has(g.key)) out.set(g.key, { ...g, people: [] });
    out.get(g.key)!.people.push({ s, branch, note: notes.join(', ') });
  });
  const place = (g: TaskGroup) => (g.kind === 'here' ? 80 : g.kind === 'help' ? 90 : g.kind === 'leave' ? 99 : RANK[g.kind]);
  return [...out.values()].sort((a, b) => place(a) - place(b) || a.label.localeCompare(b.label) || a.name.localeCompare(b.name));
}

/** Straight-line distance; null when a branch has no map location. */
export function kmBetween(a?: RmBranch | null, b?: RmBranch | null): number | null {
  if (!a || !b || a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export type LoadStatus = 'busy' | 'normal' | 'free' | 'none';
export interface Advice { text: string; act: boolean; partner?: string; km?: number; /** points per staff a day at this branch afterwards */ after?: number }
export interface BranchLoad {
  id: string; name: string; staff: number; tasks: Array<{ k: string; label: string; p: number; n: number }>; total: number; days: number; atBranch: number;
  load: number | null; status: LoadStatus; advice: Advice; people: Array<{ id: string; name: string; points: number; days: number; load: number | null; noUser: boolean }>;
}
const NEAR_KM = 8, MIN_DAYS = 5;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function branchLoads(r: Roster, work: RmWork, from: string, to: string): BranchLoad[] {
  const { limits } = r.page, period = daysBetween(from, to);
  const byDay = new Map(work.days.map(([s, d, n]) => [`${s}|${d}`, Number(n)]));
  const byTask = new Map<string, Array<[string, number, number]>>();
  work.tasks.forEach(([s, k, p, n]) => byTask.set(s, [...(byTask.get(s) || []), [k, Number(p), Number(n)]]));
  const rows = r.branches.map((b): BranchLoad => {
    const team = r.team.get(b.id) || [], sum = new Map<string, { p: number; n: number }>();
    const people = team.map((s) => {
      let days = 0, atBranch = 0;
      (byTask.get(s.id) || []).forEach(([k, p, n]) => { const had = sum.get(k); sum.set(k, { p: (had?.p || 0) + p, n: (had?.n || 0) + n }); });
      if (!s.no_user) period.forEach((d) => {
        const n = byDay.get(`${s.id}|${d}`) || 0, away = r.awayOf(s.id, d);
        atBranch += n;
        days += away ? (away.part === 'FULL' ? (n ? 1 : 0) : 0.5) : n || !restDay(d) ? 1 : 0;
      });
      return { id: s.id, name: s.name, points: round1(atBranch), days, atBranch, load: days > 0 ? round1(atBranch / days) : null, noUser: s.no_user };
    });
    const days = people.reduce((a, p) => a + p.days, 0), atBranch = people.reduce((a, p) => a + p.atBranch, 0);
    const load = days >= MIN_DAYS ? round1(atBranch / days) : null;
    const tasks = [...sum].map(([k, x]) => ({ k, label: work.names[k] || k, p: round1(x.p), n: x.n })).sort((x, y) => y.p - x.p || x.label.localeCompare(y.label));
    return {
      id: b.id, name: b.name, staff: team.length, tasks, total: round1(tasks.reduce((a, t) => a + t.p, 0)), days, atBranch: round1(atBranch), load,
      status: load == null ? 'none' : load >= limits.busy ? 'busy' : load <= limits.free ? 'free' : 'normal',
      advice: { text: 'No change', act: false },
      people: people.map(({ atBranch: _own, ...p }) => p).sort((x, y) => y.points - x.points || x.name.localeCompare(y.name)),
    };
  });
  // busiest first; each branch with time gives one person at most
  const given = new Set<string>();
  rows.filter((x) => x.status === 'busy').sort((x, y) => y.load! - x.load!).forEach((x) => {
    const workers = x.people.filter((p) => !p.noUser).length || 1, after = round1((x.load! * workers) / (workers + 1));
    const near = rows.filter((g) => g.status === 'free' && !given.has(g.id) && g.staff > limits.min_staff)
      .map((g) => { const n = g.people.filter((p) => !p.noUser).length; return { g, km: kmBetween(r.branchById.get(x.id), r.branchById.get(g.id)), left: n > 1 ? (g.load! * n) / (n - 1) : Infinity }; })
      .filter((c): c is typeof c & { km: number } => c.km != null && c.km <= NEAR_KM && c.left < limits.busy).sort((a, b) => a.km - b.km)[0];
    if (near) {
      given.add(near.g.id);
      x.advice = { text: `Move 1 staff from ${branchShort(near.g.name)}`, act: true, partner: near.g.id, km: near.km, after };
      near.g.advice = { text: `Give 1 staff to ${branchShort(x.name)}`, act: true, partner: x.id, km: near.km, after: round1(near.left) };
    } else x.advice = { text: 'Add 1 staff', act: true, after };
  });
  rows.forEach((x) => {
    if (x.status === 'none') x.advice = { text: 'Not enough days to compare', act: false };
    else if (x.status === 'free' && !x.advice.partner) x.advice = x.staff > limits.min_staff ? { text: 'Can help another branch', act: true } : { text: `Keep: only ${x.staff} staff`, act: false };
  });
  return rows;
}

/** Limits worked out from the period: 25% above and 20% below the average of all branches, to the nearest half. */
export function suggestLimits(rows: BranchLoad[]): { avg: number; busy: number; free: number } | null {
  const days = rows.reduce((a, x) => a + x.days, 0), n = rows.reduce((a, x) => a + x.atBranch, 0);
  if (days < 50 || !n) return null;
  const avg = n / days, half = (v: number) => Math.round(v * 2) / 2, busy = Math.max(1.5, half(avg * 1.25));
  return { avg: round1(avg), busy, free: Math.min(half(avg * 0.8), busy - 0.5) };
}

export interface Candidate { s: RmStaff; branch: string; score: number; keeps: boolean; left: number; need: number; shiftDays: number; load: number | null; km: number | null; notes: string[] }
/** Free people for a booth or market, best first. 40 branch stays covered, 25 fair share, 20 workload, 15 distance (left out when it is not known). */
export function rankStaff(r: Roster, loads: BranchLoad[] | null, days: string[], near: string, withHeadOffice: boolean): { free: Candidate[]; away: Array<{ s: RmStaff; why: string }> } {
  const { today, limits } = r.page, back = addDaysYmd(today, -30), ahead = addDaysYmd(today, 30);
  const loadOf = new Map((loads || []).map((x) => [x.id, x.load])), target = r.branchById.get(near);
  const free: Candidate[] = [], away: Array<{ s: RmStaff; why: string }> = [];
  r.page.staff.forEach((s) => {
    if (!s.branch_id || (s.branch_id === HEAD_OFFICE && !withHeadOffice)) return;
    const hit = days.map((d) => ({ d, l: r.awayOf(s.id, d), w: r.shiftOf(s.id, d) })).find((x) => x.l || x.w);
    if (hit) { away.push({ s, why: hit.l ? leaveLabel(hit.l.kind) : hit.w!.name }); return; }
    const work = days.filter((d) => !restDay(d)), ho = s.branch_id === HEAD_OFFICE;
    const covers = (work.length ? work : []).map((d) => r.cover(s.branch_id!, d));
    const left = covers.length ? Math.min(...covers.map((c) => c.here)) - 1 : Infinity, need = Math.min(limits.min_staff, (r.team.get(s.branch_id) || []).length);
    free.push({
      s, branch: r.branchById.get(s.branch_id)?.name || s.branch_id, score: 0, keeps: ho || left >= need, left, need,
      shiftDays: r.shiftDays(s.id, back, ahead), load: loadOf.get(s.branch_id) ?? null, km: near ? (near === s.branch_id ? 0 : kmBetween(target, r.branchById.get(s.branch_id))) : null,
      notes: [...new Set(days.flatMap((d) => r.leaveOf(s.id, d)).map((l) => leaveLabel(l.kind)))],
    });
  });
  const most = Math.max(1, ...free.map((c) => c.shiftDays)), clamp = (v: number) => Math.min(1, Math.max(0, v));
  free.forEach((c) => {
    const parts: Array<[number, number]> = [[40, c.keeps ? 1 : 0], [25, 1 - c.shiftDays / most]];
    if (c.load != null) parts.push([20, 1 - clamp((c.load - limits.free) / (limits.busy - limits.free))]);
    if (c.km != null) parts.push([15, 1 - clamp(c.km / 15)]);
    c.score = Math.round((parts.reduce((a, [w, v]) => a + w * v, 0) / parts.reduce((a, [w]) => a + w, 0)) * 100);
  });
  free.sort((a, b) => Number(b.keeps) - Number(a.keeps) || b.score - a.score || a.shiftDays - b.shiftDays || a.s.name.localeCompare(b.s.name));
  away.sort((a, b) => a.s.name.localeCompare(b.s.name));
  return { free, away };
}
/** The best team of n: a branch is never taken below its fewest staff by picking two people of it. */
export function pickTeam(free: Candidate[], n: number): string[] {
  const taken = new Map<string, number>(), out: string[] = [];
  for (const c of free) {
    if (out.length >= n) break;
    const t = taken.get(c.s.branch_id!) || 0;
    if (!c.keeps || (c.s.branch_id !== HEAD_OFFICE && c.left - t < c.need)) continue;
    taken.set(c.s.branch_id!, t + 1); out.push(c.s.id);
  }
  return out;
}

/** What a new leave record would do, shown before it is saved. */
export function leaveCheck(r: Roster, ids: string[], l: { kind: LeaveKind; start: string; end: string; id?: number }): { short: string[]; shifts: string[] } {
  if (!ids.length || !l.start || !l.end || l.end < l.start || diffDaysYmd(l.start, l.end) > 184) return { short: [], shifts: [] };
  const days = daysBetween(l.start, l.end), shifts = new Set<string>(), short = new Set<string>(), mine = new Set(ids);
  ids.forEach((id) => days.forEach((d) => { const w = r.shiftOf(id, d); if (w) shifts.add(`${r.staffById.get(id)?.name || id}: ${w.name}`); }));
  if (isFullLeave(l)) new Set(ids.map((id) => r.staffById.get(id)?.branch_id)).forEach((b) => {
    if (!b || b === HEAD_OFFICE) return;
    const team = r.team.get(b) || [], need = Math.min(r.page.limits.min_staff, team.length);
    const least = Math.min(Infinity, ...days.filter((d) => !restDay(d)).map((d) => team.filter((s) => !mine.has(s.id) && r.isHere(s.id, d)).length));
    if (least < need) short.add(`${r.branchById.get(b)?.name || b}: ${least} of ${team.length} staff left`);
  });
  return { short: [...short], shifts: [...shifts] };
}

// ------------------------------------------------------------------ Excel / CSV file of leave records
export const LEAVE_COLUMNS = ['Staff ID', 'Type', 'Start Date', 'End Date', 'Day', 'Time', 'Reason', 'Remark'] as const;
type Col = 'staff_id' | 'kind' | 'start' | 'end' | 'part' | 'time' | 'by' | 'note';
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const HEADS: Record<string, Col> = { staffid: 'staff_id', id: 'staff_id', type: 'kind', leavetype: 'kind', startdate: 'start', from: 'start', date: 'start', enddate: 'end', to: 'end',
  day: 'part', fullorhalfday: 'part', time: 'time', reason: 'by', approvedby: 'by', note: 'note', remark: 'note' };
const KINDS: Record<string, LeaveKind> = { annualleave: 'ANNUAL', annual: 'ANNUAL', al: 'ANNUAL', sickleave: 'SICK', sick: 'SICK', sl: 'SICK', late: 'LATE', leaveearly: 'EARLY', early: 'EARLY' };
const PARTS: Record<string, LeavePart> = { '': 'FULL', fullday: 'FULL', full: 'FULL', morning: 'AM', am: 'AM', afternoon: 'PM', pm: 'PM' };
/** 09:00, 9:00 AM or the fraction Excel keeps; '' = empty, null = not clear */
export function readTime(v: string): string | null {
  const s = v.trim();
  if (!s) return '';
  const hm = (h: number, m: number) => (h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null);
  if (/^0?\.\d+$/.test(s)) { const t = Math.round(Number(s) * 1440); return hm(Math.floor(t / 60), t % 60); }
  const m = /^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]m)?$/i.exec(s);
  if (!m) return null;
  let h = +m[1];
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0); }
  return hm(h, +m[2]);
}
export interface LeaveFileRow { row: number; staff_id: string; data: LeaveImportRow | null; problem: string }
/** The rows of the file; each is ready to send or says what is wrong. Nothing unclear is guessed. */
export function readLeaveRows(all: string[][]): LeaveFileRow[] {
  const at = all.slice(0, 10).findIndex((r) => r.some((c) => HEADS[plain(c)] === 'staff_id') && r.some((c) => HEADS[plain(c)] === 'kind'));
  if (at < 0) throw new Error('The headings Staff ID and Type were not found. Please use the template.');
  const cols = all[at].map((c) => HEADS[plain(c)]), get = (r: string[], c: Col) => { const i = cols.indexOf(c); return i < 0 ? '' : (r[i] || '').trim(); };
  const body = all.slice(at + 1).map((r, i) => ({ r, row: at + 2 + i })).filter(({ r }) => (['staff_id', 'kind', 'start'] as Col[]).some((c) => get(r, c)));
  const serial = (v: string) => (/^\d{5}(\.0+)?$/.test(v) ? addDaysYmd('1899-12-30', Math.floor(Number(v))) : v);
  const start = dateReader(body.map(({ r }) => get(r, 'start'))), end = dateReader(body.map(({ r }) => get(r, 'end')));
  return body.map(({ r, row }) => {
    const staff_id = get(r, 'staff_id').replace(/\.0+$/, ''), kind = KINDS[plain(get(r, 'kind'))], part = PARTS[plain(get(r, 'part'))], time = readTime(get(r, 'time'));
    const s = start(serial(get(r, 'start'))), rawEnd = get(r, 'end'), e = rawEnd ? end(serial(rawEnd)) : s, by = get(r, 'by');
    const problem = !staff_id ? 'Staff ID is empty' : !kind ? 'Type must be Annual Leave, Sick Leave, Late or Leave early' : !s ? 'Start Date is not clear, use 2027-01-04' : !e ? 'End Date is not clear, use 2027-01-05'
      : e < s ? 'End Date is before Start Date' : !part ? 'Day must be Full day, Morning or Afternoon' : time === null ? 'Time is not clear, use 09:00' : !by ? 'Reason is empty' : '';
    return { row, staff_id, problem, data: problem ? null : { row, staff_id, kind, start_date: s, end_date: e, part, at_time: time || '', approved_by: by, note: get(r, 'note') } };
  });
}
export const totalLeaveDays = (l: LeaveRow, from: string, to: string): number =>
  (!isFullLeave(l) ? 0 : l.part !== 'FULL' ? (l.start >= from && l.start <= to ? 0.5 : 0)
    : daysBetween(l.start > from ? l.start : from, l.end < to ? l.end : to).filter((d) => !restDay(d)).length);

/** One line per person of the leave records: leave in working days inside the period, late and leave early in times. Most leave first. */
export interface PersonLeave { id: string; name: string; ANNUAL: number; SICK: number; LATE: number; EARLY: number; days: number; last: string; rows: LeaveRow[] }
export function leaveByPerson(rows: LeaveRow[], from: string, to: string): PersonLeave[] {
  const by = new Map<string, PersonLeave>();
  [...rows].sort((a, b) => b.start.localeCompare(a.start) || b.id - a.id).forEach((l) => {
    let x = by.get(l.staff_id);
    if (!x) by.set(l.staff_id, x = { id: l.staff_id, name: l.staff_name, ANNUAL: 0, SICK: 0, LATE: 0, EARLY: 0, days: 0, last: l.start, rows: [] });
    const n = isFullLeave(l) ? totalLeaveDays(l, from, to) : 1;
    x[l.kind] += n; x.rows.push(l);
    if (isFullLeave(l)) x.days += n;
  });
  return [...by.values()].sort((a, b) => b.days - a.days || b.LATE + b.EARLY - a.LATE - a.EARLY || a.name.localeCompare(b.name));
}
