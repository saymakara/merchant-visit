/**
 * (27 Dec 2026, SQL 82) Resource Management: leave, late and leave early recorded by Admin HQ, together with the booth and
 * market teams and the KPI points of each person. The rules (who is at the branch, workload, advice) are in utils/resourcePlan.ts.
 */
import { supabase } from '../lib/supabase';

export type LeaveKind = 'ANNUAL' | 'SICK' | 'LATE' | 'EARLY';
export type LeavePart = 'FULL' | 'AM' | 'PM';
export interface LeaveRow {
  id: number; staff_id: string; staff_name: string; kind: LeaveKind; start: string; end: string; part: LeavePart; time: string | null;
  approved_by: string; note: string; by: string | null; at: string;
}
export interface RmStaff { id: string; name: string; branch_id: string | null; supervisor: string | null; no_user: boolean; group?: string | null }
export interface RmBranch { id: string; name: string; lat: number | null; lng: number | null }
export interface RmZoneLead { id: string; name: string; branch_ids: string[] }
/** 'leave' = away on the day of the Zone-Lead's submission, from the staff member's own request (a leave record decides where they are shown) */
export type DutyKind = 'leave' | 'booth' | 'standby' | 'pos_mobile' | 'other_duty' | 'market';
export interface RmLine { kind: DutyKind; id: number; name: string; start: string; end: string; hours: string; place: string; staff_ids: string[]; /** the Zone-Lead who answered it in the app */ by?: string }
/** One Zone-Lead on one day. duty: 'staff id|type|expected KPI|text' for each staff member, null = not asked by an older app. */
export interface RmZoneLog { staff_id: string; name: string; day: string; at: string; branches: number | null; tasks: number | null; duty: string[] | null; note: string }
export interface RmLimits { busy: number; free: number; min_staff: number; updated_by?: string | null; updated_at?: string | null }
export interface RmPage {
  today: string; from: string; to: string; can_edit: boolean; limits: RmLimits; /** KPI points a person should make a day */ target: number | null; branches: RmBranch[]; staff: RmStaff[]; all_staff?: RmStaff[]; zone_leads?: RmZoneLead[]; leave: LeaveRow[]; lines: RmLine[]; /** (SQL 89) Standby VIP entries of the staff */ duty?: RmLine[]; /** (SQL 89) what the Zone-Leads submitted in the app */ zone_log?: RmZoneLog[];
  /** one person on one day that differs from the line (approved change requests) */
  changes: Array<{ kind: 'booth' | 'market'; id: number; staff_id: string; day: string; on: boolean }>;
  people: Array<{ id: string; name: string; branch_id: string }>;
  /** (SQL 93) temporary moves: staff who help another branch for some days */ moves?: RmMove[];
}
export interface RmMove { id: number; staff_id: string; staff_name: string; to_branch: string; start: string; end: string; note: string }
/** KPI points. days: [staff id, day, points]; tasks: [staff id, task code, points, times]; names: task code -> name;
    booth: [staff id, day] with a submitted booth or standby. age in seconds. */
