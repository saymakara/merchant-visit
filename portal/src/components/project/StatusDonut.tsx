/** (2 Jan 2027) One ring for a project: In-Progress, Completed, Hold & Delay. What is not started yet stays the pale ring. */
import React from 'react';
import type { Project, WorkStatus } from '../../services/projectService';
import { WORK } from '../../utils/projectStatus';

const n = (v: number) => v.toLocaleString('en-US');
const R = 42, C = 2 * Math.PI * R;
export const StatusDonut: React.FC<{ project: Project; onPick: (s: WorkStatus) => void }> = ({ project: p, onPick }) => {
  const list: Array<[WorkStatus, number]> = [['PROGRESS', p.progress || 0], ['DONE', p.done], ['HOLD', p.hold || 0]], some = list.filter((x) => x[1] > 0), gap = some.length > 1 || some[0]?.[1] < p.total ? 2 : 0;
  let at = 0;
  return (
    <section aria-label="Action" className="rounded-2xl border border-[#d6e4ef] bg-white px-5 py-3.5 flex items-center gap-5">
      <div className="relative w-28 h-28 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={R} fill="none" stroke="#e9eef3" strokeWidth="11" />
          {some.map(([s, v]) => { const len = (v / p.total) * C, from = at; at += len; return <circle key={s} cx="50" cy="50" r={R} fill="none" stroke={WORK[s].dot} strokeWidth="11" strokeDasharray={`${Math.max(len - gap, 1.5)} ${C}`} strokeDashoffset={-from}><title>{`${WORK[s].label}: ${n(v)}`}</title></circle>; })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center"><span className="font-figure text-xl font-semibold leading-none">{n(p.total)}</span><span className="mt-1 text-xs text-slate-500">{p.total === 1 ? 'merchant' : 'merchants'}</span></div>
      </div>
      <ul className="flex-1 min-w-40">{list.map(([s, v]) => (
        <li key={s}><button type="button" onClick={() => onPick(s)} className="w-full flex items-center gap-2.5 py-1 text-sm text-slate-700 cursor-pointer hover:underline"><i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: WORK[s].dot }} aria-hidden /><span className="flex-1 text-left whitespace-nowrap">{WORK[s].label}</span><span className="font-figure font-semibold">{n(v)}</span></button></li>
      ))}</ul>
    </section>
  );
};
