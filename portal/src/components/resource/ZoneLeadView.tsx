/** (30 Dec 2026, SQL 89) Zone-Lead: who submitted in the Merchant Visit app on a day, what each of their staff works on, and this month so far. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react';
import { fetchRmWork } from '../../services/resourceService';
import { HEAD_OFFICE, TOLD, branchCode, branchLabel, daysBetween, readTold, restDay, type Roster, type ToldStaff } from '../../utils/resourcePlan';
import { dayLong, rangeLong } from '../../utils/reportPeriods';
import { SortTh, useSort } from '../../utils/sort';
import { addDaysYmd, stampPP } from '../../utils/time';
import { downloadXlsx, type XRow } from '../../utils/xlsx';
import { MaterialDialog, btnLight } from '../MaterialsUi';
import { Empty, Tag, card, field, muted, td, th, type Tone } from './rmUi';

interface Lead { id: string; name: string; codes: string }
const TASKS = 8;
const hm = (at: string) => stampPP(new Date(at)).slice(-5);

export const ZoneLeadView: React.FC<{ /** changes when Refresh is pressed: the points are counted again */ again: number; roster: Roster; day: string; setDay: (d: string) => void; triggerToast?: (m: string) => void }> = ({ again, roster, day: asked, setDay, triggerToast }) => {
  const { page } = roster, day = asked > page.today ? page.today : asked, log = page.zone_log;
  const byKey = useMemo(() => new Map((log || []).map((l) => [`${l.staff_id}|${l.day}`, l])), [log]);
  // the active Zone-Leads, and anyone else who submitted on this day
  const leads = useMemo((): Lead[] => {
    const now = (page.zone_leads || []).map((z) => ({ id: z.id, name: z.name, codes: z.branch_ids.map((b) => branchCode(b)).join(', ') })), had = new Set(now.map((z) => z.id));
    return [...now, ...(log || []).filter((l) => l.day === day && !had.has(l.staff_id)).map((l) => ({ id: l.staff_id, name: l.name, codes: '' }))];
  }, [page.zone_leads, log, day]);
  const first = `${day.slice(0, 7)}-01`, start = (log || []).reduce((a, l) => (l.day < a ? l.day : a), page.today), since = start > first ? start : first;
  // working days of the month up to the chosen day, counted from the first submission ever read
  const workDays = useMemo(() => daysBetween(since, day).filter((d) => !restDay(d)), [since, day]);
  const missed = (id: string) => workDays.filter((d) => d < page.today && !byKey.has(`${id}|${d}`));
  const [open, setOpen] = useState<string | null>(null);
  // the real KPI points of the day, beside what the Zone-Lead expects
  const [points, setPoints] = useState<{ day: string; by: Map<string, number> } | null>(null), seen = useRef(again), asks = (log || []).some((l) => l.day === day && l.duty);
  useEffect(() => {
    if (!asks) return;
    let live = true;
    const fresh = seen.current !== again; seen.current = again;
    fetchRmWork(day, day, fresh).then((w) => { if (live) setPoints({ day, by: new Map(w.days.map(([s, , n]) => [s, Number(n)])) }); }).catch(() => { /* shown as — */ });
    return () => { live = false; };
  }, [day, again, asks]);
  const real = (sid: string): number | null => (points?.day === day && roster.staffById.has(sid) ? points.by.get(sid) || 0 : null);
  const total = (xs: number[]) => Math.round(xs.reduce((a, n) => a + n, 0) * 10) / 10;
  const who = (t: ToldStaff) => { const st = roster.allStaffById.get(t.sid), b = roster.branchById.get(st?.branch_id || ''); return { name: st?.name || t.sid, branch: b ? branchLabel(b.name, b.id === HEAD_OFFICE ? '' : b.id) : '', label: `${TOLD[t.type].label}${t.text ? `, ${t.text}` : ''}`, check: roster.toldCheck(t, day) }; };
  const rows = leads.map((z) => { const l = byKey.get(`${z.id}|${day}`), list = readTold(l?.duty).map((t) => ({ ...t, ...who(t), real: real(t.sid) })), known = list.filter((t) => t.real != null); return { ...z, exp: list.length ? total(list.map((t) => t.exp)) : null, got: known.length ? total(known.map((t) => t.real!)) : null, log: l, list, checks: list.filter((t) => t.check).length, done: workDays.filter((d) => byKey.has(`${z.id}|${d}`)).length }; });
  /** "9 Daily Operation, 1 POS Mobile": in the order of the app */
  const summary = (list: ToldStaff[]) => Object.entries(TOLD).map(([k, x]) => [list.filter((t) => t.type === k).length, x.label] as const).filter(([n]) => n).map(([n, label]) => `${n} ${label}`).join(', ');
  const { sorted, sort, toggle } = useSort(rows, { name: (r) => r.name, status: (r) => (r.log ? 1 : 0), at: (r) => r.log?.at || '', branches: (r) => r.log?.branches ?? -1, tasks: (r) => r.log?.tasks ?? -1, duty: (r) => r.list.length, kpi: (r) => r.exp ?? -1, month: (r) => r.done });
  const inCount = rows.filter((r) => r.log).length, rest = restDay(day);
  const step = 'w-9 h-9 grid place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const opened = rows.find((r) => r.id === open);

  const excel = () => {
    const head = { s: 2, c: ['No.', 'Staff ID', 'Zone-Lead', 'Branch Codes', 'Status', 'Submitted At', 'Branches Controlled', 'Daily Tasks', 'Staff Today', 'Expected KPI', 'Actual KPI', 'Remark'] } as XRow;
    downloadXlsx(`Zone_Lead_Submissions_${day}.xlsx`, [
      { name: 'Day', rows: [{ s: 1, c: ['Zone-Lead Submissions'] }, { s: 8, c: [dayLong(day)] }, { c: [''] }, head,
        ...sorted.map((r, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, r.id, r.name, r.codes, r.log ? 'Submitted' : 'Not submitted', r.log ? stampPP(new Date(r.log.at)) : '', r.log?.branches == null ? '' : { n: r.log.branches, s: 20 }, r.log?.tasks == null ? '' : { n: r.log.tasks, s: 20 }, !r.log ? '' : r.list.length ? summary(r.list) : 'Not asked', r.exp == null ? '' : { n: r.exp, s: 20 }, r.got == null ? '' : { n: r.got, s: 20 }, r.log?.note || ''] }))],
        widths: [6, 11, 26, 22, 15, 18, 19, 13, 46, 14, 13, 34], freeze: 4, filter: true, filterRow: 4 },
      { name: 'Staff', rows: [{ s: 1, c: ['What Each Staff Member Works On'] }, { s: 8, c: [dayLong(day)] }, { c: [''] },
        { s: 2, c: ['No.', 'Staff ID', 'Name', 'Branch', 'Work', 'Place or Duty', 'Expected KPI', 'Actual KPI', 'Zone-Lead', 'To Check'] } as XRow,
        ...sorted.flatMap((r) => r.list.map((t) => [r.name, t] as const)).map(([lead, t], i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, t.sid, t.name, t.branch, TOLD[t.type].label, t.text, { n: t.exp, s: 20 }, t.real == null ? '' : { n: t.real, s: 20 }, lead, t.check] }))],
        widths: [6, 11, 26, 26, 18, 30, 14, 13, 26, 34], freeze: 4, filter: true, filterRow: 4 },
      { name: 'Month', rows: [{ s: 1, c: ['Zone-Lead Submissions, Month'] }, { s: 8, c: [`${rangeLong(since, day)}, ${workDays.length} working days`] }, { c: [''] },
        { s: 2, c: ['No.', 'Staff ID', 'Zone-Lead', 'Branch Codes', 'Days Submitted', 'Working Days', 'Days Not Submitted'] } as XRow,
        ...sorted.map((r, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, r.id, r.name, r.codes, { n: r.done, s: 20 }, { n: workDays.length, s: 20 }, missed(r.id).map(dayLong).join(', ')] }))],
        widths: [6, 11, 26, 22, 16, 14, 60], freeze: 4, filter: true, filterRow: 4 }]);
    triggerToast?.('Excel downloaded');
  };

  if (!log) return <section className={`${card} !rounded-2xl`}><Empty title="Zone-Lead" text="This part is ready after the database update." /></section>;
  return (
    <section className={`${card} !rounded-2xl overflow-hidden`} aria-label="Zone-Lead submissions">
      <div className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Zone-Lead submissions</h2>
          <p className={`text-sm ${muted}`}>{dayLong(day)}{rest ? `, ${rest}` : ''}</p>
          <p className="mt-2 flex items-baseline gap-2"><span className="font-figure text-4xl font-semibold tracking-tight leading-none">{inCount}</span><span className="text-sm text-slate-500">of {rows.length} Zone-Leads submitted</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {day !== page.today && <button type="button" className={btnLight} onClick={() => setDay(page.today)}>Today</button>}
          <button type="button" className={step} aria-label="Day before" disabled={day <= page.from} onClick={() => setDay(addDaysYmd(day, -1))}><ChevronLeft className="w-4 h-4" /></button>
          <input type="date" aria-label="Date" className={`${field} !w-auto`} value={day} min={page.from} max={page.today} onChange={(e) => e.target.value >= page.from && e.target.value <= page.today && setDay(e.target.value)} />
          <button type="button" className={step} aria-label="Next day" disabled={day >= page.today} onClick={() => setDay(addDaysYmd(day, 1))}><ChevronRight className="w-4 h-4" /></button>
          <button type="button" className={btnLight} disabled={!rows.length} onClick={excel}><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden />Export Excel</button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead><tr>
            <SortTh k="name" sort={sort} onSort={toggle} className={th}>Zone-Lead</SortTh>
            <SortTh k="status" sort={sort} onSort={toggle} className={th} align="center">Status</SortTh><SortTh k="at" sort={sort} onSort={toggle} className={th} align="center">Time</SortTh>
            <SortTh k="branches" sort={sort} onSort={toggle} className={th} align="center">Branches</SortTh><SortTh k="tasks" sort={sort} onSort={toggle} className={th} align="center">Daily tasks</SortTh>
            <SortTh k="duty" sort={sort} onSort={toggle} className={th}>Staff today</SortTh><SortTh k="kpi" sort={sort} onSort={toggle} className={th} align="center">Expected KPI</SortTh><SortTh k="month" sort={sort} onSort={toggle} className={th} align="center">This month</SortTh>
          </tr></thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className={td}><span className="block">{r.name}</span><span className="block text-xs text-slate-500">ID {r.id}{r.codes && `, branches ${r.codes}`}</span></td>
                <td className={`${td} text-center`}><Tag tone={r.log ? 'market' : rest ? 'late' : 'booth'}>{r.log ? 'Submitted' : rest ? 'Not needed' : day === page.today ? 'Not yet' : 'Not submitted'}</Tag></td>
                <td className={`${td} text-center font-figure`}>{r.log ? hm(r.log.at) : '—'}</td>
                <td className={`${td} text-center font-figure`}>{r.log?.branches ?? '—'}</td>
                <td className={`${td} text-center font-figure`}>{r.log?.tasks == null ? '—' : `${r.log.tasks} of ${TASKS}`}</td>
                <td className={`${td} !whitespace-normal min-w-56`}>{!r.log ? '—' : !r.list.length ? <span className="text-slate-500">Not asked</span> : (
                  <button type="button" className="text-left cursor-pointer group" onClick={() => setOpen(r.id)}>
                    <span className="block group-hover:underline">{summary(r.list)}</span>
                    <span className="block text-xs text-[#23618b]">See all {r.list.length} staff{r.checks > 0 && <span className="text-[#8a5c0c]">, {r.checks} to check</span>}</span>
                  </button>)}{r.log?.note && <span className="block text-xs text-slate-500">Remark: {r.log.note}</span>}</td>
                <td className={`${td} text-center font-figure`}>{r.exp == null ? '—' : <><span className="block">{r.exp}</span>{r.got != null && <span className="block text-xs text-slate-500">Actual {r.got}</span>}</>}</td>
                <td className={`${td} text-center font-figure`} title={missed(r.id).length ? `Not submitted: ${missed(r.id).map(dayLong).join(', ')}` : undefined}>{r.done} of {workDays.length} {workDays.length === 1 ? 'day' : 'days'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty title="No Zone-Leads" text="Set them in KPI, Team leads." />}
      </div>
      <MaterialDialog open={!!opened} title={opened?.name || ''} sub={`${dayLong(day)}, ${opened?.list.length || 0} staff, expected KPI ${opened?.exp ?? 0}${opened?.got != null ? `, actual ${opened.got}` : ''}`} onClose={() => setOpen(null)}>
        <ul className="divide-y divide-slate-100 rounded-2xl bg-white border border-slate-200 px-4">
          {(opened?.list || []).map((t) => (
            <li key={t.sid} className="py-2.5 flex items-center justify-between gap-3">
              <span className="min-w-0"><span className="block text-sm text-slate-800 truncate">{t.name}</span><span className="block text-xs text-slate-500">{t.branch}</span></span>
              <span className="flex flex-col items-end gap-1 text-right"><Tag tone={(TOLD[t.type].kind || 'branch') as Tone}>{TOLD[t.type].label}</Tag>{t.text && <span className="text-xs text-slate-600">{t.text}</span>}{t.type !== 'LEAVE' && <span className="text-xs text-slate-600 font-figure">Expected {t.exp}{t.real != null ? `, actual ${t.real}` : ''}</span>}{t.check && <span className="text-xs text-[#8a5c0c]">{t.check}</span>}</span>
            </li>
          ))}
        </ul>
      </MaterialDialog>
    </section>
  );
};
