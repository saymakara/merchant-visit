/**
 * (18 Dec 2026) Performance Report and KHQR Refreshment Plan: portal data only (no Google Sheet).
 * Database functions from the SQL of 18 Dec 2026 (20261218_17): perf_report, krp_data, krp_market_save,
 * krp_schedule_save, krp_schedule_remove, krp_report, krp_log.
 */
import { supabase } from '../lib/supabase';

const NOT_READY = 'The database part is not installed yet. Please run the SQL of 18 Dec 2026 (20261218_17 and 20261218_18) in Supabase.';

function rpcError(error: any): Error {
  const code = String(error?.code || '');
  const msg = String(error?.message || error || 'Unknown error');
  if (code === 'PGRST202' || code === '42883' || /could not find the function|does not exist/i.test(msg)) return new Error(NOT_READY);
  return new Error(msg.replace(/^INPUT:\s*/, ''));
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('The portal is not connected to the database.');
  const { data, error } = args === undefined ? await supabase.rpc(fn) : await supabase.rpc(fn, args);
  if (error) throw rpcError(error);
  return data as T;
}

// ------------------------------------------------------------------ Performance Report
/** The counts the app's Performance Report uses (same keys). */
export type PerfKey =
  | 'posNew' | 'posRep' | 'posFix' | 'posMnt' | 'posBat' | 'posTrn' | 'posRet' | 'posOff'
  | 'sbNew' | 'sbRep' | 'sbFix' | 'sbMnt' | 'sbRet'
  | 'qrNew' | 'qrRep' | 'giant' | 'qrFix' | 'visits' | 'onb' | 'acc' | 'loan'
  | 'ccChk' | 'ccOnb' | 'ccDel' | 'booth' | 'vip'
  | `mv:${string}`;   // (SQL 26) one Merchant Visit activity, e.g. 'mv:QR Refreshment'
export type PerfCounts = Partial<Record<PerfKey, number>>;

export interface PerfStaff {
  id: string; name: string; branch: string; supervisor: string | null; active: boolean; zone_lead: string | null;
  cur: PerfCounts; prev: PerfCounts;
}
export interface PerfBoothMember { id: string; name: string; branch: string; hours: string; qr_new: number; qr_rep: number; visits: number; onb: number; acc: number; giant: number; qr_fix: number }
export interface PerfBooth {
  tag: string; name: string; owner: string; day: string; staff: number;
  qr_new: number; qr_rep: number; visits: number; onb: number; acc: number; giant: number; qr_fix: number;
  members: PerfBoothMember[];
}
export interface PerfPerson { id: string; name: string; branch: string; zone_lead: string | null }
export interface PerfReport {
  period: { from: string; to: string; pfrom: string; pto: string };
  staff: PerfStaff[];
  daily: Array<{ d: string; k: PerfKey; n: number }>;
  pdaily: Array<{ d: string; k: PerfKey; n: number }>;
  branches: string[];
  supervisors: string[];
  booths: PerfBooth[];
  zone_leads?: string[];   // (SQL 26) the active Team-Leads
  people?: PerfPerson[];   // (SQL 26) everyone in the report, for the Staff drop-down
}

/** (27 Dec 2026) Cross-Sales counts on its own: the database's Merchant Visits also hold New KHQR Onboarding, Account Opening and
 *  (1 Jan 2027) Referral Loan, so these are taken out of them here, once per answer. Total Activities stays the same. */
const LOAN: PerfKey = 'mv:Referral Loan';
function splitCrossSales(r: PerfReport): PerfReport {
  const own = (c?: { visits?: number; onb?: number; acc?: number; loan?: number }) => { if (c?.visits) c.visits -= (c.onb || 0) + (c.acc || 0) + (c.loan || 0); };
  const counts = (c?: PerfCounts) => { if (c?.[LOAN]) { c.loan = c[LOAN]; delete c[LOAN]; } own(c); };
  (r.staff || []).forEach((s) => { counts(s.cur); counts(s.prev); });
  (r.booths || []).forEach((b) => { own(b); (b.members || []).forEach((m) => own(m)); });
  [r.daily, r.pdaily].forEach((rows) => {
    const cross = new Map<string, number>();
    (rows || []).forEach((x) => { if (x.k === LOAN) x.k = 'loan'; if (x.k === 'onb' || x.k === 'acc' || x.k === 'loan') cross.set(x.d, (cross.get(x.d) || 0) + x.n); });
    (rows || []).forEach((x) => { if (x.k === 'visits') x.n -= cross.get(x.d) || 0; });
  });
  return r;
}

