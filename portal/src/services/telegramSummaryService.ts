import { supabase } from '../lib/supabase';

/** (28 Dec 2026) Performance summary to a Telegram group: automatic for the Zone-Leads, by hand for any selection (SQL 83). Super Admin only. */
export type SummaryScope = 'all' | 'teams' | 'branches' | 'staff';
export type SummaryKind = 'day' | 'week' | 'month' | 'custom';
export interface SummaryQuery { kind: SummaryKind; from: string; to: string; scope: SummaryScope; ids: string[]; names: boolean }
export interface SummarySettings {
  active: boolean; time: string; days: number[]; report_day: 'today' | 'previous'; names: boolean;
  linked: boolean; group: string; updated_by: string | null; updated_at: string | null;
}
export interface SummaryPost { key: string; auto: boolean; title: string; state: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNSURE'; parts: number; sent: number; error: string | null; by: string | null; at: string }
export interface SummaryStaff { id: string; name: string; branch: string; lead: string | null; lead_name: string | null }
export interface SummaryPage { today: string; bot: boolean; settings: SummarySettings; history: SummaryPost[]; staff: SummaryStaff[] }
export interface SummaryPreview { texts: string[]; staff: number; met: number; points: number }
export interface SummarySent { state: SummaryPost['state']; sent: number; parts: number; error: string | null; history: SummaryPost[] }

async function call<T>(fn: string, p: object): Promise<T> {
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) {
    if (/PGRST202|Could not find the function|does not exist/i.test(`${error.code} ${error.message}`)) throw new Error('The database needs the update SQL 83 first.');
    if (error.code === '57014') throw new Error('The figures took too long to load. Please try again or choose a shorter period.');
    throw new Error(error.message.replace(/^INPUT:\s*/, ''));
  }
  return data as T;
}
export const loadSummaryPage = () => call<SummaryPage>('zs_page', {});
export const previewSummary = (q: SummaryQuery) => call<SummaryPreview>('zs_preview', q);
/** `key`: the code of this click. The same click never posts twice. */
export const sendSummary = (q: SummaryQuery | { test: true }, key: string) => call<SummarySent>('zs_send', { ...q, key });
export const saveSummarySettings = (s: Partial<Pick<SummarySettings, 'active' | 'time' | 'days' | 'report_day' | 'names'>> & { chat_id?: string; chat_title?: string }) =>
  call<SummarySettings>('zs_save', s);
