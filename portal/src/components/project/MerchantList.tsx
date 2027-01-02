/** (31 Dec 2026, one table since 2 Jan 2027) The merchants of a project, read page by page. With an own form every field stands in the same line: its answer, or a dash. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, FileSpreadsheet, Pencil } from 'lucide-react';
import { fetchAllAnswers, fetchAllTasks, fetchAnswers, fetchSummary, fetchTasks, photoUrls, takeBack, type AnswerFilter, type ProjectAnswer, type ProjectPage, type ProjectTask, type TaskFilter, type TaskStatus } from '../../services/projectService';
import { answerText, columnsOf, isProblem, mapOf, ownForm, photosOf, projectKind, sentAt, summaryRows, type Col } from '../../utils/projectForm';
import { ACCORDION_EXPAND_VARIANTS } from '../../utils/animationRules';
import { REASONS, StatusTag, WORK, WORKS, notStarted } from '../../utils/projectStatus';
import { branchLabel } from '../../utils/resourcePlan';
import { stampPP } from '../../utils/time';
import { usePager } from '../../utils/usePager';
import { downloadXlsx, type XCell, type XRow } from '../../utils/xlsx';
import { BusyLabel, MaterialDialog, btnLight, btnRow } from '../MaterialsUi';
import { useKept } from '../../utils/keptView';
import { NoCell, SelectBox } from '../DeleteRecordsDialog';
import { Pager } from '../Pager';
import { Empty, SearchBox, field, td, th } from '../resource/rmUi';
import { AnswerEdit, canEdit } from './AnswerEdit';
import { ConfirmDialog, GiveDialog, Note, merchants } from './ProjectDialogs';

const STATUS: Array<{ id: TaskStatus; label: string }> = [{ id: '', label: 'All statuses' }, ...WORKS.map((id) => ({ id, label: WORK[id].label })), { id: 'OPEN', label: 'Not completed' }, { id: 'NOBRANCH', label: 'Needs a branch' }, { id: 'NOSTAFF', label: 'No staff member' }];
/** One line of the table: the merchant, and what was submitted for it when the project has an own form. */
type Line = ProjectAnswer & Partial<ProjectTask>;
interface Lines { total: number; rows: Line[] }
const stOf = (t: Line) => (t.answer ? 'DONE' : t.st || (t.done_at ? 'DONE' : 'NEW'));
const keyOf = (t: Line) => `${t.id}-${t.answer || 0}`;
const asLine = (t: ProjectTask): Line => ({ ...t, answer: null, at: null, problem: null, a: null });
/** These are only known for the list itself, and none of them has a submission. */
const fromList = (f: TaskFilter) => f.status === 'OPEN' || f.status === 'NOBRANCH' || f.status === 'NOSTAFF' || (f.status === 'HOLD' && !!f.reason);
const answerFilter = ({ q, branch, staff, status }: TaskFilter) => ({ q, branch, staff, status }) as AnswerFilter;
const Dash: React.FC<{ title: string }> = ({ title }) => <span className="text-slate-300" title={title}>–</span>;
/** These stand in the opened line only. The contact number in the table is the one of the uploaded list. */
const BELOW = new Set(['merchant', 'phone', 'gps', 'photo', 'sign']);
const FROM: Record<string, string> = { MAP: 'Google Map', FILE: 'Branch Code', KHAN: 'Khan', MID: 'Earlier records of the MID', PLACE: 'Location', HAND: 'Chosen by an Admin' };
const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '').replace(/^(?:855|0)/, '');
const num = (v: number): XCell => ({ n: v });
/** Only a web address or a plain position opens; anything else in the file is shown as nothing. */
const mapUrl = (s: string) => { const l = /https:\/\/(?:maps\.app\.goo\.gl|goo\.gl|(?:www\.|maps\.)?google\.com)\/\S+/.exec(s), p = /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/.exec(s); return l ? l[0] : p ? `https://www.google.com/maps?q=${p[1]},${p[2]}` : ''; };

