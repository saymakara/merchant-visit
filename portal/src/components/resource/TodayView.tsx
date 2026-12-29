/** (27 Dec 2026) Today: where everyone is, branch by branch. One dot is one person. */
import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { LeaveRow, RmLine, RmStaff } from '../../services/resourceService';
import { HEAD_OFFICE, branchCode, branchLabel, branchShort, leaveLabel, restDay, type Roster } from '../../utils/resourcePlan';
import { dayLong } from '../../utils/reportPeriods';
import { addDaysYmd } from '../../utils/time';
import { MaterialDialog, btnLight, btnPrimary } from '../MaterialsUi';
import type { LeaveDraft } from './LeaveForm';
import { Empty, TONE, Tag, card, muted, type Tone } from './rmUi';

type Place = 'branch' | 'booth' | 'market' | 'leave';
interface Person { s: RmStaff; place: Place; line?: RmLine; leave?: LeaveRow; other: LeaveRow[] }
const PLACES: Array<{ id: Place; label: string }> = [{ id: 'branch', label: 'At their branch' }, { id: 'booth', label: 'Booth' }, { id: 'market', label: 'Market' }, { id: 'leave', label: 'On leave' }];
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });
const why = (p: Person): string => (p.leave ? `${leaveLabel(p.leave.kind)}${p.leave.part === 'AM' ? ', morning' : p.leave.part === 'PM' ? ', afternoon' : ''}` : p.line ? p.line.name : 'At the branch');
const timed = (l: LeaveRow) => `${l.kind === 'LATE' ? 'Late' : 'Leaves early'}${l.time ? `, ${l.time}` : ''}`;

