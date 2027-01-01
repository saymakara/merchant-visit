/** (27 Dec 2026) Leave records: the list, the period's figures, Excel in and out. */
import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Plus, TrendingUp, Upload } from 'lucide-react';
import { importLeave, type LeaveKind, type LeaveRow } from '../../services/resourceService';
import { LEAVE_COLUMNS, LEAVE_KINDS, branchLabel, branchShort, compareBranchCode, daysBetween, isFullLeave, leaveByPerson, leaveLabel, readLeaveRows, restDay, totalLeaveDays, type LeaveFileRow, type PersonLeave, type Roster } from '../../utils/resourcePlan';
import { parseCsv } from '../../utils/csv';
import { dayLong, rangeLong } from '../../utils/reportPeriods';
import { SortTh, useSort, type SortState } from '../../utils/sort';
import { stampPP, todayPP } from '../../utils/time';
import { getCambodiaHoliday, isWeekendDay } from '../../utils/cambodiaHolidays';
import { buildSmoothSparkPaths } from '../../utils/sparkPath';
import { usePager } from '../../utils/usePager';
import { downloadXlsx, type XRow } from '../../utils/xlsx';
import { readXlsxRows } from '../../utils/xlsxRead';
import { BusyLabel, MaterialDialog, btnLight, btnPrimary, btnRow } from '../MaterialsUi';
import { CrossChannelVelocityChart, type CrossChannelDayPoint, type VelocityLook } from '../Charts';
import { Pager } from '../Pager';
import type { LeaveDraft } from './LeaveForm';
import { Empty, SearchBox, Seg, TONE, Tag, card, field, kindTone, muted, td, th } from './rmUi';

const BAR_COLOR: Record<LeaveKind, string> = { ANNUAL: TONE.leave, SICK: '#8276c9', LATE: '#d9982b', EARLY: '#64748b' };
const SHORT_DATE = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });
/** The Dashboard's Daily Volume graph, with the four types in its slots. */
const SLOT = { ANNUAL: 'pos', SICK: 'sb', LATE: 'khqr', EARLY: 'mv' } as const;
const LOOK: VelocityLook = { all: 'All records', allColor: TONE.leave, series: LEAVE_KINDS.map((x) => ({ key: SLOT[x.k], label: x.label, color: BAR_COLOR[x.k] })), unit: () => 'staff', empty: 'No leave or late record in this period' };
const SHOW_NAMES = 8;
const fmtTick = (d: string) => SHORT_DATE.format(new Date(`${d}T00:00:00Z`));

export type RecPeriod = 'month' | 'lastmonth' | 'next' | 'custom';
const PERIODS: Array<{ id: RecPeriod; label: string }> = [{ id: 'month', label: 'This month' }, { id: 'lastmonth', label: 'Last month' }, { id: 'next', label: 'Next 30 days' }, { id: 'custom', label: 'Custom' }];
type View = 'records' | 'people';
const VIEWS: Array<{ id: View; label: string }> = [{ id: 'records', label: 'All records' }, { id: 'people', label: 'By person' }];
const amount = (l: LeaveRow): string => {
  if (!isFullLeave(l)) return l.time || '—';
  if (l.part !== 'FULL') return l.part === 'AM' ? 'Morning' : 'Afternoon';
  const n = totalLeaveDays(l, l.start, l.end);
  return n === 1 ? '1 day' : `${n} days`;
};

