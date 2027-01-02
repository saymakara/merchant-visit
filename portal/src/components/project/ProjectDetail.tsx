/** (31 Dec 2026) One project: figures, progress by branch and staff, and its merchants. */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Pencil, Play, Share2, Upload } from 'lucide-react';
import { fetchAllTasks, removeProject, setProjectState, shareProject, type ProjectPage, type TaskFilter } from '../../services/projectService';
import { forget, keep, recall, useKept } from '../../utils/keptView';
import { workLabel } from '../../utils/projectFile';
import { BASIS, ownForm, projectKind } from '../../utils/projectForm';
import { rangeLong } from '../../utils/reportPeriods';
import { REASONS, StatusTag, WORK, notStarted, projectStatus } from '../../utils/projectStatus';
import { branchLabel, daysBetween, restDay } from '../../utils/resourcePlan';
import { SortTh, useSort } from '../../utils/sort';
import { stampPP } from '../../utils/time';
import { btnLight, btnPrimary, btnRow } from '../MaterialsUi';
import { Empty, Figure, Seg, card, field, td, th } from '../resource/rmUi';
import { AnswerList } from './AnswerList';
import { FormBuilder } from './FormBuilder';
import { MerchantList } from './MerchantList';
import { ConfirmDialog, GiveDialog, ProjectForm, ShareDialog, UploadDialog } from './ProjectDialogs';

type View = 'branches' | 'staff' | 'merchants' | 'answers' | 'form';
const n = (x: number) => x.toLocaleString('en-US');
export const percent = (done: number, total: number) => (total ? (done >= total ? 100 : Math.min(99, Math.round((done / total) * 100))) : 0);
export const Bar: React.FC<{ done: number; total: number }> = ({ done, total }) => <span className="block h-2 rounded-full bg-slate-100 overflow-hidden" aria-hidden><i className="block h-full rounded-full bg-[#2f7fb5]" style={{ width: `${done ? Math.max(2, percent(done, total)) : 0}%` }} /></span>;
const NONE: TaskFilter = { q: '', branch: '', staff: '', status: '' };

