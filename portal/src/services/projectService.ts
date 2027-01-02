/** (31 Dec 2026, SQL 103) Project page: a list of merchants for one purpose, shared to the branches and their staff. */
import { supabase } from '../lib/supabase';

export type FieldKind = 'merchant' | 'name' | 'mid' | 'branch' | 'phone' | 'place' | 'address' | 'tid' | 'sn' | 'photo' | 'gps' | 'sign' | 'when' | 'check' | 'yesno' | 'one' | 'many' | 'rate' | 'num' | 'date' | 'text';
export interface FormField { id: string; t: FieldKind; label: string; req: boolean; /** kept with its answers, not asked any more */ hide?: boolean; items?: string[]; max?: number; /** (SQL 134) checklist: own answers in place of OK, Not OK, N/A. note: staff must write a remark, and it counts as a problem */ answers?: CheckAnswer[]; /** (SQL 136) yesno, one, many, rate: staff who choose one of these answers must write the reason, saved as `<id>_note`; it counts as a problem */ notes?: string[]; /** merchant: staff can scan the KHQR of the shop */ scan?: boolean }
export interface CheckAnswer { t: string; note?: boolean }
export type KpiBasis = 'OUTLET' | 'TERMINAL' | 'VISIT';
/** (SQL 135) of a merchant: Not yet started, In-Progress, Hold & Delay, Completed */
export type WorkStatus = 'NEW' | 'PROGRESS' | 'HOLD' | 'DONE';
export interface Hold { reason: string; note: string; at: string; by: string }
export type ProjectState = 'DRAFT' | 'ACTIVE' | 'CLOSED';
export interface Project {
  id: number; name: string; work: string; start: string; end: string; note: string; /** (SQL 138) the Telegram group of its submissions, '' = none */ tg?: string; /** short map links that are still being opened */ links?: number; state: ProjectState; by: string; at: string; synced_at: string | null;
  /** (SQL 133) work 'FORM': the project has its own form, type = what it is about */ type?: string | null; form?: FormField[] | null; kpi_by?: KpiBasis | null; points?: number; answers?: number;
  total: number; done: number; progress?: number; hold?: number; /** done after the deadline */ late: number; no_branch: number; no_staff: number; staff: number;
}
export interface ProjectBranch { id: string; name: string; total: number; done: number; progress?: number; hold?: number; no_staff: number; lead: string }
export interface ProjectStaff { id: string; name: string; branch_id: string | null; total: number; done: number; progress?: number; hold?: number; last: string | null; /** not done in all projects that are not closed */ load: number }
export interface ProjectPage {
  can_edit: boolean; today: string; project: Project; /** how the branches were found */ from: Partial<Record<'FILE' | 'MID' | 'MAP' | 'PLACE' | 'HAND' | 'KHAN' | 'STAFF' | 'NONE', number>>;
  /** merchants on hold for each reason */ holds?: Record<string, number>; branches: ProjectBranch[]; staff: ProjectStaff[]; days: Array<[string, number]>; all_branches: Array<{ id: string; name: string }>; /** everyone in the staff list, also Zone-Leads and managers (SQL 132) */ people?: Array<{ id: string; name: string; branch_id: string | null; role: string; load: number }>; field_staff: Array<{ id: string; name: string; branch_id: string; load: number }>;
}
export interface ProjectTask {
  id: number; row: number | null; mid: string; name: string; phone: string; place: string; /** the Khan */ region?: string; /** as written in the file */ branch_in?: string; address: string; map: string; remark: string; extra: Record<string, string>;
  branch_id: string | null; branch: string; from: string | null; staff_id: string | null; staff: string; done_at: string | null; done_by: string; st?: WorkStatus; hold?: Hold | null;
}
export type TaskStatus = '' | WorkStatus | 'OPEN' | 'NOBRANCH' | 'NOSTAFF' | 'PROBLEM';
export interface TaskFilter { q: string; branch: string; staff: string; status: TaskStatus; /** of Hold & Delay */ reason?: string }
export interface MerchantRow { row: number; mid: string; name: string; phone: string; place: string; region: string; address: string; map: string; remark: string; branch: string; extra: Record<string, string> }
export interface ProjectInput { id?: number; name: string; work: string; start: string; end: string; note: string; tg?: string; type?: string; kpi_by?: KpiBasis; points?: number }
/** One merchant with a submission (a merchant with several visits has a line for each), or without one. */
export interface ProjectAnswer { id: number; row: number | null; mid: string; name: string; place: string; address: string; /** of the uploaded list (SQL 137); empty for a Viewer */ phone?: string; region?: string; branch_in?: string; map?: string; remark?: string; extra?: Record<string, string>; from?: string | null; /** the Telegram post: its photos are there */ post?: string | null; edited_at?: string | null; edited_by?: string | null; branch_id: string | null; branch: string; staff_id: string | null; staff: string; answer: number | null; at: string | null; problem: boolean | null; st?: WorkStatus; hold?: Hold | null; a: Record<string, unknown> | null }
export type AnswerStatus = '' | WorkStatus | 'PROBLEM';
export interface AnswerFilter { q: string; branch: string; staff: string; status: AnswerStatus }
export type AnswerSummary = Record<string, { n: number; c?: Record<string, number>; i?: Record<string, Record<string, number>>; avg?: number; min?: number; max?: number }>;

