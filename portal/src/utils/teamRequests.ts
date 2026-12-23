import { useCallback, useEffect, useState } from 'react';
import { fetchTeamRequests, type TeamRequest } from '../services/reportsService';
import type { SystemNotification } from '../types';

/** (23 Dec 2026, SQL 40) A new answer of the same person is a new alert: the time is part of the id. */
export const TEAM_REQ_PREFIX = 'ASG:';
export const TEAM_REQ_CHANGED = 'team-requests-changed';
export const teamRequestId = (r: TeamRequest) => `${TEAM_REQ_PREFIX}${r.kind}:${r.schedule_id}:${r.staff_id}:${r.at}`;
export const isTeamRequestNotif = (id: string) => id.startsWith(TEAM_REQ_PREFIX);
/** The KHQR Refreshment Plan tab of an alert. */
export const teamRequestTab = (id: string): 'schedule' | 'booth' => (id.startsWith(`${TEAM_REQ_PREFIX}booth:`) ? 'booth' : 'schedule');

export const teamRequestNotif = (r: TeamRequest): SystemNotification => ({
  id: teamRequestId(r),
  title: `${r.staff_name} ${r.status === 'DECLINED' ? 'declined' : 'asked for a change'}`,
  message: `${r.kind === 'booth' ? 'Booth' : 'Market'}: ${r.place}${r.note ? ` - "${r.note}"` : ''}`,
  category: 'REQUEST', timestamp: r.at, read: false, branchId: r.branch_id || undefined, targetTab: 'khqr_refreshment',
});

const same = (a: TeamRequest[], b: TeamRequest[]) => a.length === b.length && a.every((r, i) => teamRequestId(r) === teamRequestId(b[i]) && r.note === b[i].note);

/** Today's open requests: read when the portal opens, every minute while its window is shown, and at once when it is shown again. */
export function useTeamRequests(enabled: boolean): TeamRequest[] {
  const [rows, setRows] = useState<TeamRequest[]>([]);
  const load = useCallback(async () => {
    if (document.hidden) return;
    try { const next = await fetchTeamRequests(); setRows((prev) => (same(prev, next) ? prev : next)); } catch { /* next minute; without SQL 40 there is no alert */ }
  }, []);
  useEffect(() => {
    if (!enabled) { setRows([]); return; }
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    const onShow = () => void load();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener(TEAM_REQ_CHANGED, onShow); // a request was just decided on the KHQR Refreshment Plan
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onShow); window.removeEventListener(TEAM_REQ_CHANGED, onShow); };
  }, [enabled, load]);
  return rows;
}
