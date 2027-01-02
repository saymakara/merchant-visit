/** (31 Dec 2026) The pop-ups of the Project page: new or changed project, upload of the merchants, and giving merchants to someone. */
import React, { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { giveAll, saveProject, shareProject, uploadMerchants, type KpiBasis, type Project, type ProjectPage } from '../../services/projectService';
import { FILE_COLUMNS, WORKS, readMerchantRows, shareOut, type MerchantFile } from '../../utils/projectFile';
import { branchLabel } from '../../utils/resourcePlan';
import { parseCsv } from '../../utils/csv';
import { addDaysYmd } from '../../utils/time';
import { downloadXlsx, type XRow } from '../../utils/xlsx';
import { readXlsxRows } from '../../utils/xlsxRead';
import { BASIS, TYPES, ownForm } from '../../utils/projectForm';
import { BusyLabel, MaterialDialog, btnLight, btnPrimary } from '../MaterialsUi';
import { Instruction } from './Instruction';
import { Seg, field, label } from '../resource/rmUi';

export const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">{children}</p>;
const n = (x: number) => x.toLocaleString('en-US');
export const merchants = (x: number) => `${n(x)} ${x === 1 ? 'merchant' : 'merchants'}`;

/** The Telegram groups of the Merchant Visit app, by category. */
const GROUPS: Array<[string, string]> = [['POS', 'POS Terminal'], ['SB', 'Sound Box'], ['CC', 'Credit Card'], ['VISIT', 'Merchant Visit (KHQR and other)'], ['', 'Do not post']];
const groupOf = (type: string) => (type === 'POS Terminal' ? 'POS' : type === 'Sound Box' ? 'SB' : type === 'Credit Card' ? 'CC' : 'VISIT');

export const ProjectForm: React.FC<{ project?: Project; today: string; onClose: () => void; onSaved: (id: number) => void }> = ({ project, today, onClose, onSaved }) => {
  const [v, setV] = useState({ name: project?.name || '', work: project?.work || 'FORM', start: project?.start || today, end: project?.end || addDaysYmd(today, 30), note: project?.note || '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), started = !!project && project.state !== 'DRAFT', own = ownForm(v);
  const [type, setType] = useState(project?.type && !TYPES.includes(project.type) ? 'Other' : project?.type || ''), [other, setOther] = useState(project?.type && !TYPES.includes(project.type) ? project.type : ''), [by, setBy] = useState<KpiBasis>(project?.kpi_by || 'OUTLET'), [points, setPoints] = useState(String(project?.points || 0)), [tg, setTg] = useState<string | null>(project && ownForm(project) ? project.tg ?? '' : null), group = tg ?? groupOf(type);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    if (v.name.trim().length < 2) { setError('Please write the project name.'); return; }
    if (!v.work) { setError('Please choose the kind of work.'); return; }
    if (own && (type === 'Other' ? other.trim().length < 2 : !type)) { setError(type ? 'Please write the project type.' : 'Please choose the project type.'); return; }
    if (own && !(Number(points || 0) >= 0 && Number(points || 0) <= 1000)) { setError('KPI points must be between 0 and 1,000.'); return; }
    setBusy(true); setError('');
    try { onSaved((await saveProject({ ...(project ? { id: project.id } : {}), ...v, ...(own ? { type: type === 'Other' ? other.trim() : type, kpi_by: by, points: Number(points || 0), tg: group } : {}) })).id); } catch (e: any) { setError(String(e?.message || e)); setBusy(false); }
  };
  return (
    <MaterialDialog open title={project ? 'Edit project' : 'New project'} busy={busy} onClose={onClose} footer={(
      <><button type="button" className={btnLight} disabled={busy} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy} onClick={() => void save()}><BusyLabel busy={busy}>{project ? 'Save changes' : 'Create project'}</BusyLabel></button></>
    )}>
      <div className="flex flex-col gap-4">
        <label className={label}>Project name<input className={field} value={v.name} maxLength={100} onChange={set('name')} placeholder="POS Monthly Maintenance" /></label>
        <div className={label}>Form<Seg id="pjform" name="Form" fill items={[{ id: 'FORM', label: 'My own form' }, { id: 'OLD', label: 'Existing form' }]} value={own ? 'FORM' : 'OLD'} onChange={(x) => { if (!started) setV({ ...v, work: x === 'FORM' ? 'FORM' : own ? '' : v.work }); }} />
          <span className="font-normal text-slate-500">{own ? 'You choose the fields. Answers and photos are saved on this page.' : 'Staff use the usual form of the Merchant Visit app.'}</span></div>
        {own && (
          <>
            <label className={label}>Project type<select className={field} value={type} onChange={(e) => setType(e.target.value)}><option value="">Choose…</option>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}<option value="Other">Other</option></select></label>
            {type === 'Other' && <label className={label}>Name of the type<input className={field} value={other} maxLength={40} onChange={(e) => setOther(e.target.value)} placeholder="Merchant Survey" /></label>}
          </>
        )}
        {!own && <label className={label}>Kind of work<select className={field} value={v.work} disabled={started} onChange={set('work')}><option value="">Choose…</option>{WORKS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select>
          <span className="font-normal text-slate-500">A merchant is completed when staff submit this work for the same MID.</span></label>}
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>Start date<input type="date" className={field} value={v.start} disabled={started} onChange={set('start')} /></label>
          <label className={label}>Deadline<input type="date" className={field} value={v.end} min={v.start} onChange={set('end')} /></label>
        </div>
        {own && (
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>KPI points<input className={field} inputMode="decimal" value={points} maxLength={7} onChange={(e) => setPoints(e.target.value.replace(/[^\d.]/g, ''))} /></label>
            <label className={label}>Points for each<select className={field} value={by} onChange={(e) => setBy(e.target.value as KpiBasis)}>{(Object.keys(BASIS) as KpiBasis[]).map((k) => <option key={k} value={k}>{BASIS[k].label}</option>)}</select></label>
            <span className="col-span-2 -mt-1.5 text-xs text-slate-500">{BASIS[by].text}.{Number(points || 0) ? '' : ' With 0, the project gives no KPI points.'}</span>
          </div>
        )}
        {own && <label className={label}>Post to Telegram group<select className={field} value={group} onChange={(e) => setTg(e.target.value)}>{GROUPS.map(([x, t]) => <option key={x} value={x}>{t}</option>)}</select></label>}
        <label className={label}>Instruction (optional)<textarea className={`${field} min-h-36 leading-relaxed`} value={v.note} maxLength={2000} onChange={set('note')} placeholder={'One step on each line\nVisit the merchant and check the device\nTake one photo of the shop front'} /></label>
        <Instruction note={v.note} className="-mt-1" />
        {error && <Note>{error}</Note>}
      </div>
    </MaterialDialog>
  );
};

const template = () => downloadXlsx('Project_Merchants_Template.xlsx', [
  { name: 'Merchants', rows: [{ s: 2, c: [...FILE_COLUMNS] }, { s: 12, c: ['1', 'Sample Merchant', '000000000000001', 'Street 271', 'Phnom Penh', 'Tuol Kouk', '012345678', '11.5564, 104.9282', '105', 'Example, please replace'] }], widths: [7, 30, 19, 34, 18, 20, 17, 30, 13, 30], freeze: 1 },
  { name: 'How to fill', rows: [{ s: 2, c: ['Column', 'What to write'] }, ...([['MID', 'Required, 15 or 9 digits. Format the column as Text'], ['Merchant Name', 'Required'], ['Google Map', 'First choice to find the branch: a Google Map link, or coordinates such as 11.5564, 104.9282'], ['Branch Code', 'Second choice, used when there is no Google Map, for example 105'], ['Region', 'Third choice: the Khan, for example Tuol Kouk. It is shared evenly between the branches of that Khan'],
    ['Other columns', 'Any other column is kept and shown with the merchant (up to 12)']].map((r): XRow => ({ s: 12, c: r })))], widths: [20, 95] }]);

export const UploadDialog: React.FC<{ project: Project; onClose: () => void; onSaved: (text: string) => void }> = ({ project, onClose, onSaved }) => {
  const [file, setFile] = useState<MerchantFile | null>(null), [name, setName] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(''), [sent, setSent] = useState(0), pick = useRef<HTMLInputElement | null>(null);
  const read = async (f: File) => {
    setError(''); setFile(null); setName(f.name); setSent(0); setBusy('Reading the file…');
    await new Promise((r) => setTimeout(r, 30));
    try {
      if (f.size > 15_000_000) throw new Error('The file is larger than 15 MB.');
      const r = readMerchantRows(/\.xlsx$/i.test(f.name) ? await readXlsxRows(f) : parseCsv(await f.text()));
      if (!r.rows.length && !r.bad.length) throw new Error('The file has no merchants.');
      if (r.rows.length > 60000) throw new Error('A project can have up to 60,000 merchants.');
      setFile(r);
    } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };
  const save = async () => {
    if (!file) return;
    setBusy('Uploading…'); setError('');
    try { const r = await uploadMerchants(project.id, file.rows, setSent); onSaved(`${merchants(r.saved)} added${r.had ? `, ${n(r.had)} already in the project` : ''}`); }
    catch (e: any) { setError(`${String(e?.message || e)} You can upload the same file again: merchants that are already in stay as they are.`); setBusy(''); }
  };
  const problems = () => downloadXlsx('Merchants_to_correct.xlsx', [{ name: 'To correct', rows: [{ s: 2, c: ['Row', 'MID', 'Merchant Name', 'Problem'] }, ...file!.bad.map((b): XRow => ({ s: 12, c: [{ n: b.row, s: 20 }, b.mid, b.name, b.problem] }))], widths: [8, 20, 34, 60], freeze: 1 }]);
  const line = (a: string, b: string) => <li key={a} className="flex justify-between gap-4 px-4 py-2.5 text-sm"><span className="text-slate-600">{a}</span><span className="font-figure text-slate-800 text-right">{b}</span></li>;
  return (
    <MaterialDialog open title="Upload merchants" sub={project.name} busy={!!busy} onClose={onClose} footer={(
      <><button type="button" className={`${btnLight} mr-auto`} onClick={template}><Download className="w-3.5 h-3.5" aria-hidden />Template</button>
        <button type="button" className={btnLight} disabled={!!busy} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={!!busy || !file?.rows.length} onClick={() => void save()}><BusyLabel busy={!!busy}>{file ? `Add ${merchants(file.rows.length)}` : 'Add merchants'}</BusyLabel></button></>
    )}>
      <div className="flex flex-col gap-4">
        <button type="button" disabled={!!busy} onClick={() => pick.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && !busy) void read(f); }}
          className="rounded-2xl border-2 border-dashed border-slate-300 bg-white hover:border-[#2f7fb5] px-4 py-8 text-center cursor-pointer transition-colors"><Upload className="w-6 h-6 mx-auto text-slate-400" aria-hidden /><span className="block mt-2 text-sm font-medium text-slate-700">{name || 'Choose a file'}</span><span className="block text-xs text-slate-500">{busy || 'Excel or CSV, or drop it here'}</span></button>
        <input ref={pick} type="file" accept=".xlsx,.csv" className="hidden" aria-label="Merchant file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
        {busy === 'Uploading…' && file && <div role="progressbar" aria-valuenow={sent} aria-valuemax={file.rows.length} className="flex flex-col gap-1.5"><div className="h-2 rounded-full bg-slate-100 overflow-hidden"><i className="block h-full rounded-full bg-[#2f7fb5] transition-[width] duration-300" style={{ width: `${(sent / file.rows.length) * 100}%` }} /></div><span className="text-xs text-slate-500 font-figure">{n(sent)} of {n(file.rows.length)}</span></div>}
        {error && <Note>{error}</Note>}
        {file && (
          <ul className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100" aria-label="Check of the file">
            {line('Ready to add', n(file.rows.length))}{line('To correct', n(file.bad.length))}{line('With a map position', n(file.withPoint))}
            {file.shortLinks > 0 && line('With a short map link', n(file.shortLinks))}{line('With a branch code', n(file.withBranch))}{file.extras.length > 0 && line('Other columns kept', file.extras.join(', '))}
          </ul>
        )}
        {file && <p className="text-xs text-slate-500">The branch is found from the Google Map, then the Branch Code, then the Khan in Region.{file.shortLinks > 0 ? ' Short map links are opened in the next minutes. Share to staff after that.' : ''}</p>}
        {file && file.bad.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-700">To correct</span><button type="button" className={btnLight} onClick={problems}><Download className="w-3.5 h-3.5" aria-hidden />Download list</button></div>
            <ul className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 max-h-60 overflow-y-auto">{file.bad.slice(0, 100).map((b) => <li key={b.row} className="px-4 py-2.5 text-sm flex gap-3"><span className="text-slate-500 whitespace-nowrap font-figure">Row {b.row}</span><span className="text-slate-700">{b.name && `${b.name}: `}{b.problem}</span></li>)}</ul>
          </div>
        )}
      </div>
    </MaterialDialog>
  );
};