export const ProjectDetail: React.FC<{ page: ProjectPage; again: number; onBack: () => void; onChanged: (text: string) => void; onRemoved: (text: string) => void; triggerToast?: (m: string) => void }> = ({ page, again, onBack, onChanged, onRemoved, triggerToast }) => {
  const p = page.project, own = ownForm(p), noForm = own && !p.form?.length, at = `pj.${p.id}`, [view, setView] = useKept<View>(`${at}.view`, noForm ? 'form' : 'branches'), [dirty, setDirty] = useState(false), [leave, setLeave] = useState<(() => void) | null>(null), [filter, setFilter] = useKept<TaskFilter>(`${at}.filter`, NONE), [lead, setLead] = useKept(`${at}.lead`, ''), [dlg, setDlg] = useState<'' | 'edit' | 'upload' | 'share' | 'start' | 'close' | 'open' | 'remove'>('');
  const [give, setGive] = useState<{ ids: number[]; from: string; near?: string } | null>(null), [finding, setFinding] = useState('');
  /** Everything this person has not done yet, to give to somebody else. */
  const reassign = async (x: { id: string; branch_id: string | null }) => {
    setFinding(x.id);
    try { setGive({ ids: (await fetchAllTasks(p.id, { ...NONE, staff: x.id, status: 'OPEN' })).map((t) => t.id), from: x.id, near: x.branch_id || undefined }); } catch (e: any) { triggerToast?.(String(e?.message || e)); } finally { setFinding(''); }
  };
  /** The form that is not saved yet is not lost by a tap on something else. */
  const go = (run: () => void) => { if (dirty) setLeave(() => run); else run(); };
  const show = (f: Partial<TaskFilter>) => go(() => { setFilter({ ...NONE, ...f }); setView('merchants'); });
  const done = (text: string) => { setDlg(''); onChanged(text); };
  const left = p.total - p.done, first = page.today > p.start ? page.today : p.start, days = daysBetween(first, p.end).filter((d) => !restDay(d)).length;
  const leads = useMemo(() => [...new Set(page.branches.map((b) => b.lead).filter(Boolean))].sort(), [page]), names = useMemo(() => new Map([...page.all_branches, ...page.branches].map((b) => [b.id, b.name])), [page]);
  const leadOf = useMemo(() => new Map(page.branches.map((b) => [b.id, b.lead])), [page]);
  const bs = useMemo(() => page.branches.filter((b) => !lead || b.lead === lead), [page, lead]), ss = useMemo(() => page.staff.filter((s) => !lead || leadOf.get(s.branch_id || '') === lead), [page, lead, leadOf]);
  const b = useSort(bs, { name: (x) => x.name, lead: (x) => x.lead, total: (x) => x.total, done: (x) => x.done, fresh: notStarted, progress: (x) => x.progress || 0, hold: (x) => x.hold || 0, pct: (x) => x.done / x.total }, recall(`${at}.sortb`, null));
  const s = useSort(ss, { name: (x) => x.name, branch: (x) => names.get(x.branch_id || '') || '', total: (x) => x.total, done: (x) => x.done, fresh: notStarted, progress: (x) => x.progress || 0, hold: (x) => x.hold || 0, pct: (x) => x.done / x.total, last: (x) => x.last || '', load: (x) => x.load }, recall(`${at}.sorts`, null));
  useEffect(() => { keep(`${at}.sortb`, b.sort); keep(`${at}.sorts`, s.sort); }, [at, b.sort, s.sort]);
  const num = (v: number) => <td className={`${td} text-center font-figure`}>{n(v)}</td>;
  const progress = (x: { done: number; total: number }) => <td className={`${td} min-w-40`}><span className="flex items-center gap-3"><span className="flex-1"><Bar done={x.done} total={x.total} /></span><span className="font-figure w-10 text-right">{percent(x.done, x.total)}%</span></span></td>;
  const editable = page.can_edit && p.state !== 'CLOSED';
  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4`} aria-label="Project">
        <button type="button" onClick={() => go(onBack)} className="self-start inline-flex items-center gap-1.5 text-sm text-[#23618b] hover:underline cursor-pointer"><ArrowLeft className="w-4 h-4" aria-hidden />All projects</button>
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-xl font-semibold flex flex-wrap items-center gap-2.5">{p.name}<StatusTag s={projectStatus(p)} /></h2>
            <p className="mt-1 text-sm text-slate-600">{projectKind(p)}, {rangeLong(p.start, p.end)}{own && p.points ? `, ${n(p.points)} KPI ${p.points === 1 ? 'point' : 'points'} for each ${BASIS[p.kpi_by || 'OUTLET'].label.toLowerCase()}` : ''}</p>
            {p.note && <p className="mt-2 text-sm text-slate-700 whitespace-pre-line max-w-3xl">{p.note}</p>}
          </div>
          {page.can_edit && (
            <div className="flex flex-wrap gap-2">
              {editable && <button type="button" className={btnLight} onClick={() => setDlg('edit')}><Pencil className="w-3.5 h-3.5" aria-hidden />Edit</button>}
              {editable && <button type="button" className={p.total ? btnLight : btnPrimary} onClick={() => setDlg('upload')}><Upload className="w-3.5 h-3.5" aria-hidden />Upload Excel</button>}
              {editable && p.no_staff > 0 && <button type="button" className={btnPrimary} onClick={() => setDlg('share')}><Share2 className="w-3.5 h-3.5" aria-hidden />Share to staff</button>}
              {p.state === 'DRAFT' && p.total > 0 && !noForm && <button type="button" className={p.no_staff ? btnLight : btnPrimary} onClick={() => setDlg('start')}><Play className="w-3.5 h-3.5" aria-hidden />Start</button>}
              {p.state === 'ACTIVE' && <button type="button" className={btnLight} onClick={() => setDlg('close')}>Complete project</button>}
              {p.state === 'CLOSED' && <button type="button" className={btnLight} onClick={() => setDlg('open')}>Open again</button>}
              <button type="button" className={btnLight} onClick={() => setDlg('remove')}>Delete</button>
            </div>
          )}
        </div>
        {editable && p.state === 'ACTIVE' && p.no_staff > 0 && (
          <div role="status" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-2.5 flex flex-wrap items-center gap-3 text-sm"><span className="flex-1 basis-60">{p.no_staff === 1 ? '1 merchant has' : `${n(p.no_staff)} merchants have`} no staff member, so nobody sees {p.no_staff === 1 ? 'it' : 'them'} in the Merchant Visit app.</span><button type="button" className={btnLight} onClick={() => setDlg('share')}>Share now</button></div>
        )}
        {editable && p.no_branch > 0 && (
          <div role="status" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-2.5 flex flex-wrap items-center gap-3 text-sm"><span className="flex-1 basis-60">{p.no_branch === 1 ? '1 merchant needs' : `${n(p.no_branch)} merchants need`} a branch.</span><button type="button" className={btnLight} onClick={() => show({ status: 'NOBRANCH' })}>Choose the branch</button></div>
        )}
        {p.total > 0 && <div className="flex items-center gap-4"><span className="flex-1"><Bar done={p.done} total={p.total} /></span><span className="font-figure text-sm font-semibold">{percent(p.done, p.total)}%</span></div>}
      </section>
      {own && !p.total && p.state !== 'CLOSED' && (
        <section className={`${card} !rounded-2xl overflow-clip`} aria-label="Form"><h3 className="px-5 pt-4 text-base font-semibold">Form</h3><FormBuilder project={p} edit={editable} onSaved={onChanged} onDirty={setDirty} /></section>
      )}
      {!p.total ? <section className={`${card} !rounded-2xl`}><Empty title="No merchants yet" text={editable ? 'Upload the Excel list. The branch of each merchant is found for you.' : 'The merchants are not uploaded yet.'} /></section> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Figure value={n(notStarted(p))} text={WORK.NEW.label} sub={p.state === 'CLOSED' ? 'When the project was closed' : !left ? 'Nothing left' : days ? `About ${n(Math.ceil(left / days))} each working day, ${days} left` : 'The deadline has passed'} tone={WORK.NEW.dot} onClick={() => show({ status: 'NEW' })} />
            <Figure value={n(p.progress || 0)} text={WORK.PROGRESS.label} sub="Staff opened the form" tone={WORK.PROGRESS.dot} onClick={() => show({ status: 'PROGRESS' })} />
            <Figure value={n(p.hold || 0)} text={WORK.HOLD.label} sub={REASONS.filter((r) => page.holds?.[r]).map((r) => `${r} ${n(page.holds![r])}`).join(', ') || 'No merchant on hold'} tone={p.hold ? WORK.HOLD.dot : '#cbd5e1'} onClick={() => show({ status: 'HOLD' })} />
            <Figure value={n(p.done)} text={WORK.DONE.label} sub={`of ${n(p.total)}${p.late ? `, ${n(p.late)} after the deadline` : ''}`} tone={WORK.DONE.dot} onClick={() => show({ status: 'DONE' })} />
          </div>
          <section className={`${card} !rounded-2xl overflow-clip`} aria-label="Progress">
            <div className="p-4 pb-0 flex flex-wrap items-center gap-3">
              <Seg id="pjview" name="View" items={[{ id: 'branches', label: 'Branches' }, { id: 'staff', label: 'Staff' }, { id: 'merchants', label: 'Merchants' }, ...(own ? [{ id: 'answers' as const, label: 'Answers' }, { id: 'form' as const, label: 'Form' }] : [])]} value={view} onChange={(x) => go(() => setView(x))} />
              {(view === 'branches' || view === 'staff') && leads.length > 0 && <select className={`${field} !w-auto max-w-full`} aria-label="Zone-Lead" value={lead} onChange={(e) => setLead(e.target.value)}><option value="">All Zone-Leads</option>{leads.map((l) => <option key={l} value={l}>{l}</option>)}</select>}
            </div>
            {view === 'branches' && (
              <div className="overflow-x-auto mt-4"><table className="w-full text-left" aria-label="Progress by branch">
                <thead><tr><SortTh k="name" sort={b.sort} onSort={b.toggle} className={th}>Branch</SortTh><SortTh k="lead" sort={b.sort} onSort={b.toggle} className={th} align="center">Zone-Lead</SortTh><SortTh k="total" sort={b.sort} onSort={b.toggle} className={th} align="center">Merchants</SortTh><SortTh k="fresh" sort={b.sort} onSort={b.toggle} className={th} align="center">{WORK.NEW.label}</SortTh><SortTh k="progress" sort={b.sort} onSort={b.toggle} className={th} align="center">{WORK.PROGRESS.label}</SortTh><SortTh k="hold" sort={b.sort} onSort={b.toggle} className={th} align="center">{WORK.HOLD.label}</SortTh><SortTh k="done" sort={b.sort} onSort={b.toggle} className={th} align="center">{WORK.DONE.label}</SortTh><SortTh k="pct" sort={b.sort} onSort={b.toggle} className={th}>Progress</SortTh><th className={`${th} text-center`}>Action</th></tr></thead>
                <tbody>{b.sorted.map((x) => <tr key={x.id} className="border-t border-slate-100 hover:bg-slate-50"><td className={td}>{branchLabel(x.name, x.id)}{x.no_staff > 0 && <span className="block text-xs text-[#8a5c0c]">{n(x.no_staff)} without a staff member</span>}</td><td className={`${td} text-center`}>{x.lead}</td>{num(x.total)}{num(notStarted(x))}{num(x.progress || 0)}{num(x.hold || 0)}{num(x.done)}{progress(x)}<td className={`${td} text-center`}><button type="button" className={btnRow} aria-label={`Merchants of ${x.name}`} onClick={() => show({ branch: x.id })}>View</button></td></tr>)}</tbody>
              </table>{!bs.length && <Empty title="No branch yet" text="Choose the branch of the merchants first." />}</div>
            )}
            {view === 'staff' && (
              <div className="overflow-x-auto mt-4"><table className="w-full text-left" aria-label="Progress by staff">
                <thead><tr><SortTh k="name" sort={s.sort} onSort={s.toggle} className={th}>Staff</SortTh><SortTh k="branch" sort={s.sort} onSort={s.toggle} className={th} align="center">Branch</SortTh><SortTh k="total" sort={s.sort} onSort={s.toggle} className={th} align="center">Merchants</SortTh><SortTh k="fresh" sort={s.sort} onSort={s.toggle} className={th} align="center">{WORK.NEW.label}</SortTh><SortTh k="progress" sort={s.sort} onSort={s.toggle} className={th} align="center">{WORK.PROGRESS.label}</SortTh><SortTh k="hold" sort={s.sort} onSort={s.toggle} className={th} align="center">{WORK.HOLD.label}</SortTh><SortTh k="done" sort={s.sort} onSort={s.toggle} className={th} align="center">{WORK.DONE.label}</SortTh><SortTh k="pct" sort={s.sort} onSort={s.toggle} className={th}>Progress</SortTh><SortTh k="load" sort={s.sort} onSort={s.toggle} className={th} align="center">Not completed, all projects</SortTh><SortTh k="last" sort={s.sort} onSort={s.toggle} className={th} align="center">Last completed</SortTh><th className={`${th} text-center`}>Action</th></tr></thead>
                <tbody>{s.sorted.map((x) => <tr key={x.id} className="border-t border-slate-100 hover:bg-slate-50"><td className={td}><span className="block">{x.name}</span><span className="block text-xs text-slate-500">{x.id}</span></td><td className={`${td} text-center`}>{x.branch_id ? branchLabel(names.get(x.branch_id) || x.branch_id, x.branch_id) : ''}</td>{num(x.total)}{num(notStarted(x))}{num(x.progress || 0)}{num(x.hold || 0)}{num(x.done)}{progress(x)}{num(x.load)}<td className={`${td} text-center font-figure`}>{x.last ? stampPP(new Date(x.last)) : ''}</td><td className={`${td} text-center`}><button type="button" className={btnRow} aria-label={`Merchants of ${x.name}`} onClick={() => show({ staff: x.id })}>View</button>{editable && x.done < x.total && <button type="button" className={`${btnRow} ml-1.5`} aria-label={`Reassign the merchants of ${x.name}`} disabled={!!finding} onClick={() => void reassign(x)}>{finding === x.id ? 'Loading…' : 'Reassign'}</button>}</td></tr>)}</tbody>
              </table>{!ss.length && <Empty title="Not shared yet" text={editable ? 'Use “Share to staff” above.' : 'No staff member has a merchant.'} />}</div>
            )}
            {view === 'answers' && <AnswerList page={page} again={again} onSaved={onChanged} triggerToast={triggerToast} />}
            {view === 'form' && <FormBuilder project={p} edit={editable} onSaved={onChanged} onDirty={setDirty} />}
            {view === 'merchants' && <MerchantList key={`${p.id}`} page={page} filter={filter} setFilter={setFilter} again={again} onSaved={onChanged} triggerToast={triggerToast} />}
          </section>
          <p className="text-xs text-slate-500">{own ? 'A merchant is completed when staff submit the form of this project in the Merchant Visit app, under My Project.' : `A merchant is completed when staff submit ${p.work === 'ANY' ? 'any work' : workLabel(p.work)} for the same MID in the Merchant Visit app, from the start date on.`}</p>
        </>
      )}
      {dlg === 'edit' && <ProjectForm project={p} today={page.today} onClose={() => setDlg('')} onSaved={() => done('Project saved')} />}
      {dlg === 'upload' && <UploadDialog project={p} onClose={() => setDlg('')} onSaved={done} />}
      {dlg === 'share' && <ShareDialog page={page} onClose={() => setDlg('')} onSaved={done} />}
      {dlg === 'start' && <ConfirmDialog title="Start project" action={p.no_staff ? 'Share and start' : 'Start'} onClose={() => setDlg('')} run={async () => {
        const r = p.no_staff ? await shareProject(p.id, page.branches.filter((x) => x.no_staff > 0).map((x) => x.id), () => {}) : null;
        await setProjectState(p.id, 'ACTIVE'); done(r ? `Project started, ${n(r.shared)} shared${r.none.length ? `. No field staff at ${r.none.join(', ')}` : ''}` : 'Project started');
      }}
        text={`${n(p.total)} merchants. ${own ? 'Staff see the project and its form in the app now.' : `From now on, submitted work since ${rangeLong(p.start, p.start)} is counted.`}${p.no_branch ? ` ${n(p.no_branch)} still need a branch.` : ''}${p.no_staff ? ` ${n(p.no_staff)} without a staff member are shared evenly in their branch.` : ''} ${own ? 'The start date' : 'The kind of work and the start date'} cannot change after this.`} />}
      {leave && <ConfirmDialog title="Form not saved" action="Leave without saving" onClose={() => setLeave(null)} run={async () => { const run = leave; setLeave(null); setDirty(false); forget(`${at}.form`); run(); }} text="The changes of the form are not saved yet." />}
      {give && <GiveDialog page={page} ids={give.ids} start="staff" from={give.from} near={give.near} onClose={() => setGive(null)} onSaved={(t) => { setGive(null); onChanged(t); }} />}
      {dlg === 'close' && <ConfirmDialog title="Complete project" action="Complete project" onClose={() => setDlg('')} run={async () => { await setProjectState(p.id, 'CLOSED'); done('Project completed'); }} text={`${n(left)} merchants are not completed. The figures stay as they are now. You can open the project again.`} />}
      {dlg === 'open' && <ConfirmDialog title="Open again" action="Open again" onClose={() => setDlg('')} run={async () => { await setProjectState(p.id, 'ACTIVE'); done('Project opened again'); }} text={own ? 'Staff can submit the form again.' : 'Submitted work is counted again, also the work submitted while the project was closed.'} />}
      {dlg === 'remove' && <ConfirmDialog title="Delete project" action="Delete project" onClose={() => setDlg('')} run={async () => { await removeProject(p.id); onRemoved('Project deleted'); }} text={`“${p.name}” and its ${n(p.total)} merchants are taken off this page. The work that staff submitted stays.`} />}
    </div>
  );
};
