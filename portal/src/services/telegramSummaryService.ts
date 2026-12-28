import { supabase } from '../lib/supabase';

/** (28 Dec 2026) Performance summary to a Telegram group: automatic for the Zone-Leads, by hand for any selection (SQL 83), with an Excel file as an option (SQL 84). Super Admin only. */
export type SummaryScope = 'all' | 'teams' | 'branches' | 'staff';
export type SummaryKind = 'day' | 'week' | 'month' | 'custom';
export interface SummaryQuery { kind: SummaryKind; from: string; to: string; scope: SummaryScope; ids: string[]; names: boolean; mentions?: string[] }
export interface SummarySettings {
  active: boolean; time: string; days: number[]; report_day: 'today' | 'previous'; names: boolean;
  /** attach the Excel file (missing until SQL 84) */
  excel?: boolean;
  /** who the automatic post is about: `all` = every Zone-Lead; and the Telegram names it mentions, without @ (SQL 88) */
  scope?: 'all' | 'teams' | 'branches'; ids?: string[]; mentions?: string[];
  /** the bot that posts, without @ (SQL 85) */
  bot?: string;
  linked: boolean; group: string; updated_by: string | null; updated_at: string | null;
}
export type SummaryFileState = 'WAIT' | 'SENDING' | 'SENT' | 'FAILED' | 'UNSURE';
export interface SummaryPost { file?: SummaryFileState | null; file_error?: string | null; key: string; auto: boolean; title: string; state: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNSURE'; parts: number; sent: number; error: string | null; by: string | null; at: string }
export interface SummaryStaff { id: string; name: string; branch: string; lead: string | null; lead_name: string | null }
export interface SummaryPage { today: string; bot: boolean; settings: SummarySettings; history: SummaryPost[]; staff: SummaryStaff[] }
export interface SummaryPreview { texts: string[]; staff: number; met: number; points: number }
export interface SummarySent { state: SummaryPost['state']; sent: number; parts: number; error: string | null; history: SummaryPost[] }

async function call<T>(fn: string, p: object): Promise<T> {
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) {
    if (/PGRST202|Could not find the function|does not exist/i.test(`${error.code} ${error.message}`)) throw new Error('The database needs the latest SQL update first.');
    if (error.code === '57014') throw new Error('The figures took too long to load. Please try again or choose a shorter period.');
    throw new Error(error.message.replace(/^INPUT:\s*/, ''));
  }
  return data as T;
}
export const loadSummaryPage = () => call<SummaryPage>('zs_page', {});
export const previewSummary = (q: SummaryQuery) => call<SummaryPreview>('zs_preview', q);
/** `key`: the code of this click. The same click never posts twice. */
export const sendSummary = (q: (SummaryQuery & { excel?: boolean }) | { test: true }, key: string) => call<SummarySent>('zs_send', { ...q, key });
/** The Excel file after the message of the same click. Safe to repeat: it is never posted twice. */
export const sendSummaryFile = (q: SummaryQuery, key: string) => call<{ state: SummaryFileState; error: string | null; history: SummaryPost[] }>('zs_send_file', { ...q, key });
/** The same Excel file, to look at before it is sent. */
export const summaryFile = async (q: SummaryQuery) => {
  const { name, data } = await call<{ name: string; data: string }>('zs_excel', q);
  return { name, blob: new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
};
/** Connect the bot that posts, or link its group with the link of a message in it. */
export const linkSummary = (p: { token: string } | { link: string }) => call<SummarySettings>('zs_link', p);
/** One message that links a group (SQL 86): `fresh` makes a new code, otherwise asks whether the last one is still waiting. */
export const summaryLinkCode = (fresh: boolean) => call<{ code: string | null; waiting: boolean; settings: SummarySettings }>('zs_link_code', fresh ? { new: true } : {});
export const saveSummarySettings = (s: Partial<Pick<SummarySettings, 'active' | 'time' | 'days' | 'report_day' | 'names' | 'excel' | 'scope' | 'ids' | 'mentions'>>) =>
  call<SummarySettings>('zs_save', s);
