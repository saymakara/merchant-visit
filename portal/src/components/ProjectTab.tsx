/** (31 Dec 2026, SQL 103) Project: a list of merchants for one purpose, shared to the branches and their staff; submitted work marks them done. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderKanban, Plus, RefreshCw } from 'lucide-react';
import { fetchProject, fetchProjects, type Project, type ProjectPage } from '../services/projectService';
import type { UserRole } from '../types';
import { seesAllBranches } from '../utils/access';
import { forget, useKept, useKeptScroll } from '../utils/keptView';
import { projectKind } from '../utils/projectForm';
import { StatusTag, WORK, notStarted, projectStatus } from '../utils/projectStatus';
import { rangeLong } from '../utils/reportPeriods';
import { shareRequest, tabDataById } from '../utils/tabData';
import { diffDaysYmd } from '../utils/time';
import { clearOnUserChange } from '../utils/userScopedCache';
import { btnLight, btnPrimary } from './MaterialsUi';
import { ReportStatus } from './ReportStatus';
import { ProjectDetail, percent } from './project/ProjectDetail';
import { ProjectForm } from './project/ProjectDialogs';
import { Empty, card, muted } from './resource/rmUi';

type List = Awaited<ReturnType<typeof fetchProjects>>;
let kept: { list: List; at: number } | null = null;
clearOnUserChange(() => { kept = null; });
const readList = () => shareRequest('projects', fetchProjects);
tabDataById.set('project', () => { if (!kept) void readList().then((list) => { kept = { list, at: Date.now() }; }).catch(() => {}); });
const n = (x: number) => x.toLocaleString('en-US');

export const ProjectTab: React.FC<{ role: UserRole; triggerToast?: (m: string) => void }> = ({ role, triggerToast }) => {
  const allowed = seesAllBranches(role), [state, setState] = useState(kept), [id, setId] = useKept('pj.id', 0), [page, setPage] = useKept<ProjectPage | null>('pj.page', null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [again, setAgain] = useState(0), [add, setAdd] = useState(false), [pageAt, setPageAt] = useKept('pj.pageAt', 0), seq = useRef(0), [status, setStatus] = useKept<Pick>('pj.status', '');
  const load = useCallback(async () => {
    if (!allowed) return;
    const my = ++seq.current; setBusy(true); setError('');
    try {
      if (id) { const x = await fetchProject(id); if (my !== seq.current) return; setPage(x); setPageAt(Date.now()); }
      else { const list = await readList(); if (my !== seq.current) return; kept = { list, at: Date.now() }; setState(kept); }
    } catch (e: any) { if (my === seq.current) setError(String(e?.message || e)); } finally { if (my === seq.current) setBusy(false); }
  }, [allowed, id, setPage, setPageAt]);
  useEffect(() => { void load(); }, [load]);
  useKeptScroll(id ? `pj.${id}.scroll` : 'pj.scroll');
  /** A project opened from the list starts at its top; coming back from another page it is as it was left. */
  const open = (x: number) => { forget(`pj.${x}.`); setPage(null); setId(x); };
  const changed = (text: string) => { triggerToast?.(text); setAgain((k) => k + 1); void load(); };
  const list = state?.list, shown = id ? page : list;

  if (!allowed) return <div className={`${card} rounded-2xl`}><Empty title="Project" text="Only Admin HQ and Super Admin can open this page." /></div>;
  return (
    <div className="flex flex-col gap-4">
      <div className={id ? 'contents' : 'rounded-3xl p-4 sm:p-5 border bg-white border-slate-200/80 shadow-[0_1px_10px_rgba(15,23,42,0.025)] flex flex-col gap-4'} data-hero-backdrop={id ? undefined : 'project'}>
        <header className="flex flex-wrap items-center gap-2.5" aria-label="Project header">
          <h1 className="mr-auto text-2xl sm:text-[28px] font-medium tracking-tight leading-tight flex items-center gap-3 text-[#002f49]"><FolderKanban className="w-7 h-7 shrink-0" aria-hidden />Project</h1>
          {!id && list?.can_edit && <button type="button" className={btnPrimary} onClick={() => setAdd(true)}><Plus className="w-4 h-4" aria-hidden />New project</button>}
          <button type="button" disabled={busy} onClick={() => { setAgain((k) => k + 1); void load(); }} className={btnLight}><RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden />{busy ? 'Loading…' : 'Refresh'}</button>
        </header>
        <ReportStatus busy={busy} at={(id ? pageAt : state?.at) || null} sameView muted={muted} />
        {!id && !!list?.projects.length && <StatusCards projects={list.projects} status={status} setStatus={setStatus} />}
      </div>
      {error && shown && <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-4 py-3 text-sm">The newest figures could not be read: {error}</p>}
      {!shown ? (
        <section className={`${card} !rounded-3xl`}>{error ? <Empty title="The page could not be read" text={error}><span className="mt-2 flex gap-4"><button type="button" className="text-sm font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => void load()}>Try again</button>{id > 0 && <button type="button" className="text-sm font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => setId(0)}>All projects</button>}</span></Empty>
          : <div className="p-7 flex flex-col gap-4" aria-label="Loading"><div className="skeleton h-8 w-48 rounded-xl" /><div className="skeleton h-3.5 rounded-full" /><div className="skeleton h-40 rounded-2xl" /></div>}</section>
      ) : id && page ? <ProjectDetail key={id} page={page} again={again} onBack={() => setId(0)} onChanged={changed} onRemoved={(t) => { triggerToast?.(t); setId(0); }} triggerToast={triggerToast} />
        : list && (list.projects.length ? <ProjectList list={list} status={status} onOpen={open} />
          : <section className={`${card} !rounded-3xl`}><Empty title="No projects yet" text={list.can_edit ? 'Create the first one, then upload its merchants.' : 'Projects made by Admin HQ show here.'}>{list.can_edit && <button type="button" className={`${btnPrimary} mt-2`} onClick={() => setAdd(true)}><Plus className="w-4 h-4" aria-hidden />New project</button>}</Empty></section>)}
      {add && list && <ProjectForm today={list.today} onClose={() => setAdd(false)} onSaved={(x) => { setAdd(false); triggerToast?.('Project created'); open(x); }} />}
    </div>
  );
};

