/** (2 Jan 2027) The list of a project with what staff submitted next to it, and the totals of each question. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { fetchAllAnswers, fetchAnswers, fetchSummary, photoUrls, takeBack, type AnswerFilter, type AnswerStatus, type AnswerSummary, type FormField, type ProjectAnswer, type ProjectPage } from '../../services/projectService';
import { answerText, answersOf, checkText, columnsOf, isProblem, mapOf, photosOf, projectKind, sentAt, type Col } from '../../utils/projectForm';
import { StatusTag, WORK, WORKS } from '../../utils/projectStatus';
import { branchLabel } from '../../utils/resourcePlan';
import { usePager } from '../../utils/usePager';
import { downloadXlsx, type XCell, type XRow } from '../../utils/xlsx';
import { BusyLabel, MaterialDialog, btnPrimary, btnRow } from '../MaterialsUi';
import { useKept } from '../../utils/keptView';
import { Pager } from '../Pager';
import { Empty, SearchBox, Seg, card, field, td, th } from '../resource/rmUi';
import { ConfirmDialog, Note } from './ProjectDialogs';

const STATUS: Array<{ id: AnswerStatus | 'ALL'; label: string }> = [{ id: 'ALL', label: 'All' }, ...WORKS.map((id) => ({ id, label: WORK[id].label })), { id: 'PROBLEM', label: 'Has a problem' }];
const stOf = (r: ProjectAnswer) => (r.answer ? 'DONE' : r.st || 'NEW');
const n = (x: number) => x.toLocaleString('en-US');

export const AnswerList: React.FC<{ page: ProjectPage; again: number; onSaved: (text: string) => void; triggerToast?: (m: string) => void }> = ({ page, again, onSaved, triggerToast }) => {
  const p = page.project, [filter, setFilter] = useKept<AnswerFilter>(`pj.${p.id}.afilter`, { q: '', branch: '', staff: '', status: '' }), [q, setQ] = useState(filter.q), [data, setData] = useKept<{ total: number; rows: ProjectAnswer[] } | null>(`pj.${p.id}.answers`, null, JSON.stringify(filter)), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [sum, setSum] = useKept<AnswerSummary | null>(`pj.${p.id}.sum`, null), [exporting, setExporting] = useState(false), [photos, setPhotos] = useState<{ name: string; paths: string[] } | null>(null), [back, setBack] = useState<ProjectAnswer | null>(null), seq = useRef(0);
  const edit = page.can_edit && p.state !== 'CLOSED', form = useMemo(() => p.form || [], [p.form]), rows = useMemo(() => data?.rows || [], [data]), cols = useMemo(() => columnsOf(form, rows), [form, rows]);
  useEffect(() => { if (q === filter.q) return; const t = setTimeout(() => setFilter({ ...filter, q }), 350); return () => clearTimeout(t); }, [q, filter, setFilter]);
  const pg = usePager(data?.total || 0, [filter.q, filter.branch, filter.staff, filter.status], '', `pj.${p.id}.answers`), { start, pageSize } = pg;
  useEffect(() => {
    const my = ++seq.current; setBusy(true);
    fetchAnswers(p.id, filter, start, pageSize).then((r) => { if (my === seq.current) { setData(r); setError(''); } }).catch((e) => { if (my === seq.current) setError(String(e?.message || e)); }).finally(() => { if (my === seq.current) setBusy(false); });
  }, [p.id, filter, start, pageSize, again]);
  useEffect(() => { let on = true; fetchSummary(p.id).then((s) => { if (on) setSum(s); }).catch(() => {}); return () => { on = false; }; }, [p.id, again]);
  const excel = async () => {
    setExporting(true);
    try {
      const list = await fetchAllAnswers(p.id, filter), c = columnsOf(form, list), cell = (r: ProjectAnswer, x: Col): XCell => { const t = answerText(r, x); return !x.note && (x.f.t === 'num' || x.f.t === 'rate') && t !== '' ? { n: Number(t) } : t; };
      const head = ['No.', 'Merchant Name', 'MID', 'Location (list)', 'Address (list)', 'Branch', 'Staff ID', 'Staff', 'Status', 'Hold Reason', 'Hold Remark', 'Submitted At'];
      downloadXlsx(`${p.name.replace(/[^\w\u1780-\u17ff]+/g, '_')}_answers_${page.today}.xlsx`, [{ name: 'Answers', rows: [{ s: 1, c: [p.name] }, { s: 8, c: [`${projectKind(p)}, ${n(list.filter((r) => r.answer).length)} submitted`] }, { c: [''] },
        { s: 2, c: [...head, ...c.map((x) => (x.item ? `${x.f.label}: ${x.item}` : x.label))] },
        ...list.map((r, i): XRow => ({ s: 12, c: [{ n: i + 1, s: 20 }, r.name, r.mid, r.place, r.address, r.branch_id ? branchLabel(r.branch, r.branch_id) : '', r.staff_id || '', r.staff, WORK[stOf(r)].label, r.hold?.reason || '', r.hold?.note || '', sentAt(r), ...c.map((x) => cell(r, x))] }))],
        widths: [7, 30, 19, 20, 32, 24, 11, 24, 16, 18, 30, 17, ...c.map((x) => (x.note || x.f.t === 'text' || x.f.t === 'gps' ? 40 : 22))], freeze: 4, filter: true, filterRow: 4 }]);
      triggerToast?.('Excel downloaded');
    } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setExporting(false); }
  };
  const show = (r: ProjectAnswer, c: Col) => {
    const ph = photosOf(r, c), map = mapOf(r, c), t = answerText(r, c);
    if (ph.length) return <button type="button" className={btnRow} aria-label={`${c.label} of ${r.name || r.mid}`} onClick={() => setPhotos({ name: `${r.name || r.mid}, ${c.label}`, paths: ph })}>{t}</button>;
    if (map) return <a href={map} target="_blank" rel="noopener noreferrer" className="text-[#23618b] hover:underline">Open map</a>;
    return <span className={`inline-block max-w-64 truncate align-bottom ${isProblem(r, c) ? 'font-semibold text-[#8a5c0c]' : ''}`} title={t}>{t}</span>;
  };
  return (
    <>
      <div className="p-4 flex flex-wrap items-center gap-3">
        <Seg id="pjans" name="Status" items={STATUS} value={filter.status || 'ALL'} onChange={(s) => setFilter({ ...filter, status: s === 'ALL' ? '' : s })} />
        <SearchBox value={q} set={setQ} hint={page.can_edit ? 'Search name, MID or answer' : 'Search name or MID'} className="w-full sm:w-64" />
        <select className={`${field} !w-auto max-w-full`} aria-label="Branch" value={filter.branch} onChange={(e) => setFilter({ ...filter, branch: e.target.value, staff: '' })}><option value="">All branches</option>{page.branches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b.name, b.id)}</option>)}</select>
        <select className={`${field} !w-auto max-w-full`} aria-label="Staff" value={filter.staff} onChange={(e) => setFilter({ ...filter, staff: e.target.value })}><option value="">All staff</option>{page.staff.filter((s) => !filter.branch || s.branch_id === filter.branch || s.id === filter.staff).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <button type="button" className={`${btnPrimary} lg:ml-auto`} disabled={exporting || !data?.total} onClick={() => void excel()}><BusyLabel busy={exporting}>{!exporting && <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden />}Export Excel</BusyLabel></button>
      </div>
      {error && <p role="alert" className="mx-4 mb-3 rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-3 text-sm">{error}</p>}
      <div className={`overflow-x-auto transition-opacity ${busy && data ? 'opacity-60' : ''}`} aria-busy={busy}>
        <table className="w-full text-left" aria-label="Answers">
          <thead>
            <tr><th colSpan={4} className={`${th} text-center`}>Your list</th><th colSpan={cols.length + 1 + (edit ? 1 : 0)} className={`${th} !bg-[#2b7566]`}><span className="sticky left-4">Submitted by your team</span></th></tr>
            <tr><th className={th}>Merchant Name</th><th className={`${th} text-center`}>Branch</th><th className={`${th} text-center`}>Staff</th><th className={`${th} text-center`}>Status</th><th className={`${th} text-center`}>Date</th>{cols.map((c) => <th key={c.key} className={`${th} text-center`} title={c.item ? `${c.f.label}: ${c.item}` : c.label}><span className="inline-block max-w-56 truncate align-bottom">{c.label}</span></th>)}{edit && <th className={`${th} text-center`}>Action</th>}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.id}-${r.answer || 0}`} className="border-t border-slate-100 hover:bg-slate-50">
                <td className={td}><span className="block max-w-64 truncate" title={r.name}>{r.name || 'No name'}</span><span className="block text-xs text-slate-500 font-figure">{r.mid}</span></td>
                <td className={`${td} text-center`}>{r.branch_id ? branchLabel(r.branch, r.branch_id) : ''}</td><td className={`${td} text-center`}>{r.staff}</td>
                <td className={`${td} text-center`}><StatusTag s={stOf(r)} hold={r.hold} /></td>
                <td className={`${td} text-center font-figure bg-[#f5faf8]`}>{sentAt(r)}</td>
                {cols.map((c) => <td key={c.key} className={`${td} text-center bg-[#f5faf8]`}>{show(r, c)}</td>)}
                {edit && <td className={`${td} text-center bg-[#f5faf8]`}>{r.answer && <button type="button" className={btnRow} aria-label={`Ask ${r.name || r.mid} again`} onClick={() => setBack(r)}>Ask again</button>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.total && !busy && <Empty title="No merchants" text="Change the search or the filters." />}
        {!data && !error && <div className="p-5 flex flex-col gap-3" aria-label="Loading"><div className="skeleton h-9 rounded-xl" /><div className="skeleton h-9 rounded-xl" /><div className="skeleton h-9 rounded-xl" /></div>}
      </div>
      <Pager pg={pg} label="lines" />
      {sum && <Summary page={page} sum={sum} />}
      {photos && <PhotoDialog {...photos} onClose={() => setPhotos(null)} />}
      {back && <ConfirmDialog title="Ask again" action="Ask again" onClose={() => setBack(null)} run={async () => { await takeBack(p.id, back.answer!); setBack(null); onSaved('The merchant is open again'); }} text={`The submission of ${back.staff} for ${back.name || back.mid} is taken back with its KPI points, and the form opens again for the staff member. The old answers stay in the database.`} />}
    </>
  );
};

const TONE: Record<string, string> = { OK: '#4c9a88', 'N/A': '#a9b4c0' };
const checkLines = (f: FormField, had: Record<string, number>): Array<[string, number, string]> => {
  const list = answersOf(f), sum = new Map(list.map((x) => [x.t, 0]));
  Object.entries(had).forEach(([v, c]) => { const t = checkText(f, v); sum.set(t, (sum.get(t) || 0) + c); });
  return [...sum].map(([t, c]) => [t, c, list.find((x) => x.t === t)?.note ? '#cf9f49' : TONE[t] || '#3f7fae']);
};
const Summary: React.FC<{ page: ProjectPage; sum: AnswerSummary }> = ({ page, sum }) => {
  const blocks = (page.project.form || []).flatMap((f): Array<{ key: string; title: string; lines: Array<[string, number, string]>; text?: string }> => {
    const s = sum[f.id];
    if (!s?.n) return [];
    if (f.t === 'check') return [...new Set([...(f.items || []), ...Object.keys(s.i || {})])].filter((i) => s.i?.[i]).map((i) => ({ key: `${f.id}:${i}`, title: i, lines: checkLines(f, s.i![i]) }));
    if (f.t === 'yesno' || f.t === 'one' || f.t === 'many' || f.t === 'rate') { const list = f.t === 'yesno' ? ['Yes', 'No'] : f.t === 'rate' ? ['5', '4', '3', '2', '1'] : f.items || []; return [{ key: f.id, title: f.label, lines: [...new Set([...list, ...Object.keys(s.c || {})])].map((x) => [x, s.c?.[x] || 0, '#3f7fae']) }]; }
    if (f.t === 'num') return [{ key: f.id, title: f.label, lines: [], text: `Average ${n(s.avg || 0)}, from ${n(s.min || 0)} to ${n(s.max || 0)}` }];
    return [];
  });
  if (!blocks.length) return null;
  return (
    <section className="border-t border-slate-200 p-5 flex flex-col gap-4" aria-label="Summary of answers">
      <h3 className="text-base font-semibold text-slate-800">Summary of answers</h3>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
        {blocks.map((b) => {
          const all = b.lines.reduce((a, x) => a + x[1], 0);
          return (
            <div key={b.key} className={`${card} !rounded-2xl p-4 flex flex-col gap-2.5`}>
              <p className="text-sm font-semibold text-slate-700">{b.title}</p>
              {b.text && <p className="text-sm text-slate-600 font-figure">{b.text}</p>}
              {b.lines.map(([name, v, tone]) => <div key={name} className="grid grid-cols-[7rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm"><span className="truncate text-slate-700" title={name}>{name}</span><span className="h-2 rounded-full bg-slate-100 overflow-hidden"><i className="block h-full rounded-full" style={{ width: `${all ? (v / all) * 100 : 0}%`, background: tone }} /></span><span className="font-figure text-right text-slate-800">{n(v)}</span></div>)}
            </div>
          );
        })}
      </div>
    </section>
  );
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
