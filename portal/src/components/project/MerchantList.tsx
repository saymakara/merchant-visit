/** (31 Dec 2026) The merchants of a project, read page by page. */
import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, FileSpreadsheet, Pencil } from 'lucide-react';
import { fetchAllTasks, fetchTasks, type ProjectPage, type ProjectTask, type TaskFilter, type TaskStatus } from '../../services/projectService';
import { projectKind } from '../../utils/projectForm';
import { REASONS, StatusTag, WORK, WORKS } from '../../utils/projectStatus';
import { branchLabel } from '../../utils/resourcePlan';
import { stampPP } from '../../utils/time';
import { usePager } from '../../utils/usePager';
import { downloadXlsx, type XRow } from '../../utils/xlsx';
import { BusyLabel, btnLight, btnPrimary, btnRow } from '../MaterialsUi';
import { useKept } from '../../utils/keptView';
import { Pager } from '../Pager';
import { Empty, SearchBox, field, td, th } from '../resource/rmUi';
import { GiveDialog, merchants } from './ProjectDialogs';

const STATUS: Array<{ id: TaskStatus; label: string }> = [{ id: '', label: 'All statuses' }, ...WORKS.map((id) => ({ id, label: WORK[id].label })), { id: 'OPEN', label: 'Not completed' }, { id: 'NOBRANCH', label: 'Needs a branch' }, { id: 'NOSTAFF', label: 'No staff member' }];
const stOf = (t: ProjectTask) => t.st || (t.done_at ? 'DONE' : 'NEW');
/** Only a web address or a plain position opens; anything else in the file is shown as nothing. */
const mapUrl = (s: string) => { const l = /https:\/\/(?:maps\.app\.goo\.gl|goo\.gl|(?:www\.|maps\.)?google\.com)\/\S+/.exec(s), p = /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/.exec(s); return l ? l[0] : p ? `https://www.google.com/maps?q=${p[1]},${p[2]}` : ''; };