export async function fetchPerfReport(args: { from: string; to: string; pfrom: string; pto: string; branch?: string; zone_lead?: string; staff?: string }): Promise<PerfReport> {
  return splitCrossSales(await call<PerfReport>('perf_report', { p: args }));
}

/** Without SQL 63 the pages use the calls they used before. */
const noFastPages = (e: any) => String(e?.message || '') === NOT_READY;

/** (26 Dec 2026, SQL 63) quick = the last result of this view, if there is one, with its age in seconds; otherwise fresh figures (age 0).
 *  prev (SQL 64): this view as it was on the days before, used only when quick finds nothing of today. */
export async function fetchPerfPage(args: Parameters<typeof fetchPerfReport>[0], quick: boolean, prev: object[] = []): Promise<{ age: number; r: PerfReport }> {
  try {
    const got = await call<{ age: number; r: PerfReport }>('perf_page', { p: quick && prev.length ? { ...args, quick, prev } : { ...args, quick } });
    splitCrossSales(got.r);
    return got;
  } catch (e) {
    if (!noFastPages(e)) throw e;
    return { age: 0, r: await fetchPerfReport(args) };
  }
}

/** (23 Dec 2026, SQL 41) Total Activities by hour of submission (Phnom Penh time), for the people and dates of an open report. */
export interface PerfHours { cur: Array<{ h: number; n: number }>; prev: Array<{ h: number; n: number }> }
export const fetchPerfHours = (r: PerfReport) => call<PerfHours>('perf_hours', { p: { ...r.period, staff_ids: r.staff.map((s) => s.id) } });

/** The lines of the report, by section, as the app's message (Style A). sub: counted inside another line, not in the total. */
type PerfLine = { k: PerfKey; label: string; sub?: boolean };
/** total: the keys of the section's own figure (default: its lines that are not sub). mv: the Merchant Visit activities come first. */
export const PERF_SECTIONS: Array<{ title: string; short: string; lines: PerfLine[]; total?: PerfKey[]; mv?: boolean }> = [
  { title: 'POS Terminal Operation', short: 'POS Terminal', lines: [
    { k: 'posNew', label: 'POS Installations' }, { k: 'posRep', label: 'POS Replacements' },
    { k: 'posFix', label: 'POS Issue Fixes (Operational Support)' }, { k: 'posMnt', label: 'POS Maintenance (In-Active)' },
    { k: 'posBat', label: 'Battery Replacements' }, { k: 'posTrn', label: 'Refreshment Trainings' },
    { k: 'posRet', label: 'Return & Terminate' }, { k: 'posOff', label: 'Offline Counts' }] },
  { title: 'Sound Box Operation', short: 'Sound Box', lines: [
    { k: 'sbNew', label: 'Sound Box Installations' }, { k: 'sbRep', label: 'Sound Box Replacements' },
    { k: 'sbFix', label: 'Sound Box Issue Fixes (Operational Support)' }, { k: 'sbMnt', label: 'Sound Box Maintenance' },
    { k: 'sbRet', label: 'Return & Terminate' }] },
  { title: 'Static KHQR Operation', short: 'Static KHQR', lines: [
    { k: 'qrNew', label: 'KHQR New Installation' }, { k: 'qrRep', label: 'KHQR Replacement' }] },
  // (19 Dec 2026) Merchant Visit: its own section, one line per activity. Onboarding, Account Opening and Referral Loan count under Cross-Sales,
  // Booth / VIP / Credit Card Delivery in their own sections; the section figure is every other Merchant Visit.
  { title: 'Merchant Visit', short: 'Merchant Visit', total: ['visits'], mv: true, lines: [
    { k: 'giant', label: 'Giant KHQR Reviews' }, { k: 'qrFix', label: 'KHQR Issue Fixes' }] },
  { title: 'Cross-Sales', short: 'Cross-Sales', lines: [
    { k: 'onb', label: 'New KHQR Onboarding' }, { k: 'acc', label: 'Account Openings' }, { k: 'loan', label: 'Referral Loans' }] },
  { title: 'Credit Card', short: 'Credit Card', lines: [
    { k: 'ccChk', label: 'Merchants Checked' }, { k: 'ccOnb', label: 'Merchants Onboarded', sub: true }, { k: 'ccDel', label: 'Cards Delivered' }] },
  { title: 'Promotion / Booth Events', short: 'Booth / VIP', lines: [
    { k: 'booth', label: 'Booth Events' }, { k: 'vip', label: 'Standby VIP' }] },
];

