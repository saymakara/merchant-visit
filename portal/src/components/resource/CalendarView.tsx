/** (27 Dec 2026) Calendar: one month, by branch or by staff. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DUTIES, HEAD_OFFICE, branchCode, branchLabel, branchShort, compareBranchCode, daysBetween, isFullLeave, leaveLabel, restDay, type Roster } from '../../utils/resourcePlan';
import { dayLong } from '../../utils/reportPeriods';
import { usePager } from '../../utils/usePager';
import { addDaysYmd } from '../../utils/time';
import { Pager } from '../Pager';
import type { LeaveDraft } from './LeaveForm';
import { Empty, SearchBox, Seg, TONE, card, field, muted } from './rmUi';

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const wd = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const firstOf = (d: string) => `${d.slice(0, 7)}-01`;

export const CalendarView: React.FC<{ roster: Roster; month: string; setMonth: (first: string) => void; canEdit: boolean; onRecord: (d: LeaveDraft) => void; onDay: (d: string) => void }> = ({ roster, month, setMonth, canEdit, onRecord, onDay }) => {
  const { page } = roster;
  const [by, setBy] = useState<'branch' | 'staff'>('branch'), [q, setQ] = useState(''), [branch, setBranch] = useState('');
  const days = useMemo(() => daysBetween(month, addDaysYmd(firstOf(addDaysYmd(month, 32)), -1)), [month]);
  const t = q.trim().toLowerCase();
  const branches = useMemo(() => roster.branches.filter((b) => !t || `${b.name} ${branchCode(b.id)}`.toLowerCase().includes(t)), [roster, t]);
  const staff = useMemo(() => page.staff.filter((s) => (!branch || s.branch_id === branch) && (!t || `${s.name} ${s.id}`.toLowerCase().includes(t))), [page, branch, t]);
  const pg = usePager(staff.length, [branch, t]);
  const step = 'w-9 h-9 grid place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const move = (n: number) => setMonth(n > 0 ? firstOf(addDaysYmd(month, 32)) : firstOf(addDaysYmd(month, -1)));
  // a narrow screen opens the month at today
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => { const el = box.current, i = days.indexOf(page.today); if (el) el.scrollLeft = i < 3 ? 0 : (el.scrollWidth - el.clientWidth) * (i / (days.length - 1)); }, [days, by, page.today]);
  const legend = by === 'branch' ? [['Everyone', '#dcebf5'], ['Some away', '#8dbbd9'], ['Too few', '#e3b04f']] : [...DUTIES.map((d) => [d.label, TONE[d.k]]), ['Leave', TONE.leave], ['Late or early', TONE.late]];
  const cell = 'h-8 min-w-7 rounded-lg grid place-items-center text-xs font-medium w-full';
  const first = 'sticky left-0 z-10 !bg-white !shadow-none text-left text-sm font-normal !pl-5 pr-3 py-0.5 w-36 sm:w-44 min-w-36 sm:min-w-44 max-w-36 sm:max-w-44';
  const codeSticky = 'sticky left-[calc(9rem+3px)] sm:left-[calc(11rem+3px)] z-10 !bg-white !shadow-[-3px_0_0_#fff]';
  const rest = useMemo(() => new Map(days.map((d) => [d, restDay(d)])), [days]);

  return (
    <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4`} aria-label="Calendar">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <button type="button" className={step} aria-label="Month before" disabled={month <= addDaysYmd(page.today, -365)} onClick={() => move(-1)}><ChevronLeft className="w-4 h-4" /></button>
          <h2 className="text-lg font-semibold tracking-tight min-w-40 text-center">{MONTH.format(new Date(`${month}T00:00:00Z`))}</h2>
          <button type="button" className={step} aria-label="Next month" disabled={month >= addDaysYmd(page.today, 335)} onClick={() => move(1)}><ChevronRight className="w-4 h-4" /></button>
        </div>
        <Seg id="calby" name="Show" value={by} onChange={setBy} items={[{ id: 'branch', label: 'By branch' }, { id: 'staff', label: 'By staff' }]} />
        <SearchBox value={q} set={setQ} hint={by === 'branch' ? 'Search branch' : 'Search name or ID'} className="w-full sm:w-52" />
        {by === 'staff' && <select className={`${field} !w-auto max-w-full`} value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch"><option value="">All branches</option>{[...page.branches].filter((b) => roster.team.has(b.id)).sort(compareBranchCode).map((b) => <option key={b.id} value={b.id}>{branchLabel(b.name, b.id)}</option>)}</select>}
        <span className="flex flex-wrap gap-x-4 gap-y-1 lg:ml-auto">{legend.map(([n, c]) => <span key={n} className="flex items-center gap-1.5 text-xs text-slate-500"><i className="w-2.5 h-2.5 rounded-[4px]" style={{ background: c }} aria-hidden />{n}</span>)}</span>
      </div>
      <p className={`text-sm ${muted} -mt-1`}>{by === 'branch' ? 'The number is how many staff are planned at the branch. Choose a day to see it.' : canEdit ? 'Choose a day to add or edit a record.' : 'Letters: A annual, S sick, L late, E leave early, B booth, V standby VIP, P POS Mobile, O other duty, M market.'}</p>
      <div ref={box} className="overflow-x-auto custom-scrollbar -mx-5 pr-5 pb-1">
        {/* two heading rows, so the phone view keeps it as a calendar that scrolls sideways */}
        <table className="border-separate [border-spacing:3px] w-full">
          <thead className="!bg-transparent !shadow-none !border-0">
            {[0, 1].map((r) => (
              <tr key={r} className="!bg-transparent">
                <th className={`!bg-white !shadow-none sticky left-0 z-10 ${r === 1 ? '!pl-5 !pr-3 !py-0 text-left !text-slate-500' : '!p-0'}`} aria-hidden={r === 0 || undefined}>{r === 1 ? (by === 'branch' ? 'Branch Name' : 'Staff') : null}</th>
                {by === 'branch' && <th className={`${codeSticky} ${r === 1 ? '!px-2 !py-0 text-center !text-slate-500' : '!p-0'}`} aria-hidden={r === 0 || undefined}>{r === 1 ? 'Branch Code' : null}</th>}
                {days.map((d) => <th key={d} className={`!bg-transparent !shadow-none !p-0 !tracking-normal text-center ${d === page.today ? '!text-[#2f7fb5] !font-bold' : rest.get(d) ? '!text-slate-300' : '!text-slate-500'}`} title={rest.get(d) || undefined}>{r ? Number(d.slice(8)) : WD[wd(d)]}</th>)}
              </tr>
            ))}
          </thead>
          <tbody>
            {by === 'branch' ? branches.map((b) => (
              <tr key={b.id}>
                <th scope="row" className={first}><span className="block truncate" title={b.name}>{branchShort(b.name)}</span></th>
                <td className={`${codeSticky} text-center font-figure text-sm text-slate-600 !px-2 py-0.5 whitespace-nowrap`}>{branchCode(b.id) || '—'}</td>
                {days.map((d) => {
                  const c = roster.cover(b.id, d), off = rest.get(d);
                  return <td key={d} className="!p-0"><button type="button" onClick={() => onDay(d)} aria-label={`${b.name}, ${dayLong(d)}: ${off || `${c.here} of ${c.total}`}`} title={`${dayLong(d)}: ${off || `${c.here} of ${c.total} at the branch`}`}
                    className={`${cell} cursor-pointer hover:ring-2 hover:ring-[#2f7fb5]/40 ${off ? 'bg-slate-50 text-slate-300' : c.short ? 'bg-[#e3b04f] text-[#3f2a02]' : c.here < c.total ? 'bg-[#8dbbd9] text-[#0d3a57]' : 'bg-[#dcebf5] text-[#3c6f93]'}`}>{off ? '' : c.here}</button></td>;
                })}
              </tr>
            )) : staff.slice(pg.start, pg.drawEnd).map((s) => (
              <tr key={s.id}>
                <th scope="row" className={first}><span className="block truncate" title={s.name}>{s.name}</span><span className="block text-[11px] text-slate-400 truncate">{branchShort(s.branch_id === HEAD_OFFICE ? 'Head Office' : roster.branchById.get(s.branch_id || '')?.name || 'No branch')}</span></th>
                {days.map((d) => {
                  const ls = roster.leaveOf(s.id, d), l = ls.find(isFullLeave) || ls[0], w = roster.shiftOf(s.id, d);
                  const full = l && isFullLeave(l), bg = full ? TONE.leave : w ? TONE[w.kind] : l ? TONE.late : '';
                  const letter = full || (l && !w) ? { ANNUAL: 'A', SICK: 'S', LATE: 'L', EARLY: 'E' }[l!.kind] : w ? DUTIES.find((x) => x.k === w.kind)!.letter : '';
                  const say = [...ls.map((x) => leaveLabel(x.kind) + (x.part === 'AM' ? ', morning' : x.part === 'PM' ? ', afternoon' : x.time ? `, ${x.time}` : '')), w && !full ? `${DUTIES.find((x) => x.k === w.kind)!.label}: ${w.name}` : ''].filter(Boolean).join('; ') || rest.get(d) || 'At the branch';
                  const cls = `${cell} ${bg ? 'text-white' : rest.get(d) ? 'bg-slate-50' : 'bg-slate-100'}`;
                  return <td key={d} className="!p-0">{canEdit ? <button type="button" className={`${cls} cursor-pointer hover:ring-2 hover:ring-[#2f7fb5]/40`} style={bg ? { background: bg } : undefined} title={`${dayLong(d)}: ${say}`} aria-label={`${s.name}, ${dayLong(d)}: ${say}`} onClick={() => onRecord(l ? { row: l } : { staff_ids: [s.id], day: d })}>{letter}</button>
                    : <span className={cls} style={bg ? { background: bg } : undefined} title={`${dayLong(d)}: ${say}`}>{letter}</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {(by === 'branch' ? branches : staff).length === 0 && <Empty title="Nothing found" text="Change the search." />}
      </div>
      {by === 'staff' && staff.length > 50 && <Pager pg={pg} label="staff" />}
    </section>
  );
};