const Detail: React.FC<{ k: string; wide?: boolean; children: React.ReactNode }> = ({ k, wide, children }) => <div className={`grid gap-4 py-1.5 ${wide ? 'grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)]'}`}><dt className="text-slate-500 break-words">{k}</dt><dd className="break-words text-slate-800">{children}</dd></div>;
const Part: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => <section aria-label={title} className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5"><h4 className="mb-1.5 text-sm font-semibold text-[#155484]">{title}</h4>{children}</section>;
const MapLink: React.FC<{ url: string }> = ({ url }) => <a href={url} target="_blank" rel="noopener noreferrer" className="text-[#23618b] hover:underline">Open map</a>;
/** A click on the line opens it; a button or a link in the line, and marking a text, do their own work. */
const onLine = (e: React.MouseEvent) => !(e.target as HTMLElement).closest('button,a,input') && !window.getSelection()?.toString();

export const MerchantList: React.FC<{ page: ProjectPage; filter: TaskFilter; setFilter: (f: TaskFilter) => void; again: number; onSaved: (text: string) => void; triggerToast?: (m: string) => void }> = ({ page, filter, setFilter, again, onSaved, triggerToast }) => {
  const p = page.project, id = p.id, form = useMemo(() => (ownForm(p) ? p.form || [] : []), [p]), own = form.length > 0, [q, setQ] = useState(filter.q), [data, setData] = useKept<Lines | null>(`pj.${id}.tasks`, null, JSON.stringify(filter)), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [picked, setPicked] = useState<Map<string, number>>(new Map()), [fix, setFix] = useState<Line | null>(null), [wide, setWide] = useState(0), box = useRef<HTMLDivElement | null>(null), [give, setGive] = useState<{ ids: number[]; start: 'staff' | 'branch'; from?: string; near?: string } | null>(null), [exporting, setExporting] = useState(false), [finding, setFinding] = useState(false), [open, setOpen] = useState(''), [more, setMore] = useState<Record<number, ProjectTask>>({}), [photos, setPhotos] = useState<{ name: string; paths: string[] } | null>(null), [back, setBack] = useState<Line | null>(null), seq = useRef(0);
  /** The opened line is as wide as what can be seen of the table, so nothing is cut off on the right. */
  useEffect(() => { const e = box.current; if (!e) return; const o = new ResizeObserver(() => setWide(e.clientWidth)); o.observe(e); return () => o.disconnect(); }, []);
  const edit = page.can_edit && p.state !== 'CLOSED', byAnswer = own && !fromList(filter);
  useEffect(() => { if (q === filter.q) return; const t = setTimeout(() => setFilter({ ...filter, q }), 350); return () => clearTimeout(t); }, [q, filter, setFilter]);
  const pg = usePager(data?.total || 0, [filter.q, filter.branch, filter.staff, filter.status, filter.reason], '', `pj.${id}.tasks`), { start, pageSize } = pg;
  useEffect(() => {
    const my = ++seq.current; setBusy(true);
    (byAnswer ? fetchAnswers(id, answerFilter(filter), start, pageSize) : fetchTasks(id, filter, start, pageSize).then((r): Lines => ({ total: r.total, rows: r.rows.map(asLine) }))).then((r) => { if (my === seq.current) { setData(r); setError(''); } }).catch((e) => { if (my === seq.current) setError(String(e?.message || e)); }).finally(() => { if (my === seq.current) setBusy(false); });
  }, [id, filter, start, pageSize, again, byAnswer]);
  useEffect(() => { setOpen(''); setMore({}); }, [id, filter, start, pageSize, again]);
  useEffect(() => { setPicked(new Map()); }, [id, filter, again]);
  const rows = useMemo(() => data?.rows || [], [data]), shown = useMemo(() => columnsOf(form, rows), [form, rows]), remark = shown.find((c) => c.f.t === 'text' && /^remarks?$/i.test(c.label.trim())), cols = shown.filter((c) => c !== remark && !BELOW.has(c.f.t)), all = rows.length > 0 && rows.every((t) => picked.has(keyOf(t))), moving = [...new Set(picked.values())].filter(Boolean);
  /** Every line can be ticked, on any page. The value is the merchant that can still change hands; 0 for a completed one, which stays with the staff member who did it. */
  const tick = (list: Line[], on: boolean) => setPicked((o) => { const n = new Map(o); list.forEach((t) => { if (on) n.set(keyOf(t), stOf(t) === 'DONE' ? 0 : t.id); else n.delete(keyOf(t)); }); return n; });
  /** What the answer does not carry (remark, map, the other columns of the file) is read when somebody opens the line. */
  const details = (t: Line) => {
    if (open === keyOf(t)) { setOpen(''); return; }
    setOpen(keyOf(t));
    if (t.extra || more[t.id]) return;
    fetchTasks(id, { q: t.mid, branch: '', staff: '', status: '' }, 0, 50).then((r) => { const x = r.rows.find((y) => y.id === t.id); if (x) setMore((o) => ({ ...o, [t.id]: x })); }).catch((e) => triggerToast?.(String(e?.message || e)));
  };
  const giveAll = async () => {
    setFinding(true);
    try { const list = await fetchAllTasks(id, { q: '', branch: '', staff: filter.staff, status: 'OPEN' }); if (list.length) setGive({ ids: list.map((t) => t.id), start: 'staff', from: filter.staff, near: page.staff.find((s) => s.id === filter.staff)?.branch_id || undefined }); else triggerToast?.('Every merchant of this person is completed'); } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setFinding(false); }
  };
  const excel = async () => {
    setExporting(true);
    try {
      const [tasks, answers, sum] = await Promise.all([fetchAllTasks(id, own && !fromList(filter) ? { ...filter, q: '', staff: '', status: '' } : filter), byAnswer ? fetchAllAnswers(id, answerFilter(filter)) : null, own ? fetchSummary(id) : null]);
      const info = new Map(tasks.map((t) => [t.id, t])), list: Line[] = answers ? answers.map((r) => ({ ...info.get(r.id), ...r })) : tasks.map(asLine), c = columnsOf(form, list), extras = [...new Set(list.flatMap((t) => Object.keys(t.extra || {})))];
      const cell = (t: Line, x: Col): XCell => { if (!t.answer) return x.note ? '' : '–'; const v = answerText(t, x); return !x.note && (x.f.t === 'num' || x.f.t === 'rate') && v !== '' ? { n: Number(v) } : v; };
      const lead = (title: string, cells: XCell[]): XRow[] => [{ s: 1, c: [title] }, { s: 8, c: [`${projectKind(p)}, ${merchants(p.total)}`] }, { c: [''] }, { s: 2, c: cells }], names = new Map([...page.all_branches, ...page.branches].map((b) => [b.id, b.name]));
      const COUNT = ['Merchants', ...WORKS.map((w) => WORK[w].label), 'Progress %'], count = (x: { total: number; done: number; progress?: number; hold?: number }) => [x.total, notStarted(x), x.progress || 0, x.hold || 0, x.done, x.total ? Math.round((x.done / x.total) * 100) : 0].map(num);
      downloadXlsx(`${p.name.replace(/[^\w\u1780-\u17ff]+/g, '_')}_${page.today}.xlsx`, [{ name: 'Merchants', rows: [{ s: 1, c: [p.name] }, { s: 8, c: [`${projectKind(p)}, ${merchants(new Set(list.map((t) => t.id)).size)}`] }, { c: [''] },
        { s: 2, c: ['No.', 'Merchant Name', 'MID', ...(page.can_edit ? ['Contact Number'] : []), 'Location', 'Region', 'Address', 'Google Map', 'Remark'].map((x, i) => (own && i > 2 ? `${x} (list)` : x)).concat(extras, 'Branch', 'Staff ID', 'Staff', 'Status', 'Hold Reason', 'Hold Remark', own ? 'Submitted At' : 'Completed At', ...(own ? [] : ['Completed By']), ...c.map((x) => (x.item ? `${x.f.label}: ${x.item}` : x.label))) },
        ...list.map((t, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, t.name, t.mid, ...(page.can_edit ? [t.phone || ''] : []), t.place, t.region || '', t.address, t.map || '', t.remark || '', ...extras.map((k) => t.extra?.[k] || ''), t.branch_id ? branchLabel(t.branch, t.branch_id) : '', t.staff_id || '', t.staff, WORK[stOf(t)].label, t.hold?.reason || '', t.hold?.note || '', own ? sentAt(t) : t.done_at ? stampPP(new Date(t.done_at)) : '', ...(own ? [] : [t.done_by || '']), ...c.map((x) => cell(t, x))] }))],
        widths: [7, 30, 19, ...(page.can_edit ? [16] : []), 20, 20, 32, 26, 26, ...extras.map(() => 16), 24, 11, 24, 16, 18, 30, 17, ...(own ? [] : [24]), ...c.map((x) => (x.note || x.f.t === 'text' || x.f.t === 'gps' ? 40 : 22))], freeze: 4, filter: true, filterRow: 4 },
      { name: 'Branches', rows: [...lead('Progress by branch', ['Branch', 'Zone-Lead', ...COUNT]), ...page.branches.map((b): XRow => ({ s: 12, c: [branchLabel(b.name, b.id), b.lead, ...count(b)] }))], widths: [30, 26, 12, 16, 14, 14, 14, 12], freeze: 4, filter: true, filterRow: 4 },
      { name: 'Staff', rows: [...lead('Progress by staff', ['Staff ID', 'Staff', 'Branch', ...COUNT, 'Last Completed']), ...page.staff.map((s): XRow => ({ s: 12, c: [s.id, s.name, s.branch_id ? branchLabel(names.get(s.branch_id) || s.branch_id, s.branch_id) : '', ...count(s), s.last ? stampPP(new Date(s.last)) : ''] }))], widths: [12, 28, 28, 12, 16, 14, 14, 14, 12, 18], freeze: 4, filter: true, filterRow: 4 },
      ...(sum && Object.keys(sum).length ? [{ name: 'Summary', rows: [...lead('Summary of answers', ['Question', 'Answer', 'Count']), ...summaryRows(form, sum).map((x): XRow => ({ s: 12, c: [x[0], x[1], typeof x[2] === 'number' ? num(x[2]) : x[2]] }))], widths: [44, 30, 30], freeze: 4, filter: true, filterRow: 4 }] : [])]);
      triggerToast?.('Excel downloaded');
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setExporting(false); }
  };
  /** One field of the form in the line of its merchant. */
  const answer = (t: Line, c: Col, full = false) => {
    if (!t.answer) return c.note ? null : <Dash title="Not submitted yet" />;
    const ph = photosOf(t, c), map = mapOf(t, c), v = answerText(t, c);
    if (ph.length) return <button type="button" className={btnRow} aria-label={`${c.label} of ${t.name || t.mid}`} onClick={() => setPhotos({ name: `${t.name || t.mid}, ${c.label}`, paths: ph })}>{v}</button>;
    if (map) return <a href={map} target="_blank" rel="noopener noreferrer" className="text-[#23618b] hover:underline">Open map</a>;
    return v ? <span className={`${full ? '' : 'inline-block max-w-64 truncate align-bottom'} ${isProblem(t, c) ? 'font-semibold text-[#8a5c0c]' : ''}`} title={v}>{v}</span> : c.note ? null : <Dash title="Not filled in" />;
  };
  /** One Remark for each line: why it is on Hold & Delay, else what staff wrote in the Remark of the form. */
  const remarkOf = (t: Line) => {
    if (stOf(t) === 'HOLD' && t.hold) return <span className="inline-block max-w-64 break-words">{t.hold.reason}{t.hold.note ? `: ${t.hold.note}` : ''}</span>;
    return t.answer && remark ? answer(t, remark) : <Dash title="No remark" />;
  };
  const width = 9 + (page.can_edit ? 1 : 0) + cols.length;
  return (
    <>
      <div className="p-4 flex flex-wrap items-center gap-3">
        <SearchBox value={q} set={setQ} hint={!page.can_edit ? 'Search name or MID' : byAnswer ? 'Search name, MID or answer' : 'Search name, MID or phone'} className="w-full sm:w-64" />
        <select className={`${field} !w-auto`} aria-label="Status" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as TaskStatus, reason: '' })}>{[...STATUS, ...(own ? [{ id: 'PROBLEM' as const, label: 'Has a problem' }] : [])].map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
        {filter.status === 'HOLD' && <select className={`${field} !w-auto`} aria-label="Reason" value={filter.reason || ''} onChange={(e) => setFilter({ ...filter, reason: e.target.value })}><option value="">All reasons</option>{REASONS.map((r) => <option key={r} value={r}>{r}{page.holds?.[r] ? ` (${page.holds[r]})` : ''}</option>)}</select>}
        <select className={`${field} !w-auto max-w-full`} aria-label="Branch" value={filter.branch} onChange={(e) => setFilter({ ...filter, branch: e.target.value, staff: '' })}><option value="">All branches</option>{page.branches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b.name, b.id)}</option>)}</select>
        <select className={`${field} !w-auto max-w-full`} aria-label="Staff" value={filter.staff} onChange={(e) => setFilter({ ...filter, staff: e.target.value })}><option value="">All staff</option>{page.staff.filter((s) => !filter.branch || s.branch_id === filter.branch || s.id === filter.staff).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        {edit && filter.staff && <button type="button" className={btnLight} disabled={finding} onClick={() => void giveAll()}>{finding ? 'Loading…' : 'Reassign all'}</button>}
        {edit && picked.size > 0 && (
          <div className="flex items-center gap-2.5 shrink-0 bg-[#2d6a4f]/10 border border-[#2d6a4f]/20 px-3 py-1 rounded-xl" aria-label="Selected merchants">
            <span className="font-mono text-xs font-semibold text-[#2d6a4f]">{picked.size.toLocaleString()} Selected</span><span className="text-slate-300 text-xs">|</span>
            <button type="button" className="text-xs text-slate-600 hover:text-slate-900 underline cursor-pointer" onClick={() => setPicked(new Map())}>Clear selection</button>
            <button type="button" className={btnRow} disabled={!moving.length} title={moving.length ? undefined : 'Completed merchants stay with the staff member who did them'} onClick={() => setGive({ ids: moving, start: filter.status === 'NOBRANCH' ? 'branch' : 'staff', near: filter.branch })}>Reassign {moving.length.toLocaleString()}</button>
          </div>
        )}
        <button type="button" className={`${btnLight} lg:ml-auto`} disabled={exporting || !data?.total} onClick={() => void excel()}><BusyLabel busy={exporting}>{!exporting && <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden />}Export Excel</BusyLabel></button>
      </div>
      {error && <p role="alert" className="mx-4 mb-3 rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-3 text-sm">{error}</p>}
      <div ref={box} className={`overflow-x-auto transition-opacity ${busy && data ? 'opacity-60' : ''}`} aria-busy={busy}>
        <table className="w-full text-left" aria-label="Merchants">
          <thead><tr>
            <th className={`${th} w-[76px]`}><NoCell header box={edit && rows.length > 0 && <SelectBox light checked={all} onChange={() => tick(rows, !all)} label={all ? 'Unselect this page' : 'Select this page'} />} onBoxClick={edit && rows.length > 0 ? () => tick(rows, !all) : undefined}>No.</NoCell></th>
            <th className={`${th} sticky left-0 z-20`}>Merchant Name</th><th className={`${th} text-center`}>MID</th><th className={`${th} text-center`}>Location</th>{page.can_edit && <th className={`${th} text-center`}>Contact Number</th>}<th className={`${th} text-center`}>Branch</th><th className={`${th} text-center`}>Staff</th><th className={`${th} text-center`}>Status</th>{cols.map((c) => <th key={c.key} className={`${th} text-center`} title={c.item ? `${c.f.label}: ${c.item}` : c.label}><span className="inline-block max-w-56 truncate align-bottom">{c.label}</span></th>)}<th className={`${th} text-center`}>Remark</th><th className={`${th} w-10 sticky right-0 z-20`}><span className="sr-only">Open</span></th>
          </tr></thead>
          <tbody>
            {rows.map((t, i) => {
              const k = keyOf(t), on = picked.has(k), d: Line = t.extra ? t : { ...t, ...more[t.id], answer: t.answer }, url = mapUrl(d.map || ''), finished = stOf(t) === 'DONE', lines = [['Address', d.address], ['Region', d.region], ['Google Map', url], ['Remark in the file', d.remark], ...Object.entries(d.extra || {}), ['Branch found from', FROM[d.from || ''] || ''], ['Branch Code in the file', d.branch_in && !d.branch_in.includes(t.branch_id || '-') ? d.branch_in : ''], ...(t.hold ? [['Hold & Delay', `${t.hold.reason}${t.hold.note ? `: ${t.hold.note}` : ''}`], ['Put on hold', `${stampPP(new Date(t.hold.at))}, ${t.hold.by}`]] : [])].filter((x) => x[1]) as string[][],
                seen = t.answer ? shown.filter((c) => !['gps', 'photo', 'sign'].includes(c.f.t) && (!c.note || answerText(t, c)) && !(c.f.t === 'phone' && digits(answerText(t, c)) === digits(t.phone)) && !(c.f.t === 'merchant' && !answerText(t, c))) : [], spot = t.answer ? shown.filter((c) => mapOf(t, c)) : [], pics = t.answer ? shown.flatMap((c) => photosOf(t, c).map((path) => ({ path, name: c.label }))) : [];
              return (
                <React.Fragment key={k}>
                  <tr onClick={(e) => { if (onLine(e)) details(t); }} className={`group border-t border-slate-100 cursor-pointer ${on ? 'bg-[#eaf0ed]' : 'hover:bg-slate-50'}`}>
                    <td className={td}><NoCell className="text-slate-500" box={edit && <SelectBox checked={on} onChange={() => tick([t], !on)} label={`Select ${t.name || t.mid}`} />} onBoxClick={edit ? () => tick([t], !on) : undefined}>{start + i + 1}</NoCell></td>
                    <td className={`${td} sticky left-0 z-10 ${on ? 'bg-[#eaf0ed]' : 'bg-white group-hover:bg-slate-50'}`}><span className="block max-w-64 truncate" title={t.name}>{t.name || 'No name'}</span></td>
                    <td className={`${td} text-center font-figure`}>{t.mid}</td>
                    <td className={`${td} text-center`}>{t.place ? <span className="inline-block max-w-44 truncate align-bottom" title={t.place}>{t.place}</span> : <Dash title="Not in the uploaded list" />}</td>
                    {page.can_edit && <td className={`${td} text-center font-figure whitespace-nowrap`}>{t.phone || <Dash title="Not in the uploaded list" />}</td>}
                    <td className={`${td} text-center`}>{t.branch_id ? branchLabel(t.branch, t.branch_id) : ''}</td>
                    <td className={`${td} text-center`}>{edit && !finished && t.branch_id ? <button type="button" className={`inline-flex items-center gap-1.5 cursor-pointer hover:underline ${t.staff_id ? '' : 'text-[#23618b]'}`} aria-label={`${t.staff_id ? 'Change' : 'Choose'} the staff member of ${t.name || t.mid}`} onClick={() => setGive({ ids: [t.id], start: 'staff', from: t.staff_id || undefined, near: t.branch_id || undefined })}>{t.staff_id ? t.staff : 'Choose staff'}<Pencil className="w-3 h-3 text-slate-400" aria-hidden /></button> : t.staff}</td>
                    <td className={`${td} text-center`}><StatusTag s={stOf(t)} />{t.done_at && <span className="block mt-0.5 text-xs text-slate-500">{stampPP(new Date(t.done_at))}{t.done_by && t.done_by !== t.staff ? `, ${t.done_by}` : ''}</span>}</td>
                    {cols.map((c) => <td key={c.key} className={`${td} text-center`}>{answer(t, c)}</td>)}
                    <td className={`${td} text-center`}>{remarkOf(t)}</td>
                    <td className={`${td} sticky right-0 z-10 ${on ? 'bg-[#eaf0ed]' : 'bg-white group-hover:bg-slate-50'}`}><button type="button" className="flex p-1 rounded-md cursor-pointer" aria-expanded={open === k} aria-label={`Details of ${t.name || t.mid}`} onClick={() => details(t)}><ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${open === k ? 'rotate-180' : ''}`} aria-hidden /></button></td>
                  </tr>
                  <AnimatePresence initial={false}>
                    {open === k && (
                      <motion.tr key="d" initial="initial" animate="animate" exit="exit"><td colSpan={width} className="p-0 bg-[#f6f9fb]">
                        <motion.div variants={ACCORDION_EXPAND_VARIANTS} style={{ width: wide || undefined }} className="sticky left-0 px-5 py-4 text-[13px] leading-relaxed text-slate-700 whitespace-normal">
                          <div className={`grid gap-4 items-start ${t.answer ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]' : 'max-w-2xl'}`}>
                            <div className="grid gap-4"><Part title="Merchant list"><dl className="divide-y divide-slate-100">{lines.map(([x, v]) => <Detail key={x} k={x}>{x === 'Google Map' ? <MapLink url={v} /> : v}</Detail>)}</dl>{!d.extra ? <div className="skeleton h-5 rounded-lg" aria-label="Loading" /> : !lines.length && <p className="text-slate-500">Nothing more in the list.</p>}</Part>
                            {pics.length > 0 && <Part title="Photos"><Thumbs list={pics} onOpen={(name, path) => setPhotos({ name: `${t.name || t.mid}, ${name}`, paths: [path] })} /></Part>}</div>
                            {t.answer && (
                              <Part title="Visit">
                                <dl className="divide-y divide-slate-100"><Detail wide k="Submitted">{sentAt(t)}</Detail>{t.edited_at && <Detail wide k="Edited">{stampPP(new Date(t.edited_at))}, {t.edited_by}</Detail>}{spot.map((c) => <Detail wide key={c.key} k="Google Map"><MapLink url={mapOf(t, c)} /></Detail>)}{seen.map((c) => <Detail wide key={c.key} k={c.f.t === 'phone' ? 'New contact number' : c.label}>{answer(t, c, true)}</Detail>)}</dl>
                                {edit && <div className="flex flex-wrap gap-2 pt-3">{canEdit(form) && <button type="button" className={btnRow} aria-label={`Edit the answers of ${t.name || t.mid}`} onClick={() => setFix(t)}>Edit answers</button>}<button type="button" className={btnRow} aria-label={`Ask ${t.name || t.mid} again`} onClick={() => setBack(t)}>Ask again</button></div>}
                              </Part>
                            )}
                          </div>
                        </motion.div>
                      </td></motion.tr>
                    )}
                  </AnimatePresence>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {data && !data.total && !busy && <Empty title="No merchants" text="Change the search or the filters." />}
        {!data && !error && <div className="p-5 flex flex-col gap-3" aria-label="Loading"><div className="skeleton h-9 rounded-xl" /><div className="skeleton h-9 rounded-xl" /><div className="skeleton h-9 rounded-xl" /></div>}
      </div>
      <Pager pg={pg} label="merchants" />
      {photos && <PhotoDialog {...photos} onClose={() => setPhotos(null)} />}
      {back && <ConfirmDialog title="Ask again" action="Ask again" onClose={() => setBack(null)} run={async () => { await takeBack(id, back.answer!); setBack(null); onSaved('The merchant is open again'); }} text={`The submission of ${back.staff} for ${back.name || back.mid} is taken back with its KPI points, and the form opens again for the staff member. The old answers stay in the database.`} />}
      {fix && <AnswerEdit id={id} form={form} row={fix} onClose={() => setFix(null)} onSaved={() => { setFix(null); onSaved('Answers saved'); }} />}
      {give && <GiveDialog page={page} {...give} onClose={() => setGive(null)} onSaved={(t) => { setGive(null); onSaved(t); }} />}
    </>
  );
};

/** Small pictures in the opened line; a click shows the photo large. */
const Thumbs: React.FC<{ list: Array<{ path: string; name: string }>; onOpen: (name: string, path: string) => void }> = ({ list, onOpen }) => {
  const key = list.map((x) => x.path).join('|'), [urls, setUrls] = useState<string[] | null>(null);
  useEffect(() => { let on = true; photoUrls(key.split('|')).then((u) => { if (on) setUrls(u); }).catch(() => { if (on) setUrls([]); }); return () => { on = false; }; }, [key]);
  return <div className="grid grid-cols-3 gap-2.5 pt-1">{list.map((x, i) => !urls ? <div key={x.path} className="skeleton aspect-[4/3] rounded-xl" aria-label="Loading" /> : urls[i] ? <button key={x.path} type="button" className="text-left cursor-pointer group/p" aria-label={`Open ${x.name} ${i + 1}`} onClick={() => onOpen(x.name, x.path)}><img src={urls[i]} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover rounded-xl border border-slate-200 bg-slate-50 group-hover/p:border-[#9fbfd4]" /><span className="block mt-1 text-xs text-slate-500 truncate">{x.name}</span></button> : <p key={x.path} className="text-slate-500">{x.name} was not found.</p>)}</div>;
};

const PhotoDialog: React.FC<{ name: string; paths: string[]; onClose: () => void }> = ({ name, paths, onClose }) => {
  const [urls, setUrls] = useState<string[] | null>(null), [error, setError] = useState('');
  useEffect(() => { let on = true; photoUrls(paths).then((u) => { if (on) setUrls(u); }).catch((e) => { if (on) setError(String(e?.message || e)); }); return () => { on = false; }; }, [paths]);
  return (
    <MaterialDialog open title="Photos" sub={name} wide onClose={onClose}>
      <div className="flex flex-col gap-4">{error && <Note>{error}</Note>}{urls ? urls.map((u, i) => (u ? <a key={i} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt={`${name} ${i + 1}`} className="w-full rounded-2xl border border-slate-200 bg-white" /></a> : <Note key={i}>Photo {i + 1} was not found.</Note>)) : !error && <div className="skeleton h-72 rounded-2xl" aria-label="Loading" />}</div>
    </MaterialDialog>
  );
};
