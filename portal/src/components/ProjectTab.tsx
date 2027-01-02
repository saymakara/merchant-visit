/** (31 Dec 2026, SQL 103) Project: a list of merchants for one purpose, shared to the branches and their staff; submitted work marks them done. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderKanban, Plus, RefreshCw } from 'lucide-react';
import { fetchProject, fetchProjects, type Project, type ProjectPage } from '../services/projectService';
import type { UserRole } from '../types';
import { seesAllBranches } from '../utils/access';
import { projectKind } from '../utils/projectForm';
import { StatusTag, projectStatus } from '../utils/projectStatus';
import { rangeLong } from '../utils/reportPeriods';
import { shareRequest, tabDataById } from '../utils/tabData';
import { diffDaysYmd } from '../utils/time';
import { btnPrimary } from './MaterialsUi';
import { ReportStatus } from './ReportStatus';
import { Bar, ProjectDetail, percent } from './project/ProjectDetail';
import { ProjectForm } from './project/ProjectDialogs';
import { Empty, card, muted } from './resource/rmUi';

type List = Awaited<ReturnType<typeof fetchProjects>>;
let kept: { list: List; at: number } | null = null;
const readList = () => shareRequest('projects', fetchProjects);
tabDataById.set('project', () => { if (!kept) void readList().then((list) => { kept = { list, at: Date.now() }; }).catch(() => {}); });
const n = (x: number) => x.toLocaleString('en-US');

export const ProjectTab: React.FC<{ role: UserRole; triggerToast?: (m: string) => void }> = ({ role, triggerToast }) => {
  const allowed = seesAllBranches(role), [state, setState] = useState(kept), [id, setId] = useState(0), [page, setPage] = useState<ProjectPage | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [again, setAgain] = useState(0), [add, setAdd] = useState(false), [pageAt, setPageAt] = useState(0), seq = useRef(0);
  const load = useCallback(async () => {
    if (!allowed) return;
    const my = ++seq.current; setBusy(true); setError('');
    try {
      if (id) { const x = await fetchProject(id); if (my !== seq.current) return; setPage(x); setPageAt(Date.now()); }
      else { const list = await readList(); if (my !== seq.current) return; kept = { list, at: Date.now() }; setState(kept); }
    } catch (e: any) { if (my === seq.current) setError(String(e?.message || e)); } finally { if (my === seq.current) setBusy(false); }
  }, [allowed, id]);
  useEffect(() => { void load(); }, [load]);
  const open = (x: number) => { setPage(null); setId(x); window.scrollTo({ top: 0 }); };
  const changed = (text: string) => { triggerToast?.(text); setAgain((k) => k + 1); void load(); };
  const list = state?.list, shown = id ? page : list;

  if (!allowed) return <div className={`${card} rounded-2xl`}><Empty title="Project" text="Only Admin HQ and Super Admin can open this page." /></div>;
  return (
    <div className="flex flex-col gap-4">
      <section className="relative overflow-hidden rounded-3xl p-6 sm:p-8 border shadow-sm bg-slate-100 border-slate-200/90 text-slate-900" aria-label="Project header">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-medium tracking-tight flex items-center gap-3 leading-tight"><FolderKanban className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 text-[#002F4A]" aria-hidden /><span>Project</span></h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-600">Upload a list of merchants, share it to the branches and staff, and follow the progress.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!id && list?.can_edit && <button type="button" className={btnPrimary} onClick={() => setAdd(true)}><Plus className="w-4 h-4" aria-hidden />New project</button>}
            <button type="button" disabled={busy} onClick={() => { setAgain((k) => k + 1); void load(); }} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm border shadow-2xs cursor-pointer bg-white hover:bg-slate-50 text-slate-700 border-slate-200 disabled:opacity-60"><RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden />{busy ? 'Loading…' : 'Refresh'}</button>
          </div>
        </div>
      </section>
      <ReportStatus busy={busy} at={(id ? pageAt : state?.at) || null} sameView muted={muted} />
      {error && shown && <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-3 text-sm">The newest figures could not be read: {error}</p>}
      {!shown ? (
        <section className={`${card} !rounded-3xl`}>{error ? <Empty title="The page could not be read" text={error}><span className="mt-2 flex gap-4"><button type="button" className="text-sm font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => void load()}>Try again</button>{id > 0 && <button type="button" className="text-sm font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => setId(0)}>All projects</button>}</span></Empty>
          : <div className="p-7 flex flex-col gap-4" aria-label="Loading"><div className="skeleton h-8 w-48 rounded-xl" /><div className="skeleton h-3.5 rounded-full" /><div className="skeleton h-40 rounded-2xl" /></div>}</section>
      ) : id && page ? <ProjectDetail key={id} page={page} again={again} onBack={() => setId(0)} onChanged={changed} onRemoved={(t) => { triggerToast?.(t); setId(0); }} triggerToast={triggerToast} />
        : list && (list.projects.length ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{list.projects.map((p) => <ProjectCard key={p.id} p={p} today={list.today} onOpen={() => open(p.id)} />)}</div>
          : <section className={`${card} !rounded-3xl`}><Empty title="No projects yet" text={list.can_edit ? 'Create the first one, then upload its merchants.' : 'Projects made by Admin HQ show here.'}>{list.can_edit && <button type="button" className={`${btnPrimary} mt-2`} onClick={() => setAdd(true)}><Plus className="w-4 h-4" aria-hidden />New project</button>}</Empty></section>)}
      {add && list && <ProjectForm today={list.today} onClose={() => setAdd(false)} onSaved={(x) => { setAdd(false); triggerToast?.('Project created'); open(x); }} />}
    </div>
  );
};

const ProjectCard: React.FC<{ p: Project; today: string; onOpen: () => void }> = ({ p, today, onOpen }) => {
  const d = diffDaysYmd(today, p.end), when = projectStatus(p) === 'DONE' ? '' : d < 0 ? `${-d} ${d === -1 ? 'day' : 'days'} after the deadline` : d === 0 ? 'Last day' : `${d} ${d === 1 ? 'day' : 'days'} left`;
  return (
    <button type="button" onClick={onOpen} className={`${card} !rounded-2xl p-5 flex flex-col gap-4 text-left cursor-pointer active:scale-[0.99] hover:!border-[#2f7fb5]/50 transition`}>
      <span className="flex items-start justify-between gap-3 w-full"><span className="min-w-0"><span className="block text-base font-semibold">{p.name}</span><span className="block mt-0.5 text-sm text-slate-600">{projectKind(p)}</span></span><span className="shrink-0"><StatusTag s={projectStatus(p)} /></span></span>
      <span className="w-full flex flex-col gap-2"><span className="flex items-baseline justify-between gap-3"><span className="text-sm text-slate-600 font-figure">{p.total ? `${n(p.done)} of ${n(p.total)} completed` : 'No merchants yet'}</span><span className="font-figure text-xl font-semibold">{percent(p.done, p.total)}%</span></span><Bar done={p.done} total={p.total} /></span>
      <span className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-slate-500 w-full"><span>{rangeLong(p.start, p.end)}</span><span className={d < 0 ? 'text-[#8a5c0c]' : ''}>{when}</span></span>
      {p.state !== 'CLOSED' && (!!p.hold || p.no_branch > 0 || p.no_staff > 0) && <span className="text-xs text-[#8a5c0c]">{[p.hold && `${n(p.hold)} on Hold & Delay`, p.no_branch && `${n(p.no_branch)} need a branch`, p.no_staff && `${n(p.no_staff)} without a staff member`].filter(Boolean).join(', ')}</span>}
    </button>
  );
};
