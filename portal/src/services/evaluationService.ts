import { supabase } from '../lib/supabase';
import type { EvalPage } from '../utils/evaluation';

const say = (e: { code?: string; message: string }) => new Error(e.code === 'PGRST202' ? 'The evaluation is not ready on the server yet.' : e.message.replace(/^INPUT: /, ''));
const kept = new Map<string, { at: number; page: EvalPage }>();
/** One month of the Staff Evaluation (SQL 120). A month read less than 2 minutes ago is used again. */
export async function fetchEvaluation(month: string, fresh = false): Promise<EvalPage> {
  const hit = kept.get(month);
  if (!fresh && hit && Date.now() - hit.at < 120_000) return hit.page;
  const { data, error } = await supabase.rpc('eval_page', { p: { month } });
  if (error) throw say(error);
  kept.set(month, { at: Date.now(), page: data as EvalPage });
  return data as EvalPage;
}
export type MinusInput = { staff_id: string; item: string; day: string; pts?: number; reason: string; id?: number } | { id: number; remove: true };
export async function saveMinus(p: MinusInput): Promise<void> {
  const { error } = await supabase.rpc('eval_minus_save', { p });
  kept.clear();
  if (error) throw say(error);
}
