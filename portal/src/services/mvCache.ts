import { clearFresh } from '../utils/freshness';
import { registerPortalCacheInvalidator } from '../utils/portalSync';
import { type MvVisit, type MvVisitSummary } from './supabaseService';
import type { FieldScope } from '../utils/fieldScope';

/**
 * (4 Nov 2026) Merchant Visit: the last answers, kept in memory only (they hold merchant details; never written to disk,
 * emptied on sign-out). Going back to the page shows them at once and the fresh answer replaces them quietly, as on the
 * other review pages (before, the page flashed "Loading" on every visit).
 */
const pages = new Map<string, { rows: MvVisit[]; total: number }>();
const summaries = new Map<string, MvVisitSummary>();
export const getMvPage = (k: string) => pages.get(k);
export const setMvPage = (k: string, v: { rows: MvVisit[]; total: number }) => { if (pages.size > 40) pages.clear(); pages.set(k, v); };
export const getMvSummary = (k: string) => summaries.get(k);
export const setMvSummary = (k: string, v: MvVisitSummary) => { if (summaries.size > 20) summaries.clear(); summaries.set(k, v); };
export function clearMvCache(): void { pages.clear(); summaries.clear(); clearFresh('mv:'); }

// (26 Nov 2026, enterprise data) a change by anyone marks the kept answers out of date instead of throwing them away: the page shows them at once and reads the new ones quietly behind them (stale while revalidate). Before, every change emptied the copy and the next visit showed a loading state.
function markMvStale(): void { clearFresh('mv:'); }
registerPortalCacheInvalidator(['mv'], markMvStale);   // (26 Nov 2026: not on 'kpi' - every KHQR entry is a KPI change; this page shows visits only)

/** The page key of one Merchant Visit list view (as the page uses it). */
export const mvKey = (r: { from: string | null; to: string | null }, activity: string, region: FieldScope, branchId: string, search: string, page: number, pageSize: number, tag = '') =>
  JSON.stringify([r.from, r.to, activity, region, branchId, search, tag, page, pageSize]);