/** Shares every merchant that has a branch and no staff member. */
export const ShareDialog: React.FC<{ page: ProjectPage; onClose: () => void; onSaved: (text: string) => void }> = ({ page, onClose, onSaved }) => {
  const open = page.branches.filter((b) => b.no_staff > 0), total = open.reduce((a, b) => a + b.no_staff, 0), [step, setStep] = useState(-1), [error, setError] = useState('');
  const team = (id: string) => page.field_staff.filter((s) => s.branch_id === id);
  const go = async () => {
    setStep(0); setError('');
    try { const r = await shareProject(page.project.id, open.map((b) => b.id), setStep); onSaved(`${merchants(r.shared)} shared${r.none.length ? `. No field staff at ${r.none.join(', ')}` : ''}`); }
    catch (e: any) { setError(String(e?.message || e)); setStep(-1); }
  };
  return (
    <MaterialDialog open title="Share to staff" sub={`${merchants(total)} without a staff member`} busy={step >= 0} onClose={onClose} footer={(
      <><button type="button" className={btnLight} disabled={step >= 0} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={step >= 0} onClick={() => void go()}><BusyLabel busy={step >= 0}>{step >= 0 ? `Branch ${Math.min(step + 1, open.length)} of ${open.length}` : 'Share evenly'}</BusyLabel></button></>
    )}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">Staff with fewer merchants in all projects get more, so the totals become as even as possible. Managers and Zone-Leads are not included, but you can reassign merchants to them later.</p>
        {error && <Note>{error}</Note>}
        <table className="w-full text-sm rounded-2xl border border-slate-200 bg-white overflow-hidden border-separate border-spacing-0" aria-label="Merchants of each person, all projects">
          <thead><tr className="text-slate-500"><th className="px-4 py-2.5 text-left font-medium">Not completed, all projects</th><th className="px-2 py-2.5 w-16 text-center font-medium">Now</th><th className="px-2 py-2.5 w-20 text-center font-medium">After</th></tr></thead>
          {open.map((b) => {
            const t = team(b.id), after = shareOut(t.map((s) => ({ id: s.id, load: s.load })), b.no_staff);
            return (
              <tbody key={b.id}>
                <tr className="bg-slate-50"><td colSpan={3} className="px-4 py-2 border-t border-slate-200"><span className="flex justify-between gap-4"><span className="font-semibold text-slate-700">{branchLabel(b.name, b.id)}</span><span className={`font-figure ${t.length ? 'text-slate-600' : 'text-[#8a5c0c]'}`}>{merchants(b.no_staff)}{t.length ? '' : ', no field staff'}</span></span></td></tr>
                {t.map((s) => <tr key={s.id}><td className="px-4 py-2 border-t border-slate-100 text-slate-700">{s.name}</td><td className="px-2 py-2 border-t border-slate-100 text-center font-figure text-slate-500">{n(s.load)}</td><td className="px-2 py-2 border-t border-slate-100 text-center font-figure text-slate-800">{n(after.get(s.id) || 0)}</td></tr>)}
              </tbody>
            );
          })}
        </table>
      </div>
    </MaterialDialog>
  );
};

