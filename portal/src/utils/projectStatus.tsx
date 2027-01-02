/** (2 Jan 2027, SQL 135) The status of a merchant and of a project, in one place: words and colours. */
import React from 'react';
import type { Hold, Project, WorkStatus } from '../services/projectService';

export const WORK: Record<WorkStatus, { label: string; cls: string; dot: string }> = {
  NEW: { label: 'Not yet started', cls: 'bg-slate-100 text-slate-600', dot: '#a9b4c0' }, PROGRESS: { label: 'In-Progress', cls: 'bg-[#e8f2f9] text-[#23618b]', dot: '#2f7fb5' },
  HOLD: { label: 'Hold & Delay', cls: 'bg-[#fbf2e0] text-[#8a5c0c]', dot: '#d9982b' }, DONE: { label: 'Completed', cls: 'bg-[#e5f5f0] text-[#14705a]', dot: '#1f9a7c' },
};
export const WORKS: WorkStatus[] = ['NEW', 'PROGRESS', 'HOLD', 'DONE'];
export const REASONS = ['Closed Business', 'Unreachable', 'Ask for Delay', 'Not Cooperate', 'Other'];
/** Completed when it was closed, or when every merchant is completed. With points for each visit staff can go on, so it stays open until it is closed. */
export const projectStatus = (p: Project): WorkStatus => (p.state === 'DRAFT' ? 'NEW' : p.state === 'CLOSED' || (p.total > 0 && p.done >= p.total && p.kpi_by !== 'VISIT') ? 'DONE' : 'PROGRESS');
export const notStarted = (x: { total: number; done: number; progress?: number; hold?: number }) => x.total - x.done - (x.progress || 0) - (x.hold || 0);
export const StatusTag: React.FC<{ s: WorkStatus; hold?: Hold | null }> = ({ s, hold }) => (
  <><span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${WORK[s].cls}`}>{WORK[s].label}</span>
    {s === 'HOLD' && hold && <span className="block mt-0.5 max-w-56 mx-auto text-xs text-slate-600 break-words">{hold.reason}{hold.note ? `: ${hold.note}` : ''}</span>}</>
);
