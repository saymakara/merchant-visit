/** (31 Dec 2026) Map, one KPI item: how many each branch did in the month, amber to blue to green on the map and ranked beside it. */
import React, { useState } from 'react';
import type { KpiPointRule } from '../../services/kpiService';
import { isTeamLeadTaskCode } from '../../services/kpiService';
import { accumulateRawCounts, buildSubCategoryItems, emptyRawCounts, getTaskMetric } from '../kpi/kpiShared';
import type { BranchKpi } from './branchKpi';
import { Seg, muted } from './rmUi';

/** amber (few) to light blue to light green (the most), each with its share of the highest. Amber gets pale, then blue starts at once: a mix of the two looks grey, as if there were none. */
const RAMP: Array<[number, number[]]> = [[0, [244, 180, 80]], [0.44, [251, 226, 172]], [0.45, [184, 218, 246]], [0.68, [150, 208, 230]], [1, [104, 203, 146]]];
export const NONE_SHADE = '#e2e6eb';
/** the colour of n, where max is the branch with the most */
export const shade = (n: number, max: number): string => {
  if (!n) return NONE_SHADE;
  const t = Math.min(1, Math.max(0, max ? n / max : 0)), i = Math.max(1, RAMP.findIndex(([at]) => t <= at)), [a, from] = RAMP[i - 1], [b, to] = RAMP[i];
  return `rgb(${from.map((c, j) => Math.round(c + ((to[j] - c) * (t - a)) / (b - a))).join(',')})`;
};
export const SHADES = `linear-gradient(90deg,${RAMP.map(([at, c]) => `rgb(${c.join(',')}) ${at * 100}%`).join(',')})`;
export const num = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

export interface MapItem { code: string; category: string; label: string; unit: string; count: number }
/** The items these branches worked on, named and counted as in KPI Performance. The tasks of a Zone-Lead are of a person, not of a branch. */
export function itemsOf(kpi: Map<string, BranchKpi>, rules: Map<string, KpiPointRule>, branchIds: string[]): MapItem[] {
  const all = emptyRawCounts(); branchIds.forEach((id) => { const b = kpi.get(id); if (b) accumulateRawCounts(all, b.raw); });
  return buildSubCategoryItems(all, rules, false).filter((x) => x.count > 0 && !isTeamLeadTaskCode(x.code));
}
export const countOf = (b: BranchKpi | undefined, code: string, rules: Map<string, KpiPointRule>) => (b ? getTaskMetric(b.raw, code, rules).count : 0);

export interface RankRow { id: string; name: string; count: number; /** its branches, or its staff */ parts: number }
export const ItemRank: React.FC<{ title: string; month: string; branches: RankRow[]; leads: RankRow[]; max: number; onBranch: (id: string) => void; onLead: (id: string) => void }> = ({ title, month, branches, leads, max, onBranch, onLead }) => {
  const [by, setBy] = useState<'lead' | 'branch'>('lead'), lead = by === 'lead' && leads.length > 0;
  const rows = [...(lead ? leads : branches)].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)), top = Math.max(1, ...rows.map((r) => r.count));
  const total = branches.reduce((n, r) => n + r.count, 0);
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 pb-4">
      <div><div className="flex items-baseline justify-between gap-2"><h3 className="text-base font-semibold">{title}</h3><span className={`text-sm ${muted}`}>{num(total)}</span></div><p className={`text-sm ${muted}`}>{month}, highest first</p></div>
      {leads.length > 0 && <Seg id="rank" name="Ranking" value={by} onChange={setBy} items={[{ id: 'lead', label: 'Zone-Leads' }, { id: 'branch', label: 'Branches' }]} />}
      <ol className="flex flex-col max-h-[340px] overflow-y-auto custom-scrollbar -mx-2" aria-label={`${title}, highest first`}>{rows.map((r) => (
        <li key={r.id}><button type="button" className="w-full text-left rounded-lg px-2 py-1.5 hover:bg-slate-50 cursor-pointer" onClick={() => (lead ? onLead : onBranch)(r.id)}>
          <span className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate text-slate-800">{r.name}</span><span className="shrink-0 font-semibold tabular-nums text-slate-800">{num(r.count)}</span></span>
          <span className="mt-1 block h-1.5 rounded-full bg-slate-100 overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${(r.count / top) * 100}%`, background: shade(r.count, lead ? top : max) }} /></span>
          <span className={`mt-1 block text-xs ${muted}`}>{r.parts} {lead ? (r.parts === 1 ? 'branch' : 'branches') : 'staff'}, average {num(r.count / Math.max(1, r.parts))}</span>
        </button></li>))}</ol>
    </div>
  );
};