export const TodayView: React.FC<{ roster: Roster; day: string; setDay: (d: string) => void; onRecord: (d: LeaveDraft) => void }> = ({ roster, day, setDay, onRecord }) => {
  const { page } = roster, rest = restDay(day);
  const [open, setOpen] = useState<string | null>(null);
  const people = useMemo(() => page.staff.map((s): Person => {
    const leave = roster.awayOf(s.id, day), line = leave ? undefined : roster.shiftOf(s.id, day);
    return { s, leave, line, place: leave ? 'leave' : line ? line.kind : 'branch', other: roster.leaveOf(s.id, day).filter((l) => l.kind === 'LATE' || l.kind === 'EARLY') };
  }), [page, roster, day]);
  const byBranch = useMemo(() => { const m = new Map<string, Person[]>(); people.forEach((p) => { const b = p.s.branch_id || ''; m.set(b, [...(m.get(b) || []), p]); }); return m; }, [people]);
  const count = (id: Place) => people.filter((p) => p.place === id).length;
  const late = people.filter((p) => p.other.length), away = people.filter((p) => p.place !== 'branch' || p.other.length);
  const short = roster.branches.filter((b) => roster.cover(b.id, day).short);
  const boards = [...roster.branches].sort((a, b) => Number(roster.cover(b.id, day).short) - Number(roster.cover(a.id, day).short) || a.name.localeCompare(b.name));
  const office = page.branches.find((b) => b.id === HEAD_OFFICE && byBranch.has(b.id));
  const step = 'w-9 h-9 grid place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer';
  const total = people.length || 1, opened = open ? byBranch.get(open) || [] : [];

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} !rounded-3xl p-5 sm:p-7 flex flex-col gap-6`} aria-label="Staff on this day">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">{day === page.today ? 'Today' : DAY.format(new Date(`${day}T00:00:00Z`))}</h2>
            <p className={`text-sm ${muted}`}>{day === page.today ? `${DAY.format(new Date(`${day}T00:00:00Z`))}, ` : ''}{dayLong(day)}{rest && rest !== 'Weekend' ? `, ${rest}` : ''}</p>
          </div>
          <div className="flex items-center gap-2">
            {day !== page.today && <button type="button" className={btnLight} onClick={() => setDay(page.today)}>Today</button>}
            <button type="button" className={step} aria-label="Day before" disabled={day <= page.from} onClick={() => setDay(addDaysYmd(day, -1))}><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" className={step} aria-label="Next day" disabled={day >= page.to} onClick={() => setDay(addDaysYmd(day, 1))}><ChevronRight className="w-4 h-4" /></button>
            {page.can_edit && <button type="button" className={btnPrimary} onClick={() => onRecord({ day })}><Plus className="w-4 h-4" aria-hidden />Add record</button>}
          </div>
        </div>
        {rest ? <p className="text-sm text-slate-600 rounded-2xl bg-slate-50 px-4 py-3">{rest === 'Weekend' ? 'Weekend' : 'Public holiday'}: branch staff are not counted. Booth, market and leave are still shown.</p> : (
          <div className="flex flex-col gap-4">
            <p className="flex items-baseline gap-2.5"><span className="font-figure text-5xl sm:text-6xl font-semibold tracking-tight leading-none">{count('branch')}</span><span className="text-base text-slate-500">of {people.length} staff are planned at their branch</span></p>
            <div className="flex h-3.5 gap-[3px]" role="img" aria-label={PLACES.map((x) => `${x.label} ${count(x.id)}`).join(', ')}>
              {PLACES.map((x) => (count(x.id) ? <i key={x.id} className="h-full rounded-full transition-[width] duration-300" style={{ width: `${(count(x.id) / total) * 100}%`, minWidth: 14, background: TONE[x.id] }} /> : null))}
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-4">
          {[...PLACES.filter((x) => !rest || x.id !== 'branch').map((x) => ({ t: x.label, n: count(x.id), c: TONE[x.id] as string })),
            { t: 'Late', n: late.filter((p) => p.other.some((l) => l.kind === 'LATE')).length, c: TONE.late }, { t: 'Leave early', n: late.filter((p) => p.other.some((l) => l.kind === 'EARLY')).length, c: TONE.late }].map((x) => (
            <div key={x.t} className="flex flex-col gap-1"><span className="flex items-center gap-2 text-xs text-slate-500"><i className="w-2 h-2 rounded-full" style={{ background: x.c }} aria-hidden />{x.t}</span><span className="font-figure text-2xl font-semibold">{x.n}</span></div>
          ))}
        </div>
      </section>

      <div className="grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-4 lg:items-stretch">
        <section className={`${card} !rounded-2xl p-5`} aria-label="Branches">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h3 className="text-base font-semibold">Branches</h3>
            <p className={`text-sm ${short.length ? 'text-[#8a5c0c]' : muted}`}>{rest ? 'Not checked on this day' : short.length ? `${short.length} with fewer than ${page.limits.min_staff} staff` : `Every branch has enough staff`}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {[...boards, ...(office ? [office] : [])].map((b) => {
              const team = byBranch.get(b.id) || [], c = roster.cover(b.id, day), low = c.short && b.id !== HEAD_OFFICE;
              return (
                <button key={b.id} type="button" onClick={() => setOpen(b.id)} className={`text-left rounded-2xl border p-3 flex flex-col gap-2 cursor-pointer active:scale-[0.98] transition hover:shadow-sm ${low ? 'bg-[#fdf8ed] border-[#ecd6a6]' : 'bg-white border-slate-200 hover:border-slate-300'}`}>
                  <span className="text-[13px] font-medium leading-snug line-clamp-1" title={branchLabel(b.name, b.id)}>
                    {branchShort(b.name)}{branchCode(b.id) ? <span className="font-normal text-slate-500"> ({branchCode(b.id)})</span> : null}
                  </span>
                  <span className="flex flex-wrap gap-1 min-h-3" aria-hidden>{team.slice(0, 14).map((p) => <i key={p.s.id} title={`${p.s.name}: ${why(p)}`} className="w-3 h-3 rounded-full" style={{ background: rest && p.place === 'branch' ? '#e2e8f0' : TONE[p.place] }} />)}{team.length > 14 && <span className="text-[11px] leading-3 text-slate-500">+{team.length - 14}</span>}</span>
                  <span className={`text-xs ${low ? 'text-[#8a5c0c]' : 'text-slate-500'}`}>{rest ? `${c.total} staff` : `${c.here} of ${c.total} ${b.id === HEAD_OFFICE ? 'in office' : 'at branch'}`}</span>
                </button>
              );
            })}
          </div>
        </section>
        <div className="max-lg:order-first lg:relative">
          <section className={`${card} !rounded-2xl p-5 flex flex-col lg:absolute lg:inset-0`} aria-label="Away, late or leaving early">
            <div className="flex items-baseline justify-between gap-2 mb-3 shrink-0">
              <h3 className="text-base font-semibold">Away, late or leaving early</h3>
              {away.length > 0 && <span className={`text-sm font-figure ${muted}`}>{away.length} staff</span>}
            </div>
            {!away.length ? <div className="flex-1 grid place-items-center"><Empty title="No one" text="Everyone is planned at their branch." /></div> : (
              <ul className="divide-y divide-slate-100 -my-2 flex-1 min-h-0 max-lg:max-h-[560px] overflow-y-auto custom-scrollbar">
                {away.map((p, i) => (
                  <li key={p.s.id} className="py-2.5 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-right font-figure text-xs text-slate-400 shrink-0">{i + 1}</span>
                      <span className="min-w-0"><span className="block text-sm truncate">{p.s.name}</span><span className="block text-xs text-slate-500 truncate">{branchShort(roster.branchById.get(p.s.branch_id || '')?.name || 'No branch')}</span></span>
                    </span>
                    <span className="flex flex-col items-end gap-1 min-w-0 shrink-0">{p.place !== 'branch' && <Tag tone={p.place as Tone}><span className="max-w-40 truncate">{why(p)}</span></Tag>}{p.other.map((l) => <Tag key={l.id} tone="late">{timed(l)}</Tag>)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <MaterialDialog open={!!open} title={open ? branchLabel(roster.branchById.get(open)?.name || '', open) : ''} sub={dayLong(day)} onClose={() => setOpen(null)}>
        <ul className="divide-y divide-slate-100 rounded-2xl bg-white border border-slate-200 px-4">
          {opened.map((p) => (
            <li key={p.s.id} className="py-3 flex items-center justify-between gap-3">
              <span className="min-w-0"><span className="block text-sm text-slate-800 truncate">{p.s.name}</span><span className="block text-xs text-slate-500">{p.s.id}{p.s.no_user ? ', no user' : ''}</span></span>
              <span className="flex items-center gap-2 flex-wrap justify-end"><Tag tone={p.place}>{rest && p.place === 'branch' ? 'No plan' : why(p)}</Tag>{p.other.map((l) => <Tag key={l.id} tone="late">{timed(l)}</Tag>)}
                {page.can_edit && <button type="button" className="text-xs font-semibold text-[#23618b] hover:underline cursor-pointer py-1" onClick={() => { const row = p.leave || p.other[0]; setOpen(null); onRecord(row ? { row } : { staff_ids: [p.s.id], day }); }}>{p.leave || p.other[0] ? 'Edit' : 'Add record'}</button>}</span>
            </li>
          ))}
        </ul>
      </MaterialDialog>
    </div>
  );
};
