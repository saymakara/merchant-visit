// (27 Dec 2026) Resource Management: who is at the branch, workload, advice, planner, checks and the Excel rows.
import { readTold, Roster, branchLoads, kmBetween, leaveByPerson, leaveCheck, pickTeam, rankStaff, readLeaveRows, readTime, restDay, suggestLimits, totalLeaveDays, daysBetween } from '../../src/utils/resourcePlan';
import type { LeaveRow, RmPage, RmWork } from '../../src/services/resourceService';

let bad = 0;
const ok = (c: boolean, t: string, got?: unknown) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + t + (c || got === undefined ? '' : ' ' + JSON.stringify(got))); };
const lv = (staff_id: string, kind: LeaveRow['kind'], start: string, end = start, part: LeaveRow['part'] = 'FULL'): LeaveRow => ({ id: 1, staff_id, staff_name: '', kind, start, end, part, time: null, approved_by: 'S', note: '', by: '', at: '' });
const people = (b: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${b}-${i + 1}`, name: `P ${b}-${i + 1}`, branch_id: b, supervisor: 'Z', no_user: false }));
const page = (x: Partial<RmPage> = {}): RmPage => ({
  today: '2026-12-07', from: '2026-10-01', to: '2027-03-01', can_edit: true, limits: { busy: 18, free: 12, min_staff: 2 }, target: 25,
  branches: [{ id: '100', name: 'Head Office', lat: 11.57, lng: 104.92 }, { id: 'A', name: 'Alpha Branch', lat: 11.55, lng: 104.9 }, { id: 'B', name: 'Beta Branch', lat: 11.56, lng: 104.91 }, { id: 'C', name: 'Far Branch', lat: 11.8, lng: 105.2 }, { id: 'D', name: 'Empty Branch', lat: null, lng: null }],
  staff: [...people('100', 2), ...people('A', 3), ...people('B', 3), ...people('C', 1)], leave: [], lines: [], changes: [], people: [], ...x });

// roster
const booth = { kind: 'booth' as const, id: 1, name: 'Booth X', start: '2026-12-08', end: '2026-12-09', hours: '', place: '', staff_ids: ['A-1', 'A-2'] };
let r = new Roster(page({ lines: [booth, { ...booth, kind: 'market', id: 1, name: 'Market Y', staff_ids: ['A-1'] }], leave: [lv('A-3', 'SICK', '2026-12-09', '2026-12-09', 'AM'), lv('B-1', 'LATE', '2026-12-08')],
  changes: [{ kind: 'booth', id: 1, staff_id: 'A-2', day: '2026-12-09', on: false }, { kind: 'booth', id: 1, staff_id: 'B-2', day: '2026-12-09', on: true }] }));
ok(r.branches.map((b) => b.id).join() === 'A,B,C', 'Head Office and branches without staff are not in the branch list');
ok(r.cover('A', '2026-12-08').here === 1 && r.cover('A', '2026-12-08').short, 'two at a booth leave one: short');
ok(r.shiftOf('A-1', '2026-12-08')?.name === 'Booth X', 'booth before market on the same day');
ok(r.cover('A', '2026-12-09').here === 1 && r.cover('B', '2026-12-09').here === 2, 'approved change: one back, one added; a half day counts as away', [r.cover('A', '2026-12-09'), r.cover('B', '2026-12-09')]);
ok(r.cover('B', '2026-12-08').here === 3, 'late is still at the branch');
ok(!r.cover('C', '2026-12-08').short && r.cover('C', '2026-12-08').need === 1, 'a branch with one person needs one');
ok(restDay('2026-12-12') === 'Weekend' && !!restDay('2026-12-29') && !restDay('2026-12-08') && !new Roster(page({ lines: [{ ...booth, start: '2026-12-12', end: '2026-12-13' }] })).cover('A', '2026-12-12').short, 'no shortage on weekends and holidays');

// workload: Mon 30 Nov to Fri 4 Dec = 5 days
const wk = daysBetween('2026-11-30', '2026-12-04');
const work = (per: Record<string, number>): RmWork => ({ age: 0, booth: [], names: { KHQR_INSTALL: 'KHQR New Installation', MV_QR_REFRESHMENT: 'QR Refreshment' }, days: Object.entries(per).flatMap(([s, n]) => wk.map((d) => [s, d, n] as [string, string, number])),
  tasks: Object.entries(per).flatMap(([s, n]) => [[s, 'MV_QR_REFRESHMENT', n * 2, n * 4], [s, 'KHQR_INSTALL', n * 3, n]] as Array<[string, string, number, number]>) });
const w = work({ 'A-1': 20, 'A-2': 20, 'A-3': 20, 'B-1': 9, 'B-2': 9, 'B-3': 9, 'C-1': 15 });
r = new Roster(page());
let L = branchLoads(r, w, '2026-11-30', '2026-12-04'); const g = (id: string) => L.find((x) => x.id === id)!;
ok(g('A').load === 20 && g('A').status === 'busy' && g('B').status === 'free' && g('C').status === 'normal', 'status by the limits', L.map((x) => [x.id, x.load]));
ok(g('A').advice.text === 'Move 1 staff from Beta' && g('A').advice.after === 15 && g('B').advice.text === 'Give 1 staff to Alpha' && g('B').advice.after === 13.5, 'moves one person from the near branch', [g('A').advice, g('B').advice]);
ok(g('A').tasks[0].label === 'KHQR New Installation' && g('A').tasks[0].p === 180 && g('A').tasks[0].n === 60 && g('A').tasks[1].n === 240 && g('A').total === 300, 'the task with most points comes first, not the one done most often', g('A').tasks);
L = branchLoads(new Roster(page({ branches: page().branches.map((b) => (b.id === 'B' ? { ...b, lat: 12.2 } : b)) })), w, '2026-11-30', '2026-12-04');
ok(g('A').advice.text === 'Add 1 staff' && g('B').advice.text === 'Can help another branch', 'too far away: add one person');
L = branchLoads(new Roster(page({ limits: { busy: 18, free: 12, min_staff: 3 } })), w, '2026-11-30', '2026-12-04');
ok(g('A').advice.text === 'Add 1 staff' && g('B').advice.text === 'Keep: only 3 staff', 'a branch at its fewest staff gives nobody');
L = branchLoads(new Roster(page({ leave: [lv('A-1', 'ANNUAL', '2026-11-30', '2026-12-04')], lines: [{ ...booth, start: '2026-12-01', end: '2026-12-02', staff_ids: ['A-2'] }] })), { ...w, days: w.days.filter(([s]) => s !== 'A-1') }, '2026-11-30', '2026-12-04');
ok(g('A').days === 10 && g('A').atBranch === 200 && g('A').load === 20, 'leave days are left out while booth and market work count', g('A'));
L = branchLoads(r, { ...w, booth: [['A-1', '2026-12-01'], ['A-1', '2026-12-02']] }, '2026-11-30', '2026-12-04');
ok(g('A').days === 15 && g('A').atBranch === 300 && g('A').load === 20, 'submitted booth days count toward branch workload too', g('A'));
L = branchLoads(r, { ...w, days: [...w.days, ['A-1', '2026-12-05', 6]] }, '2026-11-30', '2026-12-06');
ok(g('A').days === 16 && g('B').days === 15, 'a worked Saturday counts, a free one does not');
L = branchLoads(r, { age: 0, days: [], tasks: [], names: {}, booth: [] }, '2026-12-05', '2026-12-06');
ok(g('A').status === 'none' && g('A').load === null && suggestLimits(L) === null, 'no working day: no judgement');
const three = daysBetween('2026-11-16', '2026-12-04').filter((d) => !restDay(d)), all = r.page.staff.filter((s) => s.branch_id !== '100');
L = branchLoads(r, { age: 0, days: three.flatMap((d) => all.map((s) => [s.id, d, 15] as [string, string, number])), tasks: [], names: {}, booth: [] }, '2026-11-16', '2026-12-04');
ok(JSON.stringify(suggestLimits(L)) === JSON.stringify({ avg: 15, busy: 19, free: 12 }), 'suggested limits: 25% above and 20% below the average', suggestLimits(L));

// planner
L = branchLoads(r, w, '2026-11-30', '2026-12-04');
const r2 = new Roster(page({ leave: [lv('B-1', 'ANNUAL', '2026-12-10')], lines: [{ ...booth, start: '2026-12-03', end: '2026-12-04', staff_ids: ['B-2'] }] }));
let c = rankStaff(r2, L, ['2026-12-10'], 'A', false);
ok(c.away.length === 1 && c.away[0].why === 'Annual Leave' && !c.free.some((x) => x.s.branch_id === '100'), 'leave is not free; Head Office only when asked');
ok(c.free.filter((x) => x.s.branch_id === 'B').every((x) => !x.keeps) && c.free.slice(0, 3).every((x) => x.s.branch_id === 'A'), 'a branch that would fall short comes last', c.free.map((x) => [x.s.id, x.score, x.left]));
ok(pickTeam(c.free, 3).join() === 'A-1', 'two people of a three-person branch are never both picked', pickTeam(c.free, 3));
c = rankStaff(new Roster(page({ lines: [{ ...booth, start: '2026-12-03', end: '2026-12-04', staff_ids: ['B-2'] }] })), L, ['2026-12-10'], '', false);
ok(c.free[0].s.id === 'B-1' && c.free.find((x) => x.s.id === 'B-2')!.shiftDays === 2 && c.free[0].km === null, 'less booth work and less workload first', c.free.map((x) => [x.s.id, x.score]));
ok(rankStaff(r, null, ['2026-12-10'], 'A', true).free.some((x) => x.s.branch_id === '100'), 'works before the workload has loaded');

// (SQL 89) Standby VIP, POS Mobile, Other Duty
const du = (kind: any, sid: string, day: string) => ({ ...booth, kind, id: 900, name: kind, start: day, end: day, staff_ids: [sid], by: 'Lead' });
const dr = new Roster(page({ lines: [{ ...booth, start: '2026-12-10', end: '2026-12-10', staff_ids: ['A-1'] }], duty: [du('standby', 'A-1', '2026-12-10'), du('other_duty', 'A-2', '2026-12-10'), du('pos_mobile', 'A-2', '2026-12-10')] }));
ok(dr.shiftOf('A-1', '2026-12-10')?.kind === 'booth' && dr.shiftOf('A-2', '2026-12-10')?.kind === 'pos_mobile' && !dr.shiftOf('A-2', '2026-12-11'), 'booth, standby, POS Mobile, other duty, market: the first is shown');
ok(dr.cover('A', '2026-12-10').here === 1 && dr.cover('A', '2026-12-10').short, 'a person on duty is not at the branch');
// (SQL 89) the Zone-Lead's answer for each staff member
const zl = (duty: string[]) => [{ staff_id: 'Z', name: 'Lead', day: '2026-12-10', at: '', branches: 1, tasks: 8, note: '', duty }];
const tr = new Roster(page({ leave: [lv('B-1', 'ANNUAL', '2026-12-10')], lines: [{ ...booth, start: '2026-12-10', end: '2026-12-10', staff_ids: ['A-1', 'A-2'] }], duty: [du('standby', 'B-2', '2026-12-10')],
  zone_log: zl(['A-1|DAILY|25|', 'A-2|BOOTH|30|', 'A-3|LEAVE|0|', 'B-1|DAILY|25|', 'B-2|DAILY|25|', 'X|HACK|1|']) }));
const D10 = '2026-12-10', told = (x: string) => tr.toldCheck({ sid: x.split('|')[0], type: x.split('|')[1], exp: 0, text: '' }, D10);
ok(tr.isHere('A-1', D10) && tr.shiftOf('A-2', D10)?.name === booth.name && tr.shiftOf('A-2', D10)?.by === 'Lead' && !tr.shiftOf('A-3', D10) && tr.isHere('A-3', D10), 'the answer comes before the plan; leave needs a leave record');
ok(!!tr.awayOf('B-1', D10) && !tr.isHere('B-1', D10) && tr.shiftOf('B-2', D10)?.kind === 'standby', 'a leave record and a Standby VIP entry stay');
ok(/is planned/.test(told('A-1|DAILY')) && told('A-2|BOOTH') === '' && told('A-3|LEAVE') === 'Leave requested, no record yet' && told('B-1|DAILY') === 'Annual Leave is recorded' && told('A-3|MARKET') === 'Not on the market plan' && told('A-3|DAILY') === '', 'differences to check', [told('A-1|DAILY'), told('B-1|DAILY')]);
ok(JSON.stringify(readTold(['A-1|POS_MOBILE|12.5|Street 1', 'bad'])) === JSON.stringify([{ sid: 'A-1', type: 'POS_MOBILE', exp: 12.5, text: 'Street 1' }]) && !readTold(null).length, 'expected KPI is read');
// checks before saving
let k = leaveCheck(new Roster(page({ lines: [{ ...booth, start: '2026-12-10', end: '2026-12-10' }] })), ['A-1'], { kind: 'ANNUAL', start: '2026-12-10', end: '2026-12-10' });
ok(k.shifts[0] === 'P A-1: Booth X' && k.short[0] === 'Alpha Branch: 1 of 3 staff left', 'booth clash and shortage are shown', k);
k = leaveCheck(r, ['A-1', 'A-2'], { kind: 'SICK', start: '2026-12-10', end: '2026-12-11' }); ok(k.short.length === 1, 'two of one branch together');
ok(!leaveCheck(r, ['A-1', 'B-1'], { kind: 'SICK', start: '2026-12-10', end: '2026-12-11' }).short.length && !leaveCheck(r, ['A-1', 'A-2'], { kind: 'LATE', start: '2026-12-10', end: '2026-12-10' }).short.length, 'one each, and late: no warning');
ok(totalLeaveDays(lv('A-1', 'ANNUAL', '2026-12-10', '2026-12-14'), '2026-12-01', '2026-12-31') === 3 && totalLeaveDays(lv('A-1', 'ANNUAL', '2026-12-30', '2027-01-04'), '2026-12-01', '2026-12-31') === 2 && totalLeaveDays(lv('A-1', 'SICK', '2026-12-10', '2026-12-10', 'PM'), '2026-12-01', '2026-12-31') === 0.5, 'leave days: working days inside the period');
const pl = leaveByPerson([lv('A-1', 'ANNUAL', '2026-12-10', '2026-12-14'), lv('B-1', 'LATE', '2026-12-09', '2026-12-09'), lv('A-1', 'SICK', '2026-12-16', '2026-12-16', 'AM'), lv('A-1', 'LATE', '2026-12-17', '2026-12-17'), lv('B-1', 'SICK', '2026-12-30', '2027-01-04')], '2026-12-01', '2026-12-31');
ok(pl.length === 2 && pl[0].id === 'A-1' && pl[0].ANNUAL === 3 && pl[0].SICK === 0.5 && pl[0].days === 3.5 && pl[0].LATE === 1 && pl[0].EARLY === 0 && pl[0].last === '2026-12-17' && pl[0].rows.length === 3, 'one line per person: days and times', pl[0]);
ok(pl[1].SICK === 2 && pl[1].days === 2 && pl[1].LATE === 1, 'only the days inside the period; late is not a leave day', pl[1]);
ok(Math.abs(kmBetween({ id: '', name: '', lat: 11.55, lng: 104.9 }, { id: '', name: '', lat: 11.56, lng: 104.91 })! - 1.55) < 0.05, 'distance');

// file
const head = ['Staff ID', 'Type', 'Start Date', 'End Date', 'Day', 'Time', 'Approved By', 'Note'];
const f = readLeaveRows([['Leave Records'], head, ['7001', 'Annual Leave', '2027-01-04', '2027-01-05', '', '', 'Sup One', 'x'], ['7002', 'late', '46391', '', '', '0.375', 'Sup', ''], ['7003', 'SL', '2027-01-04', '', 'Morning', '', 'Sup', ''], ['7004', 'Holiday', '2027-01-04', '', '', '', 'Sup', ''], ['7005', 'Sick', '03/04/2027', '', '', '', 'Sup', ''], ['7006', 'Sick', '2027-01-04', '2027-01-01', '', '', 'Sup', ''], ['7007', 'Sick', '2027-01-04', '', '', '', '', ''], ['', '', '', '', '', '', '', '']]);
ok(f.length === 7 && f[0].data?.end_date === '2027-01-05' && f[0].row === 3, 'rows and Excel row numbers', f);
ok(f[1].data?.start_date === '2027-01-04' && f[1].data?.at_time === '09:00' && f[1].data?.kind === 'LATE', 'Excel date and time numbers', f[1]);
ok(f[2].data?.part === 'AM' && f[2].data?.end_date === '2027-01-04', 'half day, one date');
ok(f.slice(3).every((x) => x.problem && !x.data) && /not clear/.test(f[4].problem), 'wrong rows say why; an unclear date is refused', f.slice(3).map((x) => x.problem));
ok(readTime('4:30 PM') === '16:30' && readTime('25:00') === null && readTime('12:15 am') === '00:15' && readTime('') === '', 'times');
let threw = false; try { readLeaveRows([['a', 'b']]); } catch { threw = true; } ok(threw, 'a file without the headings is refused');
if (bad) process.exit(1);