async function call<T>(fn: string, p: object): Promise<T> {
  if (!supabase) throw new Error('The portal is not connected to the database.');
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) throw new Error(error.code === 'PGRST202' || error.code === '42883' ? 'The database part of Project is not installed yet (SQL 103).' : String(error.message || error).replace(/^INPUT:\s*/, ''));
  return data as T;
}
export const fetchProjects = () => call<{ can_edit: boolean; today: string; projects: Project[] }>('pj_list', {});
export const fetchProject = (id: number) => call<ProjectPage>('pj_page', { id });
export const fetchTasks = (id: number, f: TaskFilter, from: number, size: number) => call<{ total: number; rows: ProjectTask[] }>('pj_tasks', { id, ...f, from, size });
export const saveProject = (x: ProjectInput) => call<{ id: number }>('pj_save', x);
export const setProjectState = (id: number, state: 'ACTIVE' | 'CLOSED') => call<{ id: number }>('pj_state', { id, state });
export const removeProject = (id: number) => call<{ id: number }>('pj_remove', { id });
export const giveTasks = (id: number, ids: number[], to: { staff_id: string } | { branch_id: string }) => call<{ changed: number }>('pj_set', { id, ids, ...to });
/** Any number of merchants, 1,000 at a time. */
export async function giveAll(id: number, ids: number[], to: { staff_id: string } | { branch_id: string }): Promise<number> {
  let changed = 0;
  for (let i = 0; i < ids.length; i += 1000) changed += (await giveTasks(id, ids.slice(i, i + 1000), to)).changed;
  return changed;
}

/** In batches of 1,000. A batch sent twice does no harm: a MID that is already in the project stays as it is. */
export async function uploadMerchants(id: number, rows: MerchantRow[], step: (sent: number) => void): Promise<{ saved: number; had: number }> {
  const out = { saved: 0, had: 0 };
  for (let i = 0; i < rows.length; i += 1000) {
    const r = await call<{ saved: number; had: number }>('pj_upload', { id, rows: rows.slice(i, i + 1000), ...(i + 1000 >= rows.length ? { last: true } : {}) });
    out.saved += r.saved; out.had += r.had; step(Math.min(rows.length, i + 1000));
  }
  return out;
}
/** One branch at a time. none: branches without field staff. */
export async function shareProject(id: number, branchIds: string[], step: (done: number) => void): Promise<{ shared: number; none: string[] }> {
  const out = { shared: 0, none: [] as string[] };
  for (const [i, branch_id] of branchIds.entries()) {
    const r = await call<{ shared: number; none: string[] }>('pj_share', { id, branch_id });
    out.shared += r.shared; out.none.push(...r.none); step(i + 1);
  }
  return out;
}
export async function fetchAllTasks(id: number, f: TaskFilter): Promise<ProjectTask[]> {
  const out: ProjectTask[] = [];
  for (;;) {
    const r = await fetchTasks(id, f, out.length, 2500);
    out.push(...r.rows);
    if (!r.rows.length || out.length >= r.total) return out;
  }
}
/* -------- (SQL 133) the own form of a project -------- */
export const saveForm = (id: number, form: FormField[]) => call<{ id: number }>('pj_form', { id, form });
export const fetchAnswers = (id: number, f: AnswerFilter, from: number, size: number) => call<{ total: number; rows: ProjectAnswer[] }>('pj_answers', { id, ...f, from, size });
export const fetchSummary = (id: number) => call<AnswerSummary>('pj_summary', { id });
/** (SQL 138) Only the answers that changed. */
export const editAnswer = (id: number, answer: number, answers: Record<string, unknown>) => call<{ ok: boolean }>('pj_edit', { id, answer, answers });
export const takeBack = (id: number, answer: number) => call<{ id: number }>('pj_reopen', { id, answer });
export async function fetchAllAnswers(id: number, f: AnswerFilter): Promise<ProjectAnswer[]> {
  const out: ProjectAnswer[] = [];
  for (;;) {
    const r = await fetchAnswers(id, f, out.length, 1000);
    out.push(...r.rows);
    if (!r.rows.length || out.length >= r.total) return out;
  }
}
/** The photos are private: each address opens for 10 minutes. */
export async function photoUrls(paths: string[]): Promise<string[]> {
  if (!supabase) throw new Error('The portal is not connected to the database.');
  const { data, error } = await supabase.storage.from('project-photos').createSignedUrls(paths, 600);
  if (error) throw new Error(error.message);
  return data.map((x) => x.signedUrl || '');
}
