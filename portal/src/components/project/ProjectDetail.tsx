/** (31 Dec 2026) One project: its figures and one table of its merchants. */
import React, { useState } from 'react';
import { ArrowLeft, Pencil, Play, Share2, Upload } from 'lucide-react';
import { removeProject, setProjectState, shareProject, type ProjectPage, type TaskFilter } from '../../services/projectService';
import { forget, useKept } from '../../utils/keptView';
import { workLabel } from '../../utils/projectFile';
import { BASIS, ownForm, projectKind } from '../../utils/projectForm';
import { rangeLong } from '../../utils/reportPeriods';
import { REASONS, StatusTag, WORK, notStarted, projectStatus } from '../../utils/projectStatus';
import { daysBetween, restDay } from '../../utils/resourcePlan';
import { btnLight, btnPrimary } from '../MaterialsUi';
import { Empty, Figure, Seg, card } from '../resource/rmUi';
import { FormBuilder } from './FormBuilder';
import { Instruction } from './Instruction';
import { StatusDonut } from './StatusDonut';
import { MerchantList } from './MerchantList';
import { ConfirmDialog, ProjectForm, ShareDialog, UploadDialog } from './ProjectDialogs';

type View = 'merchants' | 'form';
const n = (x: number) => x.toLocaleString('en-US');
export const percent = (done: number, total: number) => (total ? (done >= total ? 100 : Math.min(99, Math.round((done / total) * 100))) : 0);
export const Bar: React.FC<{ done: number; total: number }> = ({ done, total }) => <span className="block h-2 rounded-full bg-slate-100 overflow-hidden" aria-hidden><i className="block h-full rounded-full bg-[#2f7fb5]" style={{ width: `${done ? Math.max(2, percent(done, total)) : 0}%` }} /></span>;
const NONE: TaskFilter = { q: '', branch: '', staff: '', status: '' };

export const ProjectDetail: React.FC<{ page: ProjectPage; again: number; onBack: () => void; onChanged: (text: string) => void; onRemoved: (text: string) => void; triggerToast?: (m: string) => void }> = ({ page, again, onBack, onChanged, onRemoved, triggerToast }) => {
  const p = page.project, own = ownForm(p), noForm = own && !p.form?.length, at = `pj.${p.id}`, [view, setView] = useKept<View>(`${at}.view`, noForm ? 'form' : 'merchants'), [dirty, setDirty] = useState(false), [leave, setLeave] = useState<(() => void) | null>(null), [filter, setFilter] = useKept<TaskFilter>(`${at}.filter`, NONE), [dlg, setDlg] = useState<'' | 'edit' | 'upload' | 'share' | 'start' | 'close' | 'open' | 'remove'>('');
  /** The form that is not saved yet is not lost by a tap on something else. */
  const go = (run: () => void) => { if (dirty) setLeave(() => run); else run(); };
  const show = (f: Partial<TaskFilter>) => go(() => { setFilter({ ...NONE, ...f }); setView('merchants'); });
  const done = (text: string) => { setDlg(''); onChanged(text); };
  const left = p.total - p.done, first = page.today > p.start ? page.today : p.start, days = daysBetween(first, p.end).filter((d) => !restDay(d)).length;
  const editable = page.can_edit && p.state !== 'CLOSED';
  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4`} aria-label="Project">
        <button type="button" onClick={() => go(onBack)} className="self-start inline-flex items-center gap-1.5 text-sm text-[#23618b] hover:underline cursor-pointer"><ArrowLeft className="w-4 h-4" aria-hidden />All projects</button>
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-xl font-semibold flex flex-wrap items-center gap-2.5">{p.name}<StatusTag s={projectStatus(p)} /></h2>
            <p className="mt-1 text-sm text-slate-600">{projectKind(p)}, {rangeLong(p.start, p.end)}{own && p.points ? `, ${n(p.points)} KPI ${p.points === 1 ? 'point' : 'points'} for each ${BASIS[p.kpi_by || 'OUTLET'].label.toLowerCase()}` : ''}</p>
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
        {(p.note || p.total > 0) && <div className={`grid gap-4 ${p.note && p.total > 0 ? 'lg:grid-cols-[minmax(0,1fr)_21rem]' : p.note ? '' : 'max-w-[21rem]'}`}>{p.note && <Instruction note={p.note} />}{p.total > 0 && <StatusDonut project={p} onPick={(s) => show({ status: s })} />}</div>}
        {editable && !!p.links && <p role="status" className="rounded-xl bg-[#eef5fa] text-[#23618b] px-4 py-2.5 text-sm">{p.links === 1 ? '1 Google Map link is' : `${n(p.links)} Google Map links are`} being opened to find the branch. Please share to staff after that.</p>}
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
          <section className={`${card} !rounded-2xl overflow-clip`} aria-label="Merchants of the project">
            {own && <div className="p-4 pb-0"><Seg id="pjview" name="View" items={[{ id: 'merchants', label: 'Merchants' }, { id: 'form', label: 'Form' }]} value={view} onChange={(x) => go(() => setView(x))} /></div>}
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
      {dlg === 'close' && <ConfirmDialog title="Complete project" action="Complete project" onClose={() => setDlg('')} run={async () => { await setProjectState(p.id, 'CLOSED'); done('Project completed'); }} text={`${n(left)} merchants are not completed. The figures stay as they are now. You can open the project again.`} />}
      {dlg === 'open' && <ConfirmDialog title="Open again" action="Open again" onClose={() => setDlg('')} run={async () => { await setProjectState(p.id, 'ACTIVE'); done('Project opened again'); }} text={own ? 'Staff can submit the form again.' : 'Submitted work is counted again, also the work submitted while the project was closed.'} />}
      {dlg === 'remove' && <ConfirmDialog title="Delete project" action="Delete project" onClose={() => setDlg('')} run={async () => { await removeProject(p.id); onRemoved('Project deleted'); }} text={`“${p.name}” and its ${n(p.total)} merchants are taken off this page. The work that staff submitted stays.`} />}
    </div>
  );
};