export interface RmWork { age: number; days: Array<[string, string, number]>; tasks: Array<[string, string, number, number]>; names: Record<string, string>; booth: Array<[string, string]> }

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
/** (30 Dec 2026, SQL 90) Leave requests from the Merchant Visit app. status REMOVED: approved, and Admin HQ took the record off later. */
export type RequestStatus = 'WAIT' | 'APPROVED' | 'DECLINED' | 'CANCELLED' | 'REMOVED';
export interface LeaveRequest {
  id: number; staff_id: string; name: string; branch: string; kind: LeaveKind; start: string; end: string; part: LeavePart; when: string; reason: string;
  sent_at: string; by: string; decided_at: string | null; answer: string; status: RequestStatus; /** who it waits for */ to?: string;
  /** (SQL 95) ver: raised by each edit; was: the approved leave this request changes; cancel: asks to take that leave off */ ver?: number; edited?: boolean; was?: string | null; cancel?: boolean; photo?: boolean; /** (SQL 102) a Super Admin deleted it */ gone?: boolean;
}
export type ApproverScope = 'ZONE' | 'BRANCH' | 'STAFF';
export interface ApproverItem { scope: ApproverScope; target: string }
export interface LeaveApprover { id: string; name: string; branch: string; active: boolean; staff: number; items: ApproverItem[]; /** (SQL 101) their Telegram is known: they can be mentioned */ telegram?: boolean }
export interface LeaveRequestPage {
  can_edit: boolean; waiting: LeaveRequest[]; decided: LeaveRequest[]; approvers: LeaveApprover[]; zones: Array<{ id: string; name: string }>; staff: Array<{ id: string; name: string; branch: string }>;
  no_approver?: number; telegram?: boolean; /** the linked Telegram group; null = none */ group?: string | null; super?: boolean; /** (SQL 101) managers can answer in the group */ buttons?: boolean;
}
/** null while SQL 90 is not in the database yet: the page then leaves this part out. */
export const fetchLeaveRequests = async (): Promise<LeaveRequestPage | null> => {
  try { return await call<LeaveRequestPage>('lr_page', {}); } catch (e: any) { if (e?.message === NOT_READY) return null; throw e; }
};
/** ver: the version on the screen; an answer to an older one is refused. */
export const decideLeaveRequest = (r: LeaveRequest, approve: boolean, answer: string) => call<LeaveRequestPage>('lr_decide', { id: r.id, approve, answer, ...(r.ver ? { ver: r.ver } : {}) });
/** (SQL 102) Super Admin: takes a waiting request off. */
export const deleteLeaveRequest = (r: LeaveRequest) => call<LeaveRequestPage>('lr_delete', { id: r.id, ...(r.ver ? { ver: r.ver } : {}) });
/** (SQL 95) The optional photo, read only when it is opened. */
export const fetchLeavePhoto = async (id: number): Promise<string> => `data:image/jpeg;base64,${(await call<{ photo: string }>('lr_photo', { id })).photo}`;
export const saveLeaveApprover = (approver_id: string, items: ApproverItem[]) => call<LeaveRequestPage>('lr_approver_save', { approver_id, items });
/** (SQL 126) Several approvers at once: added to what they already have. */
export const addLeaveApprovers = (add: Array<ApproverItem & { approver_id: string }>) => call<LeaveRequestPage>('lr_approver_save', { add });
export const saveLeaveTelegram = (on: boolean) => call<LeaveRequestPage>('lr_telegram_save', { on });
export const savePerson = (x: { staff_id: string; name?: string; branch_id?: string; active?: boolean }) => call<{ staff_id: string }>('rm_person_save', x);
export const saveLimits = (l: { busy: number; free: number; min_staff: number }) => call<RmLimits>('rm_limits_save', l);

/** (30 Dec 2026, SQL 93) The Map tab. Positions are null until known. */
export interface RmMapPlace { id: number; name: string; link: string | null; lat: number | null; lng: number | null }
export interface RmMapMarket extends RmMapPlace { khan: string | null; branch_id: string | null }
export interface RmMapBooth extends RmMapPlace { start: string; end: string; hours: string | null; place: string }
export interface RmMapData {
  can_edit: boolean; zones: Array<{ id: string; branch_id: string; name: string; rings: Array<Array<[number, number]>> }>; zones_at: string | null; can_undo: boolean; last_edit: { by: string | null; at: string } | null;
  markets: RmMapMarket[]; booths: RmMapBooth[]; /** Google short links not read yet */ to_find: number;
}
/** null while SQL 93 is not in the database yet */
export const fetchRmMap = async (): Promise<RmMapData | null> => {
  try { return await call<RmMapData>('rm_map', {}); } catch (e: any) { if (e?.message === NOT_READY) return null; throw e; }
};
export const findSpots = () => call<{ found: number; left: number }>('rm_spots_find', {});
export const linkPoint = (link: string) => call<{ lat: number; lng: number }>('rm_link_point', { link });
export const saveSpot = (x: { kind: 'market' | 'booth'; id: number; lat: number; lng: number }) => call<{ id: number }>('rm_spot_save', x);
export const saveZones = (at: string | null, zones: Array<{ id: string; rings: Array<Array<[number, number]>> }>) => call<{ saved: number }>('rm_zones_save', { at, zones });
export const undoZones = () => call<{ ids: string }>('rm_zones_undo', {});