export const MerchantList: React.FC<{ page: ProjectPage; filter: TaskFilter; setFilter: (f: TaskFilter) => void; again: number; onSaved: (text: string) => void; triggerToast?: (m: string) => void }> = ({ page, filter, setFilter, again, onSaved, triggerToast }) => {
  const id = page.project.id, [q, setQ] = useState(filter.q), [data, setData] = useKept<{ total: number; rows: ProjectTask[] } | null>(`pj.${id}.tasks`, null, JSON.stringify(filter)), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [picked, setPicked] = useState<Set<number>>(new Set()), [give, setGive] = useState<{ ids: number[]; start: 'staff' | 'branch'; from?: string; near?: string } | null>(null), [exporting, setExporting] = useState(false), [open, setOpen] = useState(0), seq = useRef(0);
  const edit = page.can_edit && page.project.state !== 'CLOSED';
  useEffect(() => { if (q === filter.q) return; const t = setTimeout(() => setFilter({ ...filter, q }), 350); return () => clearTimeout(t); }, [q, filter, setFilter]);
  const pg = usePager(data?.total || 0, [filter.q, filter.branch, filter.staff, filter.status, filter.reason], '', `pj.${id}.tasks`), { start, pageSize } = pg;
  useEffect(() => {
    const my = ++seq.current; setBusy(true);
    fetchTasks(id, filter, start, pageSize).then((r) => { if (my === seq.current) { setData(r); setError(''); } }).catch((e) => { if (my === seq.current) setError(String(e?.message || e)); }).finally(() => { if (my === seq.current) setBusy(false); });
  }, [id, filter, start, pageSize, again]);
  useEffect(() => { setPicked(new Set()); setOpen(0); }, [id, filter, start, pageSize, again]);
  const rows = data?.rows || [], can = rows.filter((r) => !r.done_at), all = can.length > 0 && can.every((r) => picked.has(r.id));
  const excel = async () => {
    setExporting(true);
    try {
      const list = await fetchAllTasks(id, filter), extras = [...new Set(list.flatMap((t) => Object.keys(t.extra)))];
      downloadXlsx(`${page.project.name.replace(/[^\w\u1780-\u17ff]+/g, '_')}_${page.today}.xlsx`, [{ name: 'Merchants', rows: [{ s: 1, c: [page.project.name] }, { s: 8, c: [`${projectKind(page.project)}, ${merchants(list.length)}`] }, { c: [''] },
        { s: 2, c: ['No.', 'Merchant Name', 'MID', ...(page.can_edit ? ['Contact Number'] : []), 'Location', 'Address', 'Google Map', 'Remark', ...extras, 'Branch', 'Staff ID', 'Staff', 'Status', 'Hold Reason', 'Hold Remark', 'Completed At', 'Completed By'] },
        ...list.map((t, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, t.name, t.mid, ...(page.can_edit ? [t.phone] : []), t.place, t.address, t.map, t.remark, ...extras.map((k) => t.extra[k] || ''), t.branch_id ? branchLabel(t.branch, t.branch_id) : '', t.staff_id || '', t.staff, WORK[stOf(t)].label, t.hold?.reason || '', t.hold?.note || '', t.done_at ? stampPP(new Date(t.done_at)) : '', t.done_by] }))],
        widths: [7, 30, 19, ...(page.can_edit ? [16] : []), 20, 32, 26, 26, ...extras.map(() => 16), 24, 11, 24, 16, 18, 30, 17, 24], freeze: 4, filter: true, filterRow: 4 }]);
      triggerToast?.('Excel downloaded');
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setExporting(false); }
  };
  return (
    <>
      <div className="p-4 flex flex-wrap items-center gap-3">
        <SearchBox value={q} set={setQ} hint={page.can_edit ? 'Search name, MID or phone' : 'Search name or MID'} className="w-full sm:w-64" />
        <select className={`${field} !w-auto`} aria-label="Status" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as TaskStatus, reason: '' })}>{STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
        {filter.status === 'HOLD' && <select className={`${field} !w-auto`} aria-label="Reason" value={filter.reason || ''} onChange={(e) => setFilter({ ...filter, reason: e.target.value })}><option value="">All reasons</option>{REASONS.map((r) => <option key={r} value={r}>{r}{page.holds?.[r] ? ` (${page.holds[r]})` : ''}</option>)}</select>}
        <select className={`${field} !w-auto max-w-full`} aria-label="Branch" value={filter.branch} onChange={(e) => setFilter({ ...filter, branch: e.target.value, staff: '' })}><option value="">All branches</option>{page.branches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b.name, b.id)}</option>)}</select>
        <select className={`${field} !w-auto max-w-full`} aria-label="Staff" value={filter.staff} onChange={(e) => setFilter({ ...filter, staff: e.target.value })}><option value="">All staff</option>{page.staff.filter((s) => !filter.branch || s.branch_id === filter.branch || s.id === filter.staff).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <button type="button" className={`${btnLight} lg:ml-auto`} disabled={exporting || !data?.total} onClick={() => void excel()}><BusyLabel busy={exporting}>{!exporting && <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden />}Export Excel</BusyLabel></button>
      </div>
      {edit && picked.size > 0 && (
        <div className="mx-4 mb-3 rounded-xl bg-[#e8f2f9] px-3.5 py-2 flex flex-wrap items-center gap-2 text-sm text-[#23618b]" role="status">
          <span className="mr-auto">{merchants(picked.size)} chosen</span>
          <button type="button" className={btnPrimary} onClick={() => setGive({ ids: [...picked], start: filter.status === 'NOBRANCH' ? 'branch' : 'staff', near: filter.branch })}>Reassign</button><button type="button" className={btnLight} onClick={() => setPicked(new Set())}>Clear</button>
        </div>
      )}
      {error && <p role="alert" className="mx-4 mb-3 rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-3 text-sm">{error}</p>}
      <div className={`overflow-x-auto transition-opacity ${busy && data ? 'opacity-60' : ''}`} aria-busy={busy}>
        <table className="w-full text-left" aria-label="Merchants">
          <thead><tr>
            {edit && <th className={`${th} w-10`}><input type="checkbox" aria-label="Choose all on this page" checked={all} disabled={!can.length} onChange={() => setPicked(all ? new Set() : new Set(can.map((r) => r.id)))} className="w-4 h-4 accent-[#2f7fb5] cursor-pointer" /></th>}
            <th className={th}>Merchant Name</th><th className={th}>Address</th><th className={`${th} text-center`}>Branch</th><th className={`${th} text-center`}>Staff</th><th className={`${th} text-center`}>Status</th><th className={`${th} text-center`}>Action</th>
          </tr></thead>
          <tbody>
            {rows.map((t) => {
              const url = mapUrl(t.map), more = [...(t.hold ? [['Hold & Delay', `${t.hold.reason}${t.hold.note ? `: ${t.hold.note}` : ''}`], ['Put on hold', `${stampPP(new Date(t.hold.at))}, ${t.hold.by}`]] : []), ['Contact number', t.phone], ['Location', t.place], ['Remark', t.remark], ...Object.entries(t.extra), ['Row in the file', String(t.row || '')], ['Branch found from', t.from === 'FILE' ? 'The file' : t.from === 'PLACE' ? 'The Location' : t.from === 'MID' ? 'Earlier records of the MID' : t.from === 'MAP' ? 'The map position' : t.from === 'HAND' ? 'Chosen by an Admin' : '']].filter((x) => x[1]);
              return (
                <React.Fragment key={t.id}>
                  <tr className="border-t border-slate-100 hover:bg-slate-50">
                    {edit && <td className={td}>{!t.done_at && <input type="checkbox" aria-label={`Choose ${t.name || t.mid}`} checked={picked.has(t.id)} onChange={() => setPicked((p) => { const x = new Set(p); if (!x.delete(t.id)) x.add(t.id); return x; })} className="w-4 h-4 accent-[#2f7fb5] cursor-pointer" />}</td>}
                    <td className={td}><span className="block max-w-64 truncate" title={t.name}>{t.name || 'No name'}</span><span className="block text-xs text-slate-500 font-figure">{t.mid}</span></td>
                    <td className={td}><span className="block max-w-64 truncate" title={t.address || t.place}>{t.address || t.place}</span>{url && <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-[#23618b] hover:underline">Google Maps<ExternalLink className="w-3 h-3" aria-hidden /></a>}</td>
                    <td className={`${td} text-center`}>{t.branch_id ? branchLabel(t.branch, t.branch_id) : ''}</td>
                    <td className={`${td} text-center`}>{edit && !t.done_at && t.branch_id ? <button type="button" className={`inline-flex items-center gap-1.5 cursor-pointer hover:underline ${t.staff_id ? '' : 'text-[#23618b]'}`} aria-label={`${t.staff_id ? 'Change' : 'Choose'} the staff member of ${t.name || t.mid}`} onClick={() => setGive({ ids: [t.id], start: 'staff', from: t.staff_id || undefined, near: t.branch_id || undefined })}>{t.staff_id ? t.staff : 'Choose staff'}<Pencil className="w-3 h-3 text-slate-400" aria-hidden /></button> : t.staff}</td>
                    <td className={`${td} text-center`}><StatusTag s={stOf(t)} hold={t.hold} />{t.done_at && <span className="block mt-0.5 text-xs text-slate-500">{stampPP(new Date(t.done_at))}{t.done_by && t.done_by !== t.staff ? `, ${t.done_by}` : ''}</span>}</td>
                    <td className={`${td} text-center`}><button type="button" className={btnRow} aria-expanded={open === t.id} aria-label={`Details of ${t.name || t.mid}`} onClick={() => setOpen(open === t.id ? 0 : t.id)}>{open === t.id ? 'Close' : 'Details'}</button></td>
                  </tr>
                  {open === t.id && <tr className="bg-slate-50/70"><td colSpan={edit ? 7 : 6} className="px-4 pb-4 pt-2"><dl className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3">{more.map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-sm text-slate-800 break-words">{v}</dd></div>)}</dl></td></tr>}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {data && !data.total && !busy && <Empty title="No merchants" text="Change the search or the filters." />}
        {!data && !error && <div className="p-5 flex flex-col gap-3" aria-label="Loading"><div className="skeleton h-9 rounded-xl" /><div className="skeleton h-9 rounded-xl" /><div className="skeleton h-9 rounded-xl" /></div>}
      </div>
      <Pager pg={pg} label="merchants" />
      {give && <GiveDialog page={page} {...give} onClose={() => setGive(null)} onSaved={(t) => { setGive(null); onSaved(t); }} />}
    </>
  );
};