const PARTS = ['DONE', 'PROGRESS', 'HOLD', 'NEW'] as const;
const SHADE = { DONE: WORK.DONE.dot, PROGRESS: WORK.PROGRESS.dot, HOLD: WORK.HOLD.dot, NEW: '#dfe6ed' };
/** The merchants of a project by status, in one bar. */
const Parts: React.FC<{ p: Project }> = ({ p }) => {
  const v = { DONE: p.done, PROGRESS: p.progress || 0, HOLD: p.hold || 0, NEW: p.total ? notStarted(p) : 1 };
  return <span className="flex gap-0.5 h-2 w-full rounded-full overflow-hidden" aria-hidden>{PARTS.filter((k) => v[k] > 0).map((k) => <i key={k} className="h-full min-w-1" style={{ flex: v[k], background: SHADE[k] }} />)}</span>;
};

type Pick = '' | 'PROGRESS' | 'NEW' | 'DONE';
/** The number of projects by status. A click on a card shows only its projects below. */
const StatusCards: React.FC<{ projects: Project[]; status: Pick; setStatus: (s: Pick) => void }> = ({ projects, status, setStatus }) => (
  <div role="tablist" aria-label="Status" className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
    {(['', 'PROGRESS', 'NEW', 'DONE'] as const).map((s) => {
      const on = status === s;
      return (
        <button key={s} type="button" role="tab" aria-selected={on} onClick={() => setStatus(s)} className={`border rounded-[18px] px-4 py-3.5 flex flex-col gap-2 min-w-0 text-left transition-colors cursor-pointer ${on ? 'bg-[#eef5fa] border-[#155484]/45' : 'bg-[#f8f9fb] border-slate-200/55 hover:bg-white hover:border-[#155484]/35'}`}>
          <span className="flex items-center gap-2 text-sm font-medium text-slate-600">{s && <i className="w-2 h-2 rounded-full shrink-0" style={{ background: WORK[s].dot }} aria-hidden />}{s ? WORK[s].label : 'All projects'}</span> <span className="font-figure text-[28px] leading-none font-semibold tracking-tight text-[#002f49]">{n(s ? projects.filter((p) => projectStatus(p) === s).length : projects.length)}</span>
        </button>
      );
    })}
  </div>
);

const ProjectList: React.FC<{ list: List; status: Pick; onOpen: (id: number) => void }> = ({ list, status, onOpen }) => {
  const shown = status ? list.projects.filter((p) => projectStatus(p) === status) : list.projects;
  return shown.length ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{shown.map((p) => <ProjectCard key={p.id} p={p} today={list.today} onOpen={() => onOpen(p.id)} />)}</div>
    : <section className={`${card} !rounded-2xl`}><Empty title={`No project is ${WORK[status || 'NEW'].label}`} text="Choose another status." /></section>;
};

const ProjectCard: React.FC<{ p: Project; today: string; onOpen: () => void }> = ({ p, today, onOpen }) => {
  const d = diffDaysYmd(today, p.end), soon = diffDaysYmd(today, p.start), st = projectStatus(p), days = (x: number) => `${x} ${x === 1 ? 'day' : 'days'}`;
  const when = st === 'DONE' ? '' : d < 0 ? `${days(-d)} after the deadline` : soon > 0 ? `Starts in ${days(soon)}` : d === 0 ? 'Last day' : `${days(d)} left`;
  return (
    <button type="button" onClick={onOpen} className={`${card} !rounded-2xl p-5 flex flex-col gap-3.5 text-left cursor-pointer active:scale-[0.99] hover:!border-[#2f7fb5]/50 transition`}>
      <span className="w-full"><span className="flex items-start justify-between gap-3"><span className="min-w-0 text-base font-semibold">{p.name}</span><span className="shrink-0"><StatusTag s={st} /></span></span><span className="block mt-0.5 text-sm text-slate-600">{projectKind(p)}, {rangeLong(p.start, p.end)}</span></span>
      <span className="w-full flex items-baseline justify-between gap-3"><span className="font-figure text-[32px] leading-none font-semibold tracking-tight">{percent(p.done, p.total)}%</span><span className="text-sm text-slate-600 font-figure">{p.total ? `${n(p.done)} of ${n(p.total)} completed` : 'No merchants yet'}</span></span>
      <Parts p={p} />
      <span className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-slate-500 w-full"><span>{p.staff ? `${n(p.staff)} staff` : ''}{p.state !== 'CLOSED' && !!p.hold && <span className="text-[#8a5c0c]">{p.staff ? ', ' : ''}{n(p.hold)} on Hold & Delay</span>}</span><span className={st !== 'DONE' && d <= 3 ? 'text-[#8a5c0c]' : ''}>{when}</span></span>
      {p.state !== 'CLOSED' && (p.no_branch > 0 || p.no_staff > 0) && <span className="text-xs text-[#8a5c0c]">{[p.no_branch && `${n(p.no_branch)} need a branch`, p.no_staff && `${n(p.no_staff)} without a staff member`].filter(Boolean).join(', ')}</span>}
    </button>
  );
};
