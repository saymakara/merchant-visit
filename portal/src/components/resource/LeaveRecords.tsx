/** (27 Dec 2026) Leave records: the list, the period's figures, Excel in and out. */
import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Upload } from 'lucide-react';
import { importLeave, type LeaveKind, type LeaveRow } from '../../services/resourceService';
import { LEAVE_COLUMNS, LEAVE_KINDS, branchShort, isFullLeave, leaveLabel, readLeaveRows, totalLeaveDays, type LeaveFileRow, type Roster } from '../../utils/resourcePlan';
import { parseCsv } from '../../utils/csv';
import { dayLong, rangeLong } from '../../utils/reportPeriods';
import { SortTh, useSort } from '../../utils/sort';
import { stampPP, todayPP } from '../../utils/time';
import { usePager } from '../../utils/usePager';
import { downloadXlsx, type XRow } from '../../utils/xlsx';
import { readXlsxRows } from '../../utils/xlsxRead';
import { BusyLabel, MaterialDialog, btnLight, btnPrimary, btnRow } from '../MaterialsUi';
import { Pager } from '../Pager';
import type { LeaveDraft } from './LeaveForm';
import { Empty, Figure, SearchBox, Seg, TONE, Tag, card, field, kindTone, td, th } from './rmUi';

export type RecPeriod = 'month' | 'lastmonth' | 'next' | 'custom';
const PERIODS: Array<{ id: RecPeriod; label: string }> = [{ id: 'month', label: 'This month' }, { id: 'lastmonth', label: 'Last month' }, { id: 'next', label: 'Next 30 days' }, { id: 'custom', label: 'Custom' }];
const amount = (l: LeaveRow): string => {
  if (!isFullLeave(l)) return l.time || '—';
  if (l.part !== 'FULL') return l.part === 'AM' ? 'Morning' : 'Afternoon';
  const n = totalLeaveDays(l, l.start, l.end);
  return n === 1 ? '1 day' : `${n} days`;
};

export const LeaveRecords: React.FC<{
  roster: Roster; period: RecPeriod; setPeriod: (p: RecPeriod) => void; from: string; to: string; setRange: (from: string, to: string) => void; stale: boolean;
  onRecord: (d: LeaveDraft) => void; onSaved: (text: string) => void; triggerToast?: (m: string) => void;
}> = ({ roster, period, setPeriod, from, to, setRange, stale, onRecord, onSaved, triggerToast }) => {
  const { page } = roster, edit = page.can_edit;
  const [q, setQ] = useState(''), [kind, setKind] = useState<LeaveKind | ''>(''), [branch, setBranch] = useState(''), [upload, setUpload] = useState(false);
  const branchOf = (l: LeaveRow) => roster.allStaffById.get(l.staff_id)?.branch_id || '';
  const place = (l: LeaveRow) => {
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
  const days = (k: LeaveKind) => inPeriod.filter((l) => l.kind === k).reduce((a, l) => a + totalLeaveDays(l, from, to), 0);
  const times = (k: LeaveKind) => inPeriod.filter((l) => l.kind === k).length;
  const awayNow = roster.allStaff.filter((s) => (!branch || s.branch_id === branch) && roster.awayOf(s.id, page.today)).length;

  const excel = () => {
    const out: XRow[] = [{ s: 1, c: ['Leave Records'] }, { s: 8, c: [rangeLong(from, to)] }, { c: [''] },
      { s: 2, c: ['No.', 'Staff ID', 'Name', 'Branch', 'Type', 'Start Date', 'End Date', 'Day', 'Time', 'Leave Days', 'Reason', ...(edit ? ['Remark'] : []), 'Recorded By', 'Recorded At'] },
      ...sorted.map((l, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, l.staff_id, l.staff_name, place(l), leaveLabel(l.kind), l.start, l.end, !isFullLeave(l) ? '' : l.part === 'FULL' ? 'Full day' : l.part === 'AM' ? 'Morning' : 'Afternoon', l.time || '',
        { n: totalLeaveDays(l, l.start, l.end), s: 20 }, l.approved_by, ...(edit ? [l.note] : []), l.by || '', stampPP(new Date(l.at))] }))];
    downloadXlsx(`Leave_Records_${from}_${to}.xlsx`, [{ name: 'Leave Records', rows: out, widths: [6, 11, 26, 24, 14, 12, 12, 11, 8, 11, 24, ...(edit ? [28] : []), 26, 17], freeze: 4, filter: true, filterRow: 4 }]);
    triggerToast?.('Excel downloaded');
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={`grid grid-cols-2 lg:grid-cols-5 gap-3 transition-opacity ${stale ? 'opacity-60' : ''}`}>
        {LEAVE_KINDS.map((k) => { const lv = isFullLeave({ kind: k.k }), v = lv ? days(k.k) : times(k.k); return <Figure key={k.k} text={k.label} tone={TONE[kindTone(k.k)]} value={<>{v} <span className="text-sm font-medium text-slate-500">{lv ? (v === 1 ? 'day' : 'days') : v === 1 ? 'time' : 'times'}</span></>} on={kind === k.k} onClick={() => setKind(kind === k.k ? '' : k.k)} />; })}
        <Figure text="On leave today" value={awayNow} />
      </div>
      <section className={`${card} !rounded-2xl overflow-hidden`} aria-label="Leave records">
        <div className="p-4 flex flex-wrap items-center gap-3">
          <Seg id="recperiod" name="Period" items={PERIODS} value={period} onChange={setPeriod} />
          {period === 'custom' && <span className="flex items-center gap-2"><input type="date" aria-label="From" className={`${field} !w-auto`} value={from} max={to} onChange={(e) => e.target.value && setRange(e.target.value, to < e.target.value ? e.target.value : to)} /><input type="date" aria-label="To" className={`${field} !w-auto`} value={to} min={from} onChange={(e) => e.target.value && setRange(from, e.target.value)} /></span>}
          <span className="flex flex-wrap gap-2 lg:ml-auto">
            <button type="button" className={btnLight} disabled={!sorted.length} onClick={excel}><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden />Export Excel</button>
            {edit && <button type="button" className={btnLight} onClick={() => setUpload(true)}><Upload className="w-3.5 h-3.5" aria-hidden />Upload Excel</button>}
            {edit && <button type="button" className={btnPrimary} onClick={() => onRecord({})}><Plus className="w-4 h-4" aria-hidden />Add record</button>}
          </span>
          <span className="basis-full h-0 max-lg:hidden" />
          <SearchBox value={q} set={setQ} hint="Search name or ID" className="w-full sm:w-60" />
          <select className={`${field} !w-auto`} value={kind} onChange={(e) => setKind(e.target.value as LeaveKind | '')} aria-label="Type"><option value="">All types</option>{LEAVE_KINDS.map((k) => <option key={k.k} value={k.k}>{k.label}</option>)}</select>
          <select className={`${field} !w-auto max-w-full`} value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch"><option value="">All branches</option>{page.branches.filter((b) => roster.team.has(b.id)).map((b) => <option key={b.id} value={b.id}>{branchShort(b.name)}</option>)}</select>
          <span className="text-xs text-slate-500">{rangeLong(from, to)}</span>
        </div>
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
        </div>
        <Pager pg={pg} label="records" />
      </section>
      {upload && <UploadDialog roster={roster} onClose={() => setUpload(false)} onSaved={onSaved} />}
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