/** Every activity once (as the app's total): Giant KHQR and KHQR Issue are visits already. */
export const PERF_TOTAL_KEYS: PerfKey[] = ['posNew', 'posRep', 'posFix', 'posMnt', 'posBat', 'posTrn', 'posRet', 'posOff',
  'sbNew', 'sbRep', 'sbFix', 'sbMnt', 'sbRet', 'qrNew', 'qrRep', 'visits', 'onb', 'acc', 'loan', 'ccChk', 'ccDel', 'booth', 'vip'];

/** The columns of the branch / staff tables (as the app's branch report). */
export const PERF_GROUPS: Array<{ id: string; label: string; keys: PerfKey[] }> = [
  { id: 'pos', label: 'POS', keys: ['posNew', 'posRep', 'posFix', 'posMnt', 'posBat', 'posTrn', 'posRet', 'posOff'] },
  { id: 'sb', label: 'Sound Box', keys: ['sbNew', 'sbRep', 'sbFix', 'sbMnt', 'sbRet'] },
  { id: 'qrNew', label: 'KHQR New', keys: ['qrNew'] },
  { id: 'qrRep', label: 'KHQR Repl.', keys: ['qrRep'] },
  { id: 'visits', label: 'Visits', keys: ['visits'] },
  { id: 'cross', label: 'Cross-Sales', keys: ['onb', 'acc', 'loan'] },
  { id: 'cc', label: 'Credit Card', keys: ['ccChk', 'ccDel'] },
  { id: 'booth', label: 'Booth / VIP', keys: ['booth', 'vip'] },
];

/** The lines of a section; in Merchant Visit, each activity used in either period first (largest first). */
export function perfSectionLines(sec: (typeof PERF_SECTIONS)[number], cur: PerfCounts, prev: PerfCounts): PerfLine[] {
  if (!sec.mv) return sec.lines;
  const keys = [...new Set([...Object.keys(cur), ...Object.keys(prev)])]
    .filter((k) => k.startsWith('mv:') && ((Number(cur[k as PerfKey]) || 0) + (Number(prev[k as PerfKey]) || 0)) > 0) as PerfKey[];
  keys.sort((a, b) => (Number(cur[b]) || 0) - (Number(cur[a]) || 0) || (Number(prev[b]) || 0) - (Number(prev[a]) || 0) || a.localeCompare(b));
  return [...keys.map((k) => ({ k, label: k.slice(3) })), ...sec.lines];
}
export const perfSectionKeys = (sec: (typeof PERF_SECTIONS)[number]) => sec.total || sec.lines.filter((l) => !l.sub).map((l) => l.k);

export const sumKeys = (c: PerfCounts | undefined, keys: PerfKey[]) => keys.reduce((a, k) => a + (Number(c?.[k]) || 0), 0);
export const perfTotal = (c: PerfCounts | undefined) => sumKeys(c, PERF_TOTAL_KEYS);
export function addCounts(into: PerfCounts, c: PerfCounts | undefined): PerfCounts {
  if (c) (Object.keys(c) as PerfKey[]).forEach((k) => { into[k] = (into[k] || 0) + (Number(c[k]) || 0); });
  return into;
}

// ------------------------------------------------------------------ KHQR Refreshment Plan
export type KrpMarketType = 'Local' | 'Mall' | 'Major' | 'Tourist Area';
export const KRP_MARKET_TYPES: KrpMarketType[] = ['Local', 'Mall', 'Major', 'Tourist Area'];

