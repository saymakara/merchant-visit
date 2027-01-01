/** (1 Jan 2027) Staff Performance Evaluation 2027 (SQL 120): the score of one staff member for one month.
 *  KPI achievement x 70, no maximum, plus 30 for parts 2 to 4. Everyone starts with the full 30; deductions take points off.
 *  No item goes below 0; an operational mistake (* and **) comes off part 3, which does not go below 0. */
export interface EvalItem { code: string; part: number; text: string; weight: number }
export interface EvalStaff { id: string; name: string; branch: string; zone_lead: string | null; pts: number }
export interface EvalMinus { id: number; staff_id: string; item: string; day: string; pts: number; reason: string; by: string; at: string; ended_by: string | null; ended_at: string | null }
export interface EvalLeave { id?: number; time?: string | null; note?: string | null; /** a manager decided: points off, or no deduction */ checked?: boolean; staff_id: string; kind: string; from: string; to: string }
export interface EvalPage { can: boolean; me: string | null; month: string; target: number; now: string; open: boolean; items: EvalItem[]; staff: EvalStaff[]; minus: EvalMinus[]; leave: EvalLeave[] }

/** The names of the four parts, word for word as in the evaluation sheet. */
export const EVAL_PARTS = [
  { n: 1, title: 'Business Target Achievement', note: '(Highest achievement rate across merchant enablement and operational support KPIs)', weight: 70 },
  { n: 2, title: 'Service Quality & Stakeholder Feedback', note: '', weight: 10 },
  { n: 3, title: 'Operational Compliance & Risk Management', note: '', weight: 10 },
  { n: 4, title: 'Comply with Bank Policy, Procedures & Code of Ethics', note: '', weight: 10 },
];
export interface EvalScore { staff: EvalStaff; /** % of the target */ kpi: number; parts: [number, number, number, number]; total: number; count: number; months?: number }

const r1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;
export const num = (n: number) => r1(n).toLocaleString('en-US', { maximumFractionDigits: 1 });

/** The points of one item after its deductions. The * and ** lines hold no points of their own: what they take off, or 0. */
export function itemScore(item: EvalItem, minus: EvalMinus[]): number {
  const off = minus.filter((m) => m.item === item.code && !m.ended_at).reduce((a, m) => a + Number(m.pts), 0);
  return item.weight < 0 ? 0 - off : Math.max(0, item.weight - off);
}
export function scoreOf(staff: EvalStaff, page: Pick<EvalPage, 'items' | 'target'>, minus: EvalMinus[]): EvalScore {
  const own = minus.filter((m) => m.staff_id === staff.id && !m.ended_at);
  const part = (n: number) => Math.max(0, page.items.filter((i) => i.part === n).reduce((a, i) => a + itemScore(i, own), 0));
  const kpi = page.target > 0 ? r1((staff.pts / page.target) * 100) : 0;
  const parts: EvalScore['parts'] = [r1(kpi * 0.7), part(2), part(3), part(4)];
  return { staff, kpi, parts, total: r1(parts[0] + parts[1] + parts[2] + parts[3]), count: own.length };
}
const byTotal = (a: EvalScore, b: EvalScore) => b.total - a.total || b.kpi - a.kpi || a.staff.name.localeCompare(b.staff.name);
/** The points an item still has for a staff member this month (a mistake line has no limit). */
export const pointsLeft = (item: EvalItem, staffId: string, minus: EvalMinus[]) => (item.weight < 0 ? Infinity : itemScore(item, minus.filter((m) => m.staff_id === staffId)));
/** To Check: late and leave-early records nobody decided about yet, the oldest first. The own record is left out. */
export const toCheck = (page: EvalPage) => (!page.can || !page.open ? [] : page.leave.filter((l) => l.id && !l.checked && (l.kind === 'LATE' || l.kind === 'EARLY') && l.staff_id !== page.me && page.staff.some((s) => s.id === l.staff_id))
  .sort((a, b) => a.from.localeCompare(b.from)));
export const recordText = (l: EvalLeave) => `${l.kind === 'LATE' ? 'Late' : 'Left early'} on ${dayText(l.from)}`;
/** The last day of the month a deduction can have: today, or the end of the month. */
export function lastDay(month: string, today: string): string {
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
  return end < today ? end : today;
}
export const monthScores = (page: EvalPage) => page.staff.map((s) => scoreOf(s, page, page.minus)).sort(byTotal);

/** Staff of the Year: the average of the finished months (the running month only while there is no finished one). */
export function yearScores(pages: EvalPage[]): EvalScore[] {
  const done = pages.filter((p) => p.month < p.now), use = done.length ? done : pages, m = new Map<string, EvalScore[]>();
  [...use].sort((a, b) => a.month.localeCompare(b.month)).forEach((p) => p.staff.forEach((s) => { const l = m.get(s.id) || []; l.push(scoreOf(s, p, p.minus)); m.set(s.id, l); }));
  const avg = (l: EvalScore[], f: (x: EvalScore) => number) => r1(l.reduce((a, x) => a + f(x), 0) / l.length);
  return [...m.values()].map((l) => ({ staff: l[l.length - 1].staff, kpi: avg(l, (x) => x.kpi), parts: [0, 1, 2, 3].map((i) => avg(l, (x) => x.parts[i])) as EvalScore['parts'],
    total: avg(l, (x) => x.total), count: l.reduce((a, x) => a + x.count, 0), months: l.length })).sort(byTotal);
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayText = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`;
export const monthText = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** January 2027 to the running month, the newest first */
export function evalMonths(today: string): string[] {
  const out: string[] = [];
  for (let m = '2027-01'; m <= today.slice(0, 7);) { out.unshift(m); const y = Number(m.slice(0, 4)), n = Number(m.slice(5)); m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; }
  return out;
}
/** What the leave records say about an item (to look at only: the score does not change by itself). */
export function leaveHint(code: string, list: EvalLeave[]): string {
  const say = (kind: string, name: string) => {
    const l = list.filter((x) => x.kind === kind);
    return l.length ? `${name} ${l.map((x) => (x.from === x.to ? dayText(x.from) : `${dayText(x.from)} to ${dayText(x.to)}`)).join(', ')}` : '';
  };
  const t = code === 'LEAVE' ? [say('ANNUAL', 'Annual Leave'), say('SICK', 'Sick Leave')] : code === 'HOURS' ? [say('LATE', 'late'), say('EARLY', 'left early')] : [];
  const s = t.filter(Boolean).join('; ');
  return s && `Leave records: ${s}`;
}
