/** (30 Dec 2026, SQL 89) Zone-Lead: who submitted in the Merchant Visit app on a day, what they submitted, and this month so far. */
import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react';
import type { RmZoneLog } from '../../services/resourceService';
import { DUTIES, branchCode, daysBetween, restDay, type Roster } from '../../utils/resourcePlan';
import { dayLong, rangeLong } from '../../utils/reportPeriods';
import { SortTh, useSort } from '../../utils/sort';
import { addDaysYmd, stampPP } from '../../utils/time';
import { downloadXlsx, type XRow } from '../../utils/xlsx';
import { btnLight } from '../MaterialsUi';
import { Empty, Tag, card, field, muted, td, th } from './rmUi';

interface Lead { id: string; name: string; codes: string }
const TASKS = 8;
const hm = (at: string) => stampPP(new Date(at)).slice(-5);

export const ZoneLeadView: React.FC<{ roster: Roster; day: string; setDay: (d: string) => void; triggerToast?: (m: string) => void }> = ({ roster, day: asked, setDay, triggerToast }) => {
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
  const duties = (name: string) => (page.duty || []).filter((d) => d.start === day && d.by && d.by === name).map((d) => {
    const s = d.staff_ids[0], label = DUTIES.find((x) => x.k === d.kind)!.label;
    return `${roster.allStaffById.get(s)?.name || s}: ${label}${d.name && d.name !== label ? `, ${d.name}` : ''}`;
  });
  const rows = leads.map((z) => { const l = byKey.get(`${z.id}|${day}`); return { ...z, log: l, list: l ? duties(l.name) : [], done: workDays.filter((d) => byKey.has(`${z.id}|${d}`)).length }; });
  const { sorted, sort, toggle } = useSort(rows, { name: (r) => r.name, status: (r) => (r.log ? 1 : 0), at: (r) => r.log?.at || '', branches: (r) => r.log?.branches ?? -1, tasks: (r) => r.log?.tasks ?? -1, duty: (r) => r.log?.duty ?? -1, month: (r) => r.done });
  const inCount = rows.filter((r) => r.log).length, rest = restDay(day);
  const step = 'w-9 h-9 grid place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const dutyText = (l?: RmZoneLog, list: string[] = []) => (!l ? '' : l.duty == null ? 'Not asked' : l.duty === 0 ? 'None' : list.join('; ') || `${l.duty} staff`);

  const excel = () => {
    const head = { s: 2, c: ['No.', 'Staff ID', 'Zone-Lead', 'Branch Codes', 'Status', 'Submitted At', 'Branches Controlled', 'Daily Tasks', 'Staff Duty', 'Remark'] } as XRow;
    downloadXlsx(`Zone_Lead_Submissions_${day}.xlsx`, [
      { name: 'Day', rows: [{ s: 1, c: ['Zone-Lead Submissions'] }, { s: 8, c: [dayLong(day)] }, { c: [''] }, head,
        ...sorted.map((r, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, r.id, r.name, r.codes, r.log ? 'Submitted' : 'Not submitted', r.log ? stampPP(new Date(r.log.at)) : '', r.log?.branches == null ? '' : { n: r.log.branches, s: 20 }, r.log?.tasks == null ? '' : { n: r.log.tasks, s: 20 }, dutyText(r.log, r.list), r.log?.note || ''] }))],
        widths: [6, 11, 26, 22, 15, 18, 19, 13, 46, 34], freeze: 4, filter: true, filterRow: 4 },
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
            <SortTh k="duty" sort={sort} onSort={toggle} className={th}>Staff duty</SortTh><SortTh k="month" sort={sort} onSort={toggle} className={th} align="center">This month</SortTh>
          </tr></thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className={td}><span className="block">{r.name}</span><span className="block text-xs text-slate-500">ID {r.id}{r.codes && `, branches ${r.codes}`}</span></td>
                <td className={`${td} text-center`}><Tag tone={r.log ? 'market' : rest ? 'late' : 'booth'}>{r.log ? 'Submitted' : rest ? 'Not needed' : day === page.today ? 'Not yet' : 'Not submitted'}</Tag></td>
                <td className={`${td} text-center font-figure`}>{r.log ? hm(r.log.at) : '—'}</td>
                <td className={`${td} text-center font-figure`}>{r.log?.branches ?? '—'}</td>
                <td className={`${td} text-center font-figure`}>{r.log?.tasks == null ? '—' : `${r.log.tasks} of ${TASKS}`}</td>
                <td className={`${td} !whitespace-normal min-w-56`}>{!r.log ? '—' : r.list.length ? r.list.map((x) => <span key={x} className="block">{x}</span>) : <span className="text-slate-500">{dutyText(r.log)}</span>}{r.log?.note && <span className="block text-xs text-slate-500">Remark: {r.log.note}</span>}</td>
                <td className={`${td} text-center font-figure`} title={missed(r.id).length ? `Not submitted: ${missed(r.id).map(dayLong).join(', ')}` : undefined}>{r.done} of {workDays.length} {workDays.length === 1 ? 'day' : 'days'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty title="No Zone-Leads" text="Set them in KPI, Team leads." />}
      </div>
    </section>
  );
};