export interface KrpMarket {
  id: number; name: string; name_kh: string | null; tag: string; market_type: KrpMarketType; khan: string | null;
  branch_code: string | null; branch_name: string | null; map_link: string | null; estimate: number | null; active: boolean;
  updated_at?: string; updated_by?: string | null;
}
export type KrpStatus = 'Scheduled' | 'In Progress' | 'Completed';
export interface KrpScheduleDay { day: string; submitted: number; status: BoothStatus }
export interface KrpScheduleLine {
  id: number; market_id: number; start_date: string; end_date: string; staff_ids: string[]; note: string | null;
  status: KrpStatus; days?: KrpScheduleDay[]; updated_at?: string; updated_by?: string | null;
}
export interface KrpStaff { id: string; name: string; branch: string | null; supervisor: string | null; active: boolean; zone_lead: string | null }
export interface KrpData { today: string; can_edit: boolean; markets: KrpMarket[]; schedule: KrpScheduleLine[]; staff: KrpStaff[] }

export interface KrpCounts { replaced: number; new: number; good: number; competitor: number; issue: number; declined: number; visited: number }
export interface KrpMarketRow extends KrpCounts {
  id: number; name: string; name_kh: string | null; tag: string; market_type: KrpMarketType; branch_code: string | null; branch_name: string | null;
  estimate: number | null; active: boolean; start: string | null; end: string | null; staff: number; zone_lead: string | null;
  status: 'Not Yet Scheduled' | KrpStatus;
}
export interface KrpBranchRow extends KrpCounts { branch: string; zone_lead: string | null; staff: number; markets: number }
export interface KrpStaffRow extends KrpCounts { id: string; name: string; branch: string }
export interface KrpReport { period: { from: string | null; to: string | null }; markets: KrpMarketRow[]; branches: KrpBranchRow[]; staff: KrpStaffRow[] }
export type KrpOutcome = 'replaced' | 'new' | 'good' | 'competitor' | 'issue' | 'declined';
export interface KrpLogRow {
  day: string; at: string; record_id: string; staff_id: string; staff_name: string; branch: string; market: string; tag: string;
  outcome: KrpOutcome; merchant: string | null; mid: string | null; location: string | null; khan: string | null; remark: string | null;
}

/** Outcome names (no bank name in any label or export). */
export const KRP_OUTCOMES: Array<{ k: KrpOutcome; label: string; short: string }> = [
  { k: 'replaced', label: 'KHQR Replaced', short: 'Replaced' },
  { k: 'new', label: 'New QR Onboarding', short: 'New QR' },
  { k: 'good', label: 'Existing QR in Good Condition', short: 'Good QR' },
  { k: 'competitor', label: 'Competitor Advantages', short: 'Competitor' },
  { k: 'issue', label: 'General KHQR Issue', short: 'KHQR Issue' },
  { k: 'declined', label: 'No QR / Declined (Cash Only)', short: 'Declined' },
];
export const krpOutcomeLabel = (k: string) => KRP_OUTCOMES.find((o) => o.k === k)?.label || k;
/** Coverage = (replaced + new + good) / estimated merchants; null when no estimate. */
export const krpCoverage = (c: KrpCounts, estimate: number | null | undefined) =>
  estimate && estimate > 0 ? (c.replaced + c.new + c.good) / estimate : null;

const fetchKrpData = () => call<KrpData>('krp_data');
export const saveKrpMarket = (m: Partial<KrpMarket>) => call<KrpMarket>('krp_market_save', { p: m });
export const removeKrpMarket = (id: number) => call<{ id: number; removed: boolean }>('krp_market_remove', { p: { id } });   // SQL 59
export const saveKrpSchedule = (s: { id?: number; market_id: number; start_date: string; end_date: string; staff_ids: string[]; note?: string }) =>
  call<KrpScheduleLine>('krp_schedule_save', { p: s });
export const removeKrpSchedule = (id: number) => call<{ id: number; removed: boolean }>('krp_schedule_remove', { p: { id } });
const fetchKrpReport = (from?: string, to?: string) => call<KrpReport>('krp_report', { p: { from: from || '', to: to || '' } });
export const fetchKrpLog = (args: { from?: string; to?: string; market_id?: number }) =>
  call<KrpLogRow[]>('krp_log', { p: { from: args.from || '', to: args.to || '', market_id: args.market_id || '' } });

