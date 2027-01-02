import { clearFresh } from '../utils/freshness';
import { registerPortalCacheInvalidator } from '../utils/portalSync';
import { todayPP } from '../utils/time';
import type { QrAttempt, QrEntry, QrMonthTotal, QrQuery, QrSharedMid, QrSummary } from './supabaseService';
import { clearOnUserChange, rememberRecent } from '../utils/userScopedCache';

/**
 * (29 Oct 2026) KHQR screen: instant opening.
 * The last answers are kept in memory (this browser tab only, never saved to disk). Opening the screen shows them at
 * once and refreshes quietly behind them; the same data is fetched in the background right after sign-in.
 * The memory is emptied whenever the signed-in user changes, so one person never sees another person's rows.
 */
type Period = 'ALL' | 'TODAY' | '7D' | 'MONTH' | 'LAST' | 'BOTH';

/** A period in Phnom Penh time (UTC+7) as ISO: from (inclusive) and to (exclusive, null = now). */
export function periodRange(p: Period): { from: string | null; to: string | null } {
  if (p === 'ALL') return { from: null, to: null };
  const today = todayPP();
  const startOf = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`);
  if (p === 'TODAY') return { from: startOf(today).toISOString(), to: null };
  if (p === '7D') return { from: new Date(startOf(today).getTime() - 6 * 86400000).toISOString(), to: null };
  const [y, m] = today.split('-').map(Number);
  const first = (back: number) => {
    let yy = y, mm = m - back;
    while (mm < 1) { mm += 12; yy -= 1; }
    return startOf(`${yy}-${String(mm).padStart(2, '0')}-01`).toISOString();
  };
  if (p === 'MONTH') return { from: first(0), to: null };
  if (p === 'LAST') return { from: first(1), to: first(0) };
  return { from: first(1), to: null };                                  // BOTH: last month + this month
}

interface EntriesHit { rows: QrEntry[]; total: number }
const MAX_KEYS = 40;
const entries = new Map<string, EntriesHit>();
const summaries = new Map<string, QrSummary>();
const attempts = new Map<string, { rows: QrAttempt[]; total: number }>();
let history: QrMonthTotal[] | null = null;
const shared = new Map<string, QrSharedMid[] | null>();          // (25 Nov 2026: was kept in the page itself)

/**
 * (26 Nov 2026, speed) The total of a filter set (all its pages), counted moments ago. Counting every KHQR entry is ~95%
 * of the time of a list read, so going to page 2, 3... and the quiet refreshes reuse it for up to 2 minutes instead of
 * counting again. "Show" (new entries), ↻ and any filter change count afresh.
 */
const totals = new Map<string, { total: number; at: number }>();
export const totalKey = (f: QrQuery, pageSize: number) => entriesKey(f, 0, pageSize);
export function getKnownTotal(k: string, maxAgeMs = 120_000): number | undefined {
  const t = totals.get(k);
  return t && Date.now() - t.at < maxAgeMs ? t.total : undefined;
}
export function setKnownTotal(k: string, total: number): void { rememberRecent(totals, k, { total, at: Date.now() }, MAX_KEYS); }

export function clearKhqrCache(): void { totals.clear(); entries.clear(); summaries.clear(); attempts.clear(); shared.clear(); history = null; clearFresh('qr:'); }

// (26 Nov 2026, enterprise data) a change by anyone marks the kept answers out of date instead of throwing them away: the page shows them at once and reads the new ones quietly behind them (stale while revalidate). Before, every change emptied the copy and the next visit showed a loading state.
// Every KHQR entry is a 'qr' change, so on a busy day this ran every few seconds.
function markKhqrStale(): void { clearFresh('qr:'); }
registerPortalCacheInvalidator(['qr'], markKhqrStale);

clearOnUserChange(clearKhqrCache);

export const entriesKey = (f: QrQuery, page: number, pageSize: number) =>
  JSON.stringify([f.from || '', f.to || '', f.activity || 'ALL', f.region || 'ALL', f.branchId || '', f.staffId || '', f.search || '', f.tag || '', page, pageSize, ...(f.kyc ? ['kyc'] : [])]);
const periodKey = (from: string | null, to: string | null) => `${from || ''}|${to || ''}`;

export const getCachedEntries = (key: string) => entries.get(key);
export function setCachedEntries(key: string, hit: EntriesHit): void {
  rememberRecent(entries, key, hit, MAX_KEYS);
}
export const attemptsKey = (f: { from?: string | null; to?: string | null; activity?: string; region?: string; branchId?: string; staffId?: string; search?: string; kind?: string }, page: number, pageSize: number) =>
  JSON.stringify([f.from || '', f.to || '', f.activity || 'ALL', f.region || 'ALL', f.branchId || '', f.staffId || '', f.search || '', f.kind || 'SUBMIT_BLOCKED', page, pageSize]);
export const getCachedAttempts = (key: string) => attempts.get(key);
export function setCachedAttempts(key: string, hit: { rows: QrAttempt[]; total: number }): void {
  rememberRecent(attempts, key, hit, MAX_KEYS);
}
export const getCachedSummary = (from: string | null, to: string | null) => summaries.get(periodKey(from, to));
export const setCachedSummary = (from: string | null, to: string | null, s: QrSummary) => { summaries.set(periodKey(from, to), s); };
/** Shared MIDs of a period (key `qr:sum:from|to`, as the page uses it). */
export const hasCachedShared = (k: string) => shared.has(k);
export const getCachedShared = (k: string) => shared.get(k);
export const setCachedShared = (k: string, v: QrSharedMid[] | null) => { shared.set(k, v); };
export const getCachedHistory = () => history;
export const setCachedHistory = (h: QrMonthTotal[]) => { history = h; };
