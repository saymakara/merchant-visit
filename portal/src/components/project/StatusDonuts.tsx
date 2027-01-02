/** (2 Jan 2027) One small donut for In-Progress, Completed and Hold & Delay, each compared with all merchants. A click shows its merchants. */
import React from 'react';
import type { Project, WorkStatus } from '../../services/projectService';
import { WORK } from '../../utils/projectStatus';
import { card } from '../resource/rmUi';

const R = 42, C = 2 * Math.PI * R, n = (v: number) => v.toLocaleString('en-US');
/** A small share is not shown as 0%, and 100% only when nothing is left. */
const share = (v: number, total: number) => { const x = (v / total) * 100; return !v ? '0%' : x < 1 ? '<1%' : v >= total ? '100%' : `${Math.min(99, Math.round(x))}%`; };
export const StatusDonuts: React.FC<{ project: Project; /** the reasons of Hold & Delay */ holds: string; onPick: (s: WorkStatus) => void }> = ({ project: p, holds, onPick }) => {
  const list: Array<[WorkStatus, number, string]> = [['PROGRESS', p.progress || 0, ''], ['DONE', p.done, p.late ? `${n(p.late)} after the deadline` : ''], ['HOLD', p.hold || 0, holds]], all = `of ${n(p.total)} ${p.total === 1 ? 'merchant' : 'merchants'}`;
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {list.map(([s, v, more]) => (
        <button key={s} type="button" onClick={() => onPick(s)} className={`${card} !rounded-2xl px-5 py-4 flex items-center gap-5 text-left min-w-0 cursor-pointer active:scale-[0.985] transition`}>
          <span className="relative w-24 h-24 shrink-0" aria-hidden>
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
              <circle cx="50" cy="50" r={R} fill="none" stroke="#e9eef3" strokeWidth="10" />
              {v > 0 && <circle cx="50" cy="50" r={R} fill="none" stroke={WORK[s].dot} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${Math.max((v / p.total) * C, 0.5)} ${C}`} />}
            </svg>
            <span className="absolute inset-0 grid place-content-center font-figure text-lg font-semibold">{share(v, p.total)}</span>
          </span>
          <span className="min-w-0 flex flex-col gap-1"><span className="text-sm text-slate-700">{WORK[s].label}</span> <span className="font-figure text-[28px] leading-none font-semibold tracking-tight text-[#002f49]">{n(v)}</span> <span className="text-xs text-slate-500">{all}{more ? `, ${more}` : ''}</span></span>
        </button>
      ))}
    </div>
  );
};