// ------------------------------------------------------------------ Booth Event schedule (KHQR Refreshment Plan -> Booth Events)
export const BOOTH_OWNERS = ['Merchant Acquisition', 'MB Team', 'Branch', 'Others'] as const;   // as the app's Booth Event form
export type BoothStatus = 'Scheduled' | 'In Progress' | 'Done' | 'Missed';
export interface BoothPlanDay { day: string; status: BoothStatus; submitted: number; qr_new: number; qr_rep: number; visits: number }
/** planned / planned_past (SQL 43): this member's own days, after approved changes. */
/** What a team member does at the booth, by staff id; no entry = not chosen yet. */
export type BoothRole = 'INSTALL' | 'PRINT';
export type BoothRoles = Record<string, BoothRole>;
export const BOOTH_ROLES: { k: BoothRole; label: string }[] = [{ k: 'INSTALL', label: 'Installer' }, { k: 'PRINT', label: 'Print' }];
export const boothRoleLabel = (r?: string | null) => BOOTH_ROLES.find((x) => x.k === r)?.label || '';
export interface BoothPlanMember { /** (SQL 49) */ role?: string; id: string; name: string; branch: string; days_submitted: number; planned?: number; planned_past?: number; qr_new: number; qr_rep: number; visits: number; onb: number; acc: number }
export interface BoothPlanLine {
  id: number; tag: string; /** (SQL 67) the date in the tag follows the day of work; tag = the tag of today */ tag_auto?: boolean; name: string; owner: string; owner_other: string | null; start_date: string; end_date: string; hours: string;
  location: string | null; khan: string | null; /** (SQL 47) */ map_link?: string | null; staff_ids: string[]; /** (SQL 49) */ staff_roles?: BoothRoles; target_khqr: number | null; note: string | null;
  updated_at?: string; updated_by?: string | null;
  status: BoothStatus; days: BoothPlanDay[]; qr_new: number; qr_rep: number; visits: number; onb: number; acc: number; members: BoothPlanMember[];
}
export interface BoothPlan { today: string; can_edit: boolean; booths: BoothPlanLine[] }
export type BoothScheduleInput = {
  id?: number; tag: string; tag_auto?: boolean; name: string; owner: string; owner_other?: string; start_date: string; end_date: string; hours: string;
  location?: string; khan?: string; map_link?: string; staff_ids: string[]; staff_roles?: BoothRoles; target_khqr?: string | number | null; note?: string;
};
/** The Khan list of the Merchant Visit app (its Fields sheet), with the same spelling: the app fills in the Khan only when it matches. */
export const KHANS = ['Boeng Keng Kang', 'Chamkar Mon', 'Chbar Ampov', 'Chroy Changvar', 'Dangkao', 'Doun Penh', 'Kamboul', 'Mean Chey',
  'Pou Senchey', 'Praek Pnov', 'Prampir Meakkakra', 'Russey Keo', 'Saensokh', 'Tuol Kouk'];