/** from: the staff member who has the merchants now (not offered again). near: this branch is listed first. */
export const GiveDialog: React.FC<{ page: ProjectPage; ids: number[]; start: 'staff' | 'branch'; from?: string; near?: string; onClose: () => void; onSaved: (text: string) => void }> = ({ page, ids, start, from, near, onClose, onSaved }) => {
  const [to, setTo] = useState(start), [staff, setStaff] = useState(''), [branch, setBranch] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [q, setQ] = useState(''), ready = to === 'staff' ? !!staff : !!branch;
  const people = page.people || page.field_staff.map((s) => ({ ...s, role: '' })), names = new Map(page.all_branches.map((b) => [b.id, b.name]));
  const place = (id: string | null) => (!id ? 'No branch' : branchLabel(names.get(id) || (id === '100' ? 'Head Office' : id), id)), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // the person who was chosen stays in the list, whatever is searched
  const found = people.filter((s) => s.id !== from && (s.id === staff || words.every((w) => `${s.name} ${s.id} ${place(s.branch_id)} ${s.role}`.toLowerCase().includes(w))));
  const groups = [...new Set(found.map((s) => s.branch_id))].sort((a, b) => Number(b === near) - Number(a === near) || (a || '').localeCompare(b || ''));
  const save = async () => {
    setBusy(true); setError('');
    try { const k = await giveAll(page.project.id, ids, to === 'staff' ? { staff_id: staff } : { branch_id: branch }); onSaved(`${merchants(k)} ${to === 'staff' ? `given to ${people.find((s) => s.id === staff)?.name || staff}` : 'moved'}`); } catch (e: any) { setError(String(e?.message || e)); setBusy(false); }
  };
  return (
    <MaterialDialog open title={`Reassign ${merchants(ids.length)}`} busy={busy} onClose={onClose} footer={(
      <><button type="button" className={btnLight} disabled={busy} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || !ready} onClick={() => void save()}><BusyLabel busy={busy}>Reassign</BusyLabel></button></>
    )}>
      <div className="flex flex-col gap-4">
        <Seg id="pjgive" name="Reassign to" fill items={[{ id: 'staff', label: 'Staff member' }, { id: 'branch', label: 'Branch' }]} value={to} onChange={setTo} />
        {to === 'staff'
          ? (
            <div className="flex flex-col gap-3">
              <label className={label}>Staff member<input type="search" className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, staff ID or branch" autoComplete="off" /></label>
              <div role="radiogroup" aria-label="Staff member" className="rounded-2xl border border-slate-200 bg-white overflow-y-auto max-h-[calc(100dvh-25rem)] min-h-48">
                {groups.map((b) => (
                  <div key={b || 'none'} role="group" aria-label={place(b)}>
                    <p className="sticky top-0 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600 border-b border-slate-100">{place(b)}</p>
                    {found.filter((s) => s.branch_id === b).map((s) => (
                      <label key={s.id} className={`flex items-center gap-3 px-4 py-2.5 text-sm border-b border-slate-100 cursor-pointer ${s.id === staff ? 'bg-[#e8f2f9]' : 'hover:bg-slate-50'}`}>
                        <input type="radio" name="pjgive-staff" value={s.id} checked={s.id === staff} onChange={() => setStaff(s.id)} className="w-4 h-4 accent-[#2f7fb5] cursor-pointer" />
                        <span className="flex-1 min-w-0"><span className="block text-slate-800">{s.name}</span><span className="block text-xs text-slate-500">{s.id}{s.role && `, ${s.role}`}</span></span>
                        {s.load > 0 && <span className="text-xs text-slate-500 font-figure whitespace-nowrap">{n(s.load)} not completed</span>}
                      </label>
                    ))}
                  </div>
                ))}
                {!found.length && <p className="px-4 py-6 text-sm text-slate-500 text-center">No staff member found.</p>}
              </div>
            </div>
          )
          : <label className={label}>Branch<select className={field} value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">Choose…</option>{page.all_branches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b.name, b.id)}</option>)}</select><span className="font-normal text-slate-500">In another branch, the merchant needs a new staff member.</span></label>}
        <p className="text-xs text-slate-500">Merchants that are already completed stay as they are.</p>
        {error && <Note>{error}</Note>}
      </div>
    </MaterialDialog>
  );
};

export const ConfirmDialog: React.FC<{ title: string; text: string; action: string; onClose: () => void; run: () => Promise<void> }> = ({ title, text, action, onClose, run }) => {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async () => { setBusy(true); setError(''); try { await run(); } catch (e: any) { setError(String(e?.message || e)); setBusy(false); } };
  return (
    <MaterialDialog open title={title} busy={busy} onClose={onClose} footer={(
      <><button type="button" className={btnLight} disabled={busy} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy} onClick={() => void go()}><BusyLabel busy={busy}>{action}</BusyLabel></button></>
    )}><div className="flex flex-col gap-4"><p className="text-sm text-slate-700">{text}</p>{error && <Note>{error}</Note>}</div></MaterialDialog>
  );
};