export const LeaveRecords: React.FC<{
  roster: Roster; period: RecPeriod; setPeriod: (p: RecPeriod) => void; from: string; to: string; setRange: (from: string, to: string) => void; stale: boolean;
  onRecord: (d: LeaveDraft) => void; onSaved: (text: string) => void; triggerToast?: (m: string) => void; /** shown between the graph and the list: the requests */ children?: React.ReactNode;
}> = ({ roster, period, setPeriod, from, to, setRange, stale, onRecord, onSaved, triggerToast, children }) => {
  const { page } = roster, edit = page.can_edit;
  const [q, setQ] = useState(''), [kind, setKind] = useState<LeaveKind | ''>(''), [branch, setBranch] = useState(''), [upload, setUpload] = useState(false);
  const branchOf = (l: LeaveRow) => roster.allStaffById.get(l.staff_id)?.branch_id || '';
  const [view, setView] = useState<View>('records'), [open, setOpen] = useState('');
  const place = (l: Pick<LeaveRow, 'staff_id'>) => {
    const s = roster.allStaffById.get(l.staff_id);
    if (!s) return 'Not in the list now';
    if (s.group === 'Special Shift') return 'Special Shift';
    const b = branchShort(roster.branchById.get(s.branch_id || '')?.name || 'No branch');
    return s.group ? `${b} · ${s.group}` : b;
  };
  const inPeriod = useMemo(() => page.leave.filter((l) => l.start <= to && l.end >= from && (!branch || branchOf(l) === branch)), [page, from, to, branch]);   // eslint-disable-line react-hooks/exhaustive-deps
  const t = q.trim().toLowerCase();
  const rows = useMemo(() => inPeriod.filter((l) => (!kind || l.kind === kind) && (!t || `${l.staff_name} ${l.staff_id} ${place(l)} ${l.approved_by}`.toLowerCase().includes(t))), [inPeriod, kind, t]);   // eslint-disable-line react-hooks/exhaustive-deps
  const { sorted, sort, toggle } = useSort(rows, { staff: (l) => l.staff_name, kind: (l) => leaveLabel(l.kind), date: (l) => l.start, amount: (l) => (isFullLeave(l) ? totalLeaveDays(l, l.start, l.end) : l.time), by: (l) => l.approved_by, at: (l) => l.at });
  const pg = usePager(sorted.length, [from, to, branch, kind, t]);
  const people = useMemo(() => leaveByPerson(rows, from, to), [rows, from, to]);
  const { sorted: persons, sort: pSort, toggle: pToggle } = useSort(people, { staff: (x) => x.name, ANNUAL: (x) => x.ANNUAL, SICK: (x) => x.SICK, days: (x) => x.days, LATE: (x) => x.LATE, EARLY: (x) => x.EARLY, last: (x) => x.last });
  const pp = usePager(persons.length, [from, to, branch, kind, t]);
  const days = (k: LeaveKind) => inPeriod.filter((l) => l.kind === k).reduce((a, l) => a + totalLeaveDays(l, from, to), 0);
  const times = (k: LeaveKind) => inPeriod.filter((l) => l.kind === k).length;
  const awayNow = roster.allStaff.filter((s) => (!branch || s.branch_id === branch) && roster.awayOf(s.id, page.today)).length;
  const summary = useMemo(() => LEAVE_KINDS.map((k) => {
    const lv = isFullLeave({ kind: k.k }), value = lv ? days(k.k) : times(k.k), count = times(k.k);
    return { ...k, lv, value, count, unit: lv ? (value === 1 ? 'day' : 'days') : value === 1 ? 'time' : 'times', color: BAR_COLOR[k.k] };
  }), [inPeriod, from, to]);   // eslint-disable-line react-hooks/exhaustive-deps
  /** One point for every day (a week from 46 days on). Everyone with a record on that day counts 1, half days too; leave is not counted on weekends and holidays. */
  const line = useMemo(() => {
    const all = daysBetween(from, to), step = all.length > 45 ? 7 : 1;
    const out = Array.from({ length: Math.ceil(all.length / step) }, (_, i) => ({ days: all.slice(i * step, (i + 1) * step), n: { ANNUAL: 0, SICK: 0, LATE: 0, EARLY: 0 } as Record<LeaveKind, number>, who: [] as Array<{ kind: LeaveKind; name: string }> }));
    const at = new Map(all.map((d, i) => [d, out[Math.floor(i / step)]]));
    inPeriod.forEach((l) => {
      const seen = new Set<unknown>();
      daysBetween(l.start > from ? l.start : from, isFullLeave(l) ? (l.end < to ? l.end : to) : l.start).forEach((d) => {
        const b = at.get(d);
        if (!b || seen.has(b) || (isFullLeave(l) && restDay(d))) return;
        seen.add(b); b.n[l.kind]++; b.who.push({ kind: l.kind, name: l.staff_name });
      });
    });
    return { weekly: step > 1, out };
  }, [inPeriod, from, to]);
  const points = useMemo(() => line.out.map((b): CrossChannelDayPoint => {
    const d = b.days[0], who = b.who.filter((x) => !kind || x.kind === kind), more = who.length - SHOW_NAMES;
    const lines = who.slice(0, SHOW_NAMES).map((x) => ({ text: kind ? x.name : `${x.name}, ${leaveLabel(x.kind)}`, color: BAR_COLOR[x.kind] }));
    return { label: line.weekly ? fmtTick(d) : d.slice(8), fullLabel: line.weekly ? rangeLong(d, b.days[b.days.length - 1]) : dayLong(d), pos: b.n.ANNUAL, sb: b.n.SICK, khqr: b.n.LATE, mv: b.n.EARLY, cc: 0, activeStaff: 0,
      lines: more > 0 ? [...lines, { text: `and ${more} more`, color: '' }] : lines,
      ...(line.weekly ? {} : { isToday: d === page.today, isWeekend: isWeekendDay(d), holidayName: getCambodiaHoliday(d), dayOfWeek: WEEKDAY.format(new Date(`${d}T00:00:00Z`)) }) };
  }), [line, kind, page.today]);
  const spoken = useMemo(() => `${kind ? leaveLabel(kind) : 'Leave and late'} by ${line.weekly ? 'week' : 'day'}. ${points.map((x) => [x.fullLabel, kind ? x[SLOT[kind]] : x.pos + x.sb + x.khqr + x.mv] as const).filter((x) => x[1]).map((x) => `${x[0]}: ${x[1]}`).join('; ') || 'No record'}.`, [points, kind, line.weekly]);
  const shown = summary.find((x) => x.k === kind);

  const excel = () => {
    const out: XRow[] = [{ s: 1, c: ['Leave Records'] }, { s: 8, c: [rangeLong(from, to)] }, { c: [''] },
      { s: 2, c: ['No.', 'Staff ID', 'Name', 'Branch', 'Type', 'Start Date', 'End Date', 'Day', 'Time', 'Leave Days', 'Reason', ...(edit ? ['Remark'] : []), 'Recorded By', 'Recorded At'] },
      ...sorted.map((l, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, l.staff_id, l.staff_name, place(l), leaveLabel(l.kind), l.start, l.end, !isFullLeave(l) ? '' : l.part === 'FULL' ? 'Full day' : l.part === 'AM' ? 'Morning' : 'Afternoon', l.time || '',
        { n: totalLeaveDays(l, l.start, l.end), s: 20 }, l.approved_by, ...(edit ? [l.note] : []), l.by || '', stampPP(new Date(l.at))] }))];
    downloadXlsx(`Leave_Records_${from}_${to}.xlsx`, [{ name: 'Leave Records', rows: out, widths: [6, 11, 26, 24, 14, 12, 12, 11, 8, 11, 24, ...(edit ? [28] : []), 26, 17], freeze: 4, filter: true, filterRow: 4 },
      { name: 'By Person', rows: [{ s: 1, c: ['Leave Summary by Person'] }, { s: 8, c: [rangeLong(from, to)] }, { c: [''] },
        { s: 2, c: ['No.', 'Staff ID', 'Name', 'Branch', 'Annual Leave Days', 'Sick Leave Days', 'Total Leave Days', 'Late Times', 'Leave Early Times', 'Last Date'] },
        ...persons.map((x, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, x.id, x.name, place({ staff_id: x.id }), ...[x.ANNUAL, x.SICK, x.days, x.LATE, x.EARLY].map((n) => ({ n, s: 20 })), x.last] }))],
        widths: [6, 11, 26, 24, 18, 16, 16, 11, 17, 12], freeze: 4, filter: true, filterRow: 4 }]);
    triggerToast?.('Excel downloaded');
  };

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4 transition-opacity ${stale ? 'opacity-60' : ''}`} aria-label="Leave graph">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="mr-auto flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 bg-sky-500/15 text-sky-600"><TrendingUp className="w-3.5 h-3.5" aria-hidden /></span>
            <div>
              <h3 className="text-base font-semibold">Leave and late by {line.weekly ? 'week' : 'day'}</h3>
              <p className={`text-xs ${muted}`}>{rangeLong(from, to)}. On leave today: {awayNow}</p>
            </div>
          </div>
          {period === 'custom' && <span className="flex flex-wrap items-center gap-2"><input type="date" aria-label="From" className={`${field} !w-auto`} value={from} max={to} onChange={(e) => e.target.value && setRange(e.target.value, to < e.target.value ? e.target.value : to)} /><input type="date" aria-label="To" className={`${field} !w-auto`} value={to} min={from} onChange={(e) => e.target.value && setRange(from, e.target.value)} /></span>}
          <Seg id="recperiod" name="Period" items={PERIODS} value={period} onChange={setPeriod} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50/90 px-2.5 py-0.5 text-slate-800">
            <i className="w-3.5 border-t-2" style={{ borderColor: shown?.color ?? LOOK.allColor }} aria-hidden />{shown?.label ?? 'All records'}
            <span className="font-figure font-bold text-slate-900">{shown ? `${shown.value} ${shown.unit}` : inPeriod.length}</span>
          </span>
          {kind && <button type="button" onClick={() => setKind('')} className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[#004e75] hover:bg-sky-100 cursor-pointer">All types ×</button>}
        </div>
        <CrossChannelVelocityChart items={points} focusChannel={kind ? SLOT[kind] : 'ALL'} height={248} ariaLabel={spoken} look={LOOK} />
        <div role="group" aria-label="Type" className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 lg:grid-cols-4">
          {summary.map((x) => {
            const on = kind === x.k, spark = line.out.map((b) => b.n[x.k]), path = buildSmoothSparkPaths(spark.length > 1 ? spark : [spark[0] || 0, spark[0] || 0], 46, 18);
            return (
              <button key={x.k} type="button" aria-pressed={on} onClick={() => setKind(on ? '' : x.k)} style={on ? { borderColor: x.color, backgroundColor: `${x.color}12` } : undefined}
                className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${on ? '' : 'border-slate-200/70 bg-slate-50/75 hover:border-slate-300'} ${kind && !on ? 'opacity-60 hover:opacity-100' : ''}`}>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"><i className="w-2 h-2 rounded-full shrink-0" style={{ background: x.color }} aria-hidden />{x.label}</span>
                <span className="mt-1 flex items-end justify-between gap-2 text-xs text-slate-500">
                  <span><b className="font-figure text-base font-bold text-slate-900">{x.value}</b> {x.unit}</span>
                  <svg width="46" height="18" viewBox="0 0 46 18" className="shrink-0 overflow-visible" aria-hidden><path d={path.areaPath} fill={x.color} opacity=".12" /><path d={path.linePath} fill="none" stroke={x.color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /><circle cx={path.lastX} cy={path.lastY} r="2" fill={x.color} /></svg>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {children}
      <section className={`${card} !rounded-2xl overflow-hidden`} aria-label="Leave records">
        <div className="p-4 flex flex-wrap items-center gap-3">
          <h3 className="text-base font-semibold">Leave records</h3>
          <span className="flex flex-wrap gap-2 lg:ml-auto">
            <button type="button" className={btnLight} disabled={!sorted.length} onClick={excel}><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden />Export Excel</button>
            {edit && <button type="button" className={btnLight} onClick={() => setUpload(true)}><Upload className="w-3.5 h-3.5" aria-hidden />Upload Excel</button>}
            {edit && <button type="button" className={btnPrimary} onClick={() => onRecord({})}><Plus className="w-4 h-4" aria-hidden />Add record</button>}
          </span>
          <span className="basis-full h-0 max-lg:hidden" />
          <Seg id="recview" name="View" items={VIEWS} value={view} onChange={setView} />
          <SearchBox value={q} set={setQ} hint="Search name or ID" className="w-full sm:w-60" />
          <select className={`${field} !w-auto`} value={kind} onChange={(e) => setKind(e.target.value as LeaveKind | '')} aria-label="Type"><option value="">All types</option>{LEAVE_KINDS.map((k) => <option key={k.k} value={k.k}>{k.label}</option>)}</select>
          <select className={`${field} !w-auto max-w-full`} value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch"><option value="">All branches</option>{[...page.branches].filter((b) => roster.team.has(b.id)).sort(compareBranchCode).map((b) => <option key={b.id} value={b.id}>{branchLabel(b.name, b.id)}</option>)}</select>
          <span className="text-xs text-slate-500">{rangeLong(from, to)}</span>
        </div>
        {view === 'people' ? <PeopleTable list={persons.slice(pp.start, pp.drawEnd)} from={from} to={to} place={(id) => place({ staff_id: id })} open={open} setOpen={setOpen} sort={pSort} toggle={pToggle} stale={stale} onEdit={edit ? (row) => onRecord({ row }) : undefined} /> : (
        <div className={`overflow-x-auto transition-opacity ${stale ? 'opacity-60' : ''}`}>
          <table className="w-full text-left">
            <thead><tr>
              <SortTh k="staff" sort={sort} onSort={toggle} className={th}>Staff</SortTh><SortTh k="kind" sort={sort} onSort={toggle} className={th}>Type</SortTh><SortTh k="date" sort={sort} onSort={toggle} className={th}>Date</SortTh>
              <SortTh k="amount" sort={sort} onSort={toggle} className={th} align="center">Time or days</SortTh><SortTh k="by" sort={sort} onSort={toggle} className={th}>Reason</SortTh><SortTh k="at" sort={sort} onSort={toggle} className={th}>Recorded</SortTh>{edit && <th className={`${th} text-center`}>Action</th>}
            </tr></thead>
            <tbody>
              {sorted.slice(pg.start, pg.drawEnd).map((l) => (
                <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className={td}><span className="block">{l.staff_name}</span><span className="block text-xs text-slate-500">{l.staff_id}, {place(l)}</span></td>
                  <td className={td}><Tag tone={kindTone(l.kind)}>{leaveLabel(l.kind)}</Tag></td>
                  <td className={`${td} font-figure`}>{rangeLong(l.start, l.end)}</td>
                  <td className={`${td} text-center font-figure`}>{amount(l)}</td>
                  <td className={td}><span className="block">{l.approved_by}</span>{l.note && <span className="block text-xs text-slate-500 max-w-64 truncate" title={l.note}>{l.note}</span>}</td>
                  <td className={td}><span className="block font-figure">{stampPP(new Date(l.at))}</span><span className="block text-xs text-slate-500">{l.by}</span></td>
                  {edit && <td className={`${td} text-center`}><button type="button" className={btnRow} onClick={() => onRecord({ row: l })} aria-label={`Edit ${l.staff_name}, ${dayLong(l.start)}`}>Edit</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
          {!sorted.length && <Empty title="No records" text={kind || t || branch ? 'Change the filters.' : edit ? 'Add the first record of this period.' : 'Nothing is recorded in this period.'}>{edit && !kind && !t && !branch && <button type="button" className={`${btnPrimary} mt-2`} onClick={() => onRecord({})}><Plus className="w-4 h-4" aria-hidden />Add record</button>}</Empty>}
        </div>)}
        {view === 'people' ? <Pager pg={pp} label="people" /> : <Pager pg={pg} label="records" />}
      </section>
      {upload && <UploadDialog roster={roster} onClose={() => setUpload(false)} onSaved={onSaved} />}
    </div>
  );
};

/** One line per person; Details opens the person's records of the period. */
const PeopleTable: React.FC<{
  list: PersonLeave[]; from: string; to: string; place: (id: string) => string; open: string; setOpen: (id: string) => void; stale: boolean; onEdit?: (l: LeaveRow) => void;
  sort: SortState | null; toggle: (key: string) => void;
}> = ({ list, from, to, place, open, setOpen, sort, toggle, stale, onEdit }) => {
  const num = (n: number, strong = false) => <td className={`${td} text-center font-figure ${n ? (strong ? 'font-semibold' : '') : 'text-slate-300'}`}>{n}</td>;
  const heads: Array<[string, string]> = [['ANNUAL', 'Annual (days)'], ['SICK', 'Sick (days)'], ['days', 'Total leave (days)'], ['LATE', 'Late (times)'], ['EARLY', 'Leave early (times)'], ['last', 'Last date']];
  return (
    <div className={`overflow-x-auto transition-opacity ${stale ? 'opacity-60' : ''}`}>
      <table className="w-full text-left" aria-label={`Leave by person, ${rangeLong(from, to)}`}>
        <thead><tr>
          <SortTh k="staff" sort={sort} onSort={toggle} className={th}>Staff</SortTh>
          {heads.map(([k, text]) => <SortTh key={k} k={k} sort={sort} onSort={toggle} className={th} align="center">{text}</SortTh>)}
          <th className={`${th} text-center`}>Action</th>
        </tr></thead>
        <tbody>
          {list.map((x) => (
            <React.Fragment key={x.id}>
              <tr className="border-t border-slate-100 hover:bg-slate-50">
                <td className={td}><span className="block">{x.name}</span><span className="block text-xs text-slate-500">{x.id}, {place(x.id)}</span></td>
                {num(x.ANNUAL)}{num(x.SICK)}{num(x.days, true)}{num(x.LATE)}{num(x.EARLY)}
                <td className={`${td} text-center font-figure`}>{dayLong(x.last)}</td>
                <td className={`${td} text-center`}><button type="button" className={btnRow} aria-expanded={open === x.id} aria-label={`Details of ${x.name}`} onClick={() => setOpen(open === x.id ? '' : x.id)}>{open === x.id ? 'Close' : 'Details'}</button></td>
              </tr>
              {open === x.id && (
                <tr className="bg-slate-50/70"><td colSpan={8} className="px-3 pb-4 pt-1">
                  <ul className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {x.rows.map((l) => (
                      <li key={l.id} className="px-4 py-2.5 text-sm flex flex-wrap items-center gap-x-5 gap-y-1">
                        <span className="w-28"><Tag tone={kindTone(l.kind)}>{leaveLabel(l.kind)}</Tag></span><span className="font-figure whitespace-nowrap">{rangeLong(l.start, l.end)}</span><span className="font-figure w-20">{amount(l)}</span>
                        <span className="flex-1 min-w-52 text-slate-600">{l.approved_by}</span>
                        {onEdit && <button type="button" className={btnRow} onClick={() => onEdit(l)} aria-label={`Edit ${l.staff_name}, ${dayLong(l.start)}`}>Edit</button>}
                      </li>
                    ))}
                  </ul>
                </td></tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      {!list.length && <Empty title="No records" text="Change the period or the filters." />}
    </div>
  );
};

const UploadDialog: React.FC<{ roster: Roster; onClose: () => void; onSaved: (text: string) => void }> = ({ roster, onClose, onSaved }) => {
  const [rows, setRows] = useState<LeaveFileRow[] | null>(null), [name, setName] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(0), pick = useRef<HTMLInputElement | null>(null);
  const good = (rows || []).filter((r) => r.data), bad = (rows || []).filter((r) => r.problem);
  const template = () => {
    const y = todayPP(), s = roster.page.staff[0];
    downloadXlsx('Leave_Records_Template.xlsx', [{ name: 'Leave Records', rows: [{ s: 2, c: [...LEAVE_COLUMNS] }, { s: 12, c: [s?.id || '', 'Annual Leave', y, y, 'Full day', '', 'Personal matter', 'Example, please replace'] }], widths: [12, 16, 13, 13, 12, 9, 26, 30], freeze: 1 },
      { name: 'How to fill', rows: [{ s: 2, c: ['Column', 'What to write'] }, ...([['Type', 'Annual Leave, Sick Leave, Late or Leave early'], ['Start Date, End Date', 'Year-month-day, for example 2027-01-04. End Date can be empty for one day'], ['Day', 'Full day, Morning or Afternoon (leave only)'], ['Time', 'For Late or Leave early, for example 09:00'], ['Remark', 'Optional']].map((r): XRow => ({ s: 12, c: r })))], widths: [22, 70] }]);
  };
  const read = async (file: File) => {
    setError(''); setRows(null); setName(file.name); setDone(0);
    try {
      if (file.size > 5_000_000) throw new Error('The file is larger than 5 MB.');
      const r = readLeaveRows(/\.xlsx$/i.test(file.name) ? await readXlsxRows(file) : parseCsv(await file.text()));
      if (!r.length) throw new Error('The file has no records.');
      if (r.length > 500) throw new Error(`The file has ${r.length} rows. Please upload up to 500 at once.`);
      setRows(r.map((x) => (x.data && !roster.allStaffById.has(x.staff_id) ? { ...x, data: null, problem: 'Staff ID is not in the staff list' } : x)));
    } catch (e: any) { setError(String(e?.message || e)); }
  };
  const save = async () => {
    setBusy(true); setError('');
    try {
      const r = await importLeave(good.map((g) => g.data!));
      const failed = r.errors.map((x) => ({ row: x.row, staff_id: x.staff_id, data: null, problem: x.message }));
      const text = r.saved === 1 ? '1 record saved' : `${r.saved} records saved`;
      if (!failed.length && !bad.length) { onSaved(text); onClose(); return; }
      if (r.saved) onSaved(text);
      setDone(r.saved); setRows([...bad, ...failed].sort((a, b) => a.row - b.row));
    } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(false); }
  };
  return (
    <MaterialDialog open title="Upload leave records" sub="Excel or CSV, up to 500 rows" busy={busy} onClose={onClose} footer={(
      <>
        <button type="button" className={`${btnLight} mr-auto`} onClick={template}><Download className="w-3.5 h-3.5" aria-hidden />Template</button>
        <button type="button" className={btnLight} disabled={busy} onClick={onClose}>{done ? 'Close' : 'Cancel'}</button>
        <button type="button" className={btnPrimary} disabled={busy || !good.length} onClick={() => void save()}><BusyLabel busy={busy}>{good.length === 1 ? 'Save 1 record' : `Save ${good.length} records`}</BusyLabel></button>
      </>
    )}>
      <div className="flex flex-col gap-4">
        <button type="button" onClick={() => pick.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read(f); }}
          className="rounded-2xl border-2 border-dashed border-slate-300 bg-white hover:border-[#2f7fb5] px-4 py-8 text-center cursor-pointer transition-colors"><Upload className="w-6 h-6 mx-auto text-slate-400" aria-hidden /><span className="block mt-2 text-sm font-medium text-slate-700">{name || 'Choose a file'}</span><span className="block text-xs text-slate-500">or drop it here</span></button>
        <input ref={pick} type="file" accept=".xlsx,.csv" className="hidden" aria-label="Leave file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
        {error && <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">{error}</p>}
        {rows && <p className="text-sm text-slate-700" role="status">{done > 0 && `${done} saved. `}{good.length > 0 && `${good.length} ready to save. `}{bad.length > 0 && `${bad.length} to correct in the file, then upload only those again.`}</p>}
        {bad.length > 0 && <ul className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 max-h-72 overflow-y-auto">{bad.map((b) => <li key={b.row} className="px-4 py-2.5 text-sm flex gap-3"><span className="text-slate-500 whitespace-nowrap">Row {b.row}</span><span className="text-slate-700">{b.staff_id && `${b.staff_id}: `}{b.problem}</span></li>)}</ul>}
      </div>
    </MaterialDialog>
  );
};