const KHAN_ALIAS: Record<string, string> = { daunpenh: 'Doun Penh', '7makara': 'Prampir Meakkakra', toulkork: 'Tuol Kouk' };
/** A Khan typed before the list ("Daun Penh", "Meanchey") as the list writes it; an unknown name stays as it is. */
export const khanName = (v?: string | null) => {
  const n = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, ''), k = n(v || '');
  return KHANS.find((x) => n(x) === k) || KHAN_ALIAS[k] || (v || '');
};
/** (SQL 67) Booth Tag with an automatic date: 261228-CCM = 28 Dec 2026 and the booth code CCM. */
export const boothTagCode = (tag?: string) => String(tag || '').replace(/^\s*\d{6}\s*-\s*/, '');
export const boothTagOn = (day: string | undefined, tag?: string) => `${String(day || '').slice(2).replace(/-/g, '')}-${boothTagCode(tag)}`;
/** "Phnom Penh, Daun Penh": the place of a booth, without a map link (it has its own field since SQL 47). */
export const boothPlace = (b: { location: string | null; khan: string | null }) =>
  [/https?:\/\//i.test(b.location || '') ? '' : b.location, b.khan].filter(Boolean).join(', ');
export const boothOwnerLabel = (b: { owner: string; owner_other: string | null }) => (b.owner === 'Others' ? b.owner_other || 'Others' : b.owner);
/** KHQR (New + Replaced) against the booth's target: 0..1+, or null without a target. */
export const boothProgress = (b: { qr_new: number; qr_rep: number; target_khqr: number | null }) =>
  b.target_khqr && b.target_khqr > 0 ? (b.qr_new + b.qr_rep) / b.target_khqr : null;
const fetchBoothPlan = (from?: string, to?: string) => call<BoothPlan>('booth_plan', { p: { from: from || '', to: to || '' } });

/** (26 Dec 2026, SQL 63) the whole KHQR Refreshment Plan page in one call; quick as in fetchPerfPage. */
export interface KrpPage { age: number; data: KrpData; report: KrpReport; booths: BoothPlan | null; booth_error: string }
export async function fetchKrpPage(from: string, to: string, quick: boolean): Promise<KrpPage> {
  try { return await call('krp_page', { p: { from, to, quick } }); } catch (e) {
    if (!noFastPages(e)) throw e;
    let booths: BoothPlan | null = null, booth_error = '';
    const bp = fetchBoothPlan(from, to).then((x) => { booths = x; }, (err: any) => { booth_error = String(err?.message || err); });
    const [data, report] = await Promise.all([fetchKrpData(), fetchKrpReport(from, to)]);
    await bp;
    return { age: 0, data, report, booths, booth_error };
  }
}
export const saveBoothSchedule = (b: BoothScheduleInput) => call<BoothPlanLine>('booth_schedule_save', { p: b });
export const removeBoothSchedule = (id: number) => call<{ id: number; removed: boolean }>('booth_schedule_remove', { p: { id } });

/** (22 Dec 2026, SQL 33) Today's Accept / Ask for change / Decline answers from the Merchant Visit app. No row = Pending. */
export type ScheduleAnswerStatus = 'ACCEPTED' | 'CHANGE_REQUESTED' | 'DECLINED' | 'PENDING';
export interface ScheduleAnswers {
  today: string;
  rows: { kind: 'market' | 'booth'; schedule_id: number; staff_id: string; status: Exclude<ScheduleAnswerStatus, 'PENDING'>; note: string; responded_at: string }[];
  accepted_days: { kind: 'market' | 'booth'; schedule_id: number; staff_id: string; days: number }[];
  /** (SQL 43) from today on: one person on one day that differs from the schedule line. Missing before SQL 43. */
  changes?: { kind: 'market' | 'booth'; schedule_id: number; staff_id: string; day: string; on: boolean; hours: string | null }[];
  /** (SQL 43) approved requests of the last 120 days, newest first; active = still changes today or a later day. */
  decisions?: ScheduleDecision[];
}
export type RequestAction = 'OFF' | 'HOURS' | 'MOVE';
export interface ScheduleDecision {
  id: number; kind: 'market' | 'booth'; schedule_id: number; staff_id: string; action: RequestAction; from: string; to: string; hours: string | null;
  move_to: number | null; replacement_id: string | null; reply: string; request_note: string; active: boolean; by: string | null; at: string;
}
export type RequestDecisionInput = {
  kind: 'market' | 'booth'; schedule_id: number; staff_id: string; decision: 'APPROVE' | 'REJECT'; action?: RequestAction; from?: string; to?: string;
  hours?: string; move_to?: number; replacement_id?: string; reply?: string;
};
/** Admin HQ only (checked by the server): approve or do not approve today's request, and take an approval back. */
export const decideScheduleRequest = (d: RequestDecisionInput) => call<{ id: number; text: string }>('schedule_request_decide', { p: d });
export const undoScheduleDecision = (id: number) => call<{ id: number; undone: boolean }>('schedule_decision_undo', { p: { id } });
/** (23 Dec 2026, SQL 40) today's open requests (change asked / declined) of staff still on the line, for the portal alert. */
export interface TeamRequest {
  kind: 'market' | 'booth'; schedule_id: number; staff_id: string; staff_name: string; branch_id: string | null;
  place: string; tag: string; status: 'CHANGE_REQUESTED' | 'DECLINED'; note: string; at: string;
}
export const fetchTeamRequests = () => call<TeamRequest[]>('schedule_change_requests', {});
export const fetchScheduleAnswers = () => call<ScheduleAnswers>('schedule_responses', { p: {} });
