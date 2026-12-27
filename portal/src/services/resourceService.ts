/**
 * (27 Dec 2026, SQL 82) Resource Management: leave, late and leave early recorded by Admin HQ, together with the booth and
 * market teams and the finished tasks of each person. The rules (who is at the branch, workload, advice) are in utils/resourcePlan.ts.
 */
import { supabase } from '../lib/supabase';
import { PERF_SECTIONS } from './reportsService';

export type LeaveKind = 'ANNUAL' | 'SICK' | 'LATE' | 'EARLY';
export type LeavePart = 'FULL' | 'AM' | 'PM';
export interface LeaveRow {
  id: number; staff_id: string; staff_name: string; kind: LeaveKind; start: string; end: string; part: LeavePart; time: string | null;
  approved_by: string; note: string; by: string | null; at: string;
}
export interface RmStaff { id: string; name: string; branch_id: string | null; supervisor: string | null; no_user: boolean }
export interface RmBranch { id: string; name: string; lat: number | null; lng: number | null }
export interface RmLine { kind: 'booth' | 'market'; id: number; name: string; start: string; end: string; hours: string; place: string; staff_ids: string[] }
export interface RmLimits { busy: number; free: number; min_staff: number; updated_by?: string | null; updated_at?: string | null }
export interface RmPage {
  today: string; from: string; to: string; can_edit: boolean; limits: RmLimits; branches: RmBranch[]; staff: RmStaff[]; leave: LeaveRow[]; lines: RmLine[];
  /** one person on one day that differs from the line (approved change requests) */
  changes: Array<{ kind: 'booth' | 'market'; id: number; staff_id: string; day: string; on: boolean }>;
  people: Array<{ id: string; name: string; branch_id: string }>;
}
/** days: [staff id, day, tasks]; tasks: [staff id, task, tasks]. age in seconds. */
export interface RmWork { age: number; days: Array<[string, string, number]>; tasks: Array<[string, string, number]> }

export interface LeaveInput {
  id?: number; staff_ids?: string[]; kind: LeaveKind; start_date: string; end_date: string; part: LeavePart; at_time: string; approved_by: string; note: string;
}
export type LeaveImportRow = Omit<LeaveInput, 'id' | 'staff_ids'> & { row: number; staff_id: string };

const NOT_READY = 'The database part of Resource Management is not installed yet (SQL 82).';
async function call<T>(fn: string, p: object): Promise<T> {
  if (!supabase) throw new Error('The portal is not connected to the database.');
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) {
    const msg = String(error.message || error);
    throw new Error(error.code === 'PGRST202' || error.code === '42883' ? NOT_READY : msg.replace(/^INPUT:\s*/, ''));
  }
  return data as T;
}

export const fetchRmPage = (range?: { from: string; to: string }) => call<RmPage>('rm_page', range || {});
export const fetchRmWork = (from: string, to: string, fresh = false) => call<RmWork>('rm_work', { from, to, fresh });
export const saveLeave = (l: LeaveInput) => call<{ ids: number[]; saved: number }>('rm_leave_save', l);
export const importLeave = (rows: LeaveImportRow[]) =>
  call<{ saved: number; errors: Array<{ row: number; staff_id: string; message: string }> }>('rm_leave_import', { rows });
export const removeLeave = (id: number) => call<{ id: number }>('rm_leave_remove', { id });
export const savePerson = (x: { staff_id: string; name?: string; branch_id?: string; active?: boolean }) => call<{ staff_id: string }>('rm_person_save', x);
export const saveLimits = (l: { busy: number; free: number; min_staff: number }) => call<RmLimits>('rm_limits_save', l);

/** The names of the Performance Report; the two that exist for POS and Sound Box say which one it is. */
const TASK_LABEL = new Map<string, string>([...PERF_SECTIONS.flatMap((s) => s.lines.map((l) => [l.k as string, l.label] as [string, string])),
  ['posRet', 'POS Return & Terminate'], ['sbRet', 'Sound Box Return & Terminate'], ['posBat', 'POS Battery Replacements'], ['posOff', 'POS Offline Counts']]);
export const taskLabel = (k: string) => (k.startsWith('mv:') ? k.slice(3) : TASK_LABEL.get(k) || k);
