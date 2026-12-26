// (22 Dec 2026, refactor) Moved unchanged from KpiPerformanceTab.tsx (was one 9,556-line file).
import React, { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Sun, CheckSquare, Diamond, X, ArrowUpDown, ArrowUp, ArrowDown, ShieldCheck } from 'lucide-react';

import { KpiPointRule, KpiRawCounts, rulePts } from '../../services/kpiService';
import { SPRING_TAB_PILL, SHARED_LAYOUT_IDS } from '../../utils/animationRules';
import { PillMotion, CAPSULE_TRACK_CLS, CAPSULE_PILL_CLS, CAPSULE_BTN_ACTIVE_CLS, CAPSULE_BTN_INACTIVE_CLS, CAPSULE_COUNT_ACTIVE_CLS, CAPSULE_COUNT_INACTIVE_CLS } from '../PillMotion';
import { KpiMiniSparkline } from './KpiMiniSparkline';
import type { KpiSparkSummary } from '../../utils/sparkPath';
import { SPRING, KpiRating, KpiViewCategory, fmtPts, fmtInt, KpiMetricMode } from './kpiShared';

/* ───────────── Custom High-Readability Institutional Chart Tooltips & Axis Ticks ───────────── */

/* ───────────── Helper Sub-Components ───────────── */

export const TaskPtsCell: React.FC<{
  tasks?: number;
  pts: number;
  mode?: KpiMetricMode;
  align?: 'center' | 'right';
  decimalTasks?: boolean;
  emphasis?: boolean;
  /** (27 Nov 2026) Booth Event: points can be below zero (the booth's share minus tasks already counted elsewhere) */
  signed?: boolean;
}> = React.memo(({ tasks = 0, pts, mode = 'points', align = 'center', decimalTasks = false, emphasis = false, signed = false }) => {
  const isTasks = mode === 'tasks';
  const val = isTasks ? tasks : pts;
  const alignCls = align === 'right' ? 'text-right' : 'text-center';
  if (signed && !isTasks && val < 0) {
    return (
      <span
        className={`font-figure tabular-nums block w-full whitespace-nowrap ${alignCls} text-rose-700 font-medium`}
        title={`${fmtPts(pts)} pts · ${fmtInt(tasks)} booth ${tasks === 1 ? 'day' : 'days'} - booth points after sharing, minus this person's own task points that day (already counted in their own columns)`}
      >
        −{fmtPts(-val)}
      </span>
    );
  }
  if (val <= 0) {
    return (
      <span className={`text-slate-300 font-light block w-full select-none ${alignCls}`}>
        —
      </span>
    );
  }
  const taskStr = decimalTasks ? fmtPts(tasks) : fmtInt(tasks);
  const taskUnit = tasks === 1 ? 'task' : 'tasks';
  const ptsStr = fmtPts(pts);
  const primaryColor = emphasis ? 'text-[#002F4A] font-semibold' : 'text-slate-800 font-medium';
  return (
    <span
      className={`font-figure tabular-nums block w-full whitespace-nowrap ${alignCls} ${primaryColor}`}
      title={`${ptsStr} pts · ${taskStr} ${taskUnit}`}
    >
      {isTasks ? taskStr : ptsStr}
    </span>
  );
});
TaskPtsCell.displayName = 'TaskPtsCell';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const KpiTooltipCategories: React.FC<{ row: any; isTasks: boolean }> = ({ row, isTasks }) => {
  const fmt = (tasks: number, pts: number) => (isTasks ? `${fmtInt(tasks || 0)} tasks` : `${fmtPts(pts || 0)} pts`);
  const mvVal = isTasks ? (row.mvTasks ?? 0) : (row.mvPoints ?? 0);
  const boothVal = isTasks ? (row.boothTasks ?? 0) : (row.boothPoints ?? 0);
  const otherVal = isTasks ? (row.otherTasks ?? 0) : (row.otherPoints ?? 0);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2 h-2 rounded-xs bg-[#184e77]" />POS Terminal</span>
        <span className="text-slate-900 tabular-nums">{fmt(row.posTasks, row.posPoints)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2 h-2 rounded-xs bg-[#4F518C]" />Sound Box</span>
        <span className="text-slate-900 tabular-nums">{fmt(row.sbTasks, row.sbPoints)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2 h-2 rounded-xs bg-[#1e6091]" />KHQR</span>
        <span className="text-slate-900 tabular-nums">{fmt(row.khqrTasks, row.khqrPoints)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2 h-2 rounded-xs bg-[#f59e0b]" />Credit Card</span>
        <span className="text-slate-900 tabular-nums">{fmt(row.ccTasks, row.ccPoints)}</span>
      </div>
      {mvVal > 0 && (
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2 h-2 rounded-xs bg-[#2d6a4f]" />Merchant Visit</span>
          <span className="text-slate-900 tabular-nums">{fmt(row.mvTasks, row.mvPoints)}</span>
        </div>
      )}
      {boothVal !== 0 && (
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2 h-2 rounded-xs bg-[#b5446e]" />Booth Event</span>
          <span className="text-slate-900 tabular-nums">{fmt(row.boothTasks, row.boothPoints)}</span>
        </div>
      )}
      {otherVal !== 0 && (
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2 h-2 rounded-xs bg-slate-500" />Back Office</span>
          <span className="text-slate-900 tabular-nums">{fmt(row.otherTasks, row.otherPoints)}</span>
        </div>
      )}
    </div>
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CustomTrendTooltip: React.FC<any> = React.memo(({ active, payload, label, metricMode = 'points' }: any) => {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  const isTasks = metricMode === 'tasks';
  const tasksPerStaff = row.activeStaff > 0 ? Math.round((row.totalTasks / row.activeStaff) * 10) / 10 : 0;
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/98 p-3.5 shadow-xl text-xs min-w-[242px] pointer-events-none">
      <div className="flex items-center justify-between gap-4 pb-1.5 mb-2 border-b border-slate-100">
        <span className="font-semibold text-slate-900">{label}</span>
        <span className="font-figure font-bold text-[#004e75] tabular-nums">
          {isTasks ? `${fmtInt(row.totalTasks)} tasks` : `${fmtPts(row.totalPoints)} pts`}
        </span>
      </div>
      {(row.holidayName || row.isWeekend) && (
        <div
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 mb-2 rounded-md border text-[10.5px] font-semibold ${
            row.holidayName
              ? 'bg-amber-50 border-amber-200/90 text-amber-800'
              : 'bg-slate-100/90 border-slate-200/90 text-slate-600'
          }`}
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: row.holidayName ? '#d97706' : '#64748b' }}
          />
          <span>
            {row.holidayName
              ? `Holiday${row.dayOfWeek ? ` (${row.dayOfWeek})` : ''} · ${row.holidayName}${row.isWeekend ? ' · Weekend' : ''}`
              : `Weekend${row.dayOfWeek ? ` · ${row.dayOfWeek}` : ''}`}
          </span>
        </div>
      )}
      <KpiTooltipCategories row={row} isTasks={isTasks} />
      <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-4 text-[11px] text-slate-500">
        <span>{row.activeStaff} active staff · {row.activeBranches} branches</span>
        <span className="text-slate-700 font-medium shrink-0">
          {isTasks ? `${fmtPts(tasksPerStaff)} tasks/staff` : `${fmtPts(row.ptsPerStaff)} pts/staff`}
        </span>
      </div>
    </div>
  );
});
CustomTrendTooltip.displayName = 'CustomTrendTooltip';

/* ───────────── Helper Sub-Components ───────────── */

export const KpiCardSkeleton: React.FC = () => (
  <div className="flex flex-col justify-between px-4 py-3.5 rounded-[18px] border border-slate-200/55 bg-[#f8f9fb]">
    <div className="flex items-center justify-between gap-2">
      <div className="skeleton h-3.5 w-24 rounded-md" />
      <div className="skeleton w-8 h-8 rounded-full shrink-0" />
    </div>
    <div className="mt-2 flex items-end justify-between gap-2">
      <div>
        <div className="skeleton h-[27px] w-24 rounded-lg" />
        <div className="skeleton mt-1.5 h-[14px] w-14 rounded-full" />
      </div>
      <div className="skeleton h-8 w-20 rounded-lg shrink-0" />
    </div>
    <div className="mt-2.5 pt-2 border-t border-slate-200/50 flex items-center justify-between gap-2">
      <div className="skeleton h-3 w-28 rounded-md" />
      <div className="skeleton h-3 w-12 rounded-md shrink-0" />
    </div>
  </div>
);

export const KpiChartsSkeleton: React.FC = () => (
  <section className="relative overflow-hidden rounded-2xl p-4 border shadow-2xs bg-slate-100 border-slate-200/90" aria-label="Loading KPI charts">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 p-4 min-h-[390px] flex flex-col justify-between">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="skeleton h-4 w-48 rounded-md" />
          <div className="skeleton h-6 w-32 rounded-lg" />
        </div>
        <div className="flex items-center gap-4 py-2">
          <div className="skeleton h-3 w-20 rounded" />
          <div className="skeleton h-3 w-20 rounded" />
          <div className="skeleton h-3 w-20 rounded" />
          <div className="skeleton h-3 w-20 rounded" />
        </div>
        <div className="h-[220px] w-full flex items-end gap-3 px-2 pt-4">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (   // (25 Nov 2026) axis labels only: no fake bars while loading
            <div key={i} className="flex-1 flex flex-col gap-1 items-center h-full justify-end">
              <div className="skeleton h-2.5 w-6 rounded mt-1" />
            </div>
          ))}
        </div>
      </div>
      <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 p-4 min-h-[390px] flex flex-col justify-between">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="skeleton h-4 w-36 rounded-md" />
          <div className="skeleton h-3.5 w-16 rounded" />
        </div>
        <div className="space-y-3 py-3">
          {[88, 74, 65, 55, 48, 40, 32].map((w, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="skeleton h-3 w-20 rounded shrink-0" />
              <div className="skeleton h-4 rounded-md flex-1" style={{ width: `${w}%` }} />
              <div className="skeleton h-3 w-10 rounded shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  </section>
);

const KPI_SKEL_WIDTHS = ['76%', '84%', '78%', '66%', '80%', '72%', '82%', '68%'] as const;

export const KpiTableSkeleton: React.FC<{ rows?: number }> = ({ rows = 8 }) => (
  <div className="divide-y divide-slate-100 loading-in" role="status" aria-label="Loading performance rows">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="px-4 py-3 flex items-center gap-4 min-h-[50px]">
        <div className="skeleton h-3 w-5 rounded shrink-0" />
        <div className="space-y-1.5 min-w-[160px] flex-1 max-w-[260px]">
          <div className="skeleton h-3.5 rounded" style={{ width: KPI_SKEL_WIDTHS[i % KPI_SKEL_WIDTHS.length] }} />
          <div className="skeleton h-2.5 w-24 rounded" />
        </div>
        <div className="skeleton h-3 w-10 rounded shrink-0 hidden md:block" />
        <div className="skeleton h-3 w-12 rounded shrink-0 hidden md:block" />
        <div className="skeleton h-3 w-12 rounded shrink-0 hidden md:block" />
        <div className="skeleton h-3 w-14 rounded shrink-0 hidden lg:block" />
        <div className="skeleton h-3.5 w-16 rounded shrink-0 ml-auto" />
        <div className="skeleton h-5 w-20 rounded-full shrink-0" />
      </div>
    ))}
  </div>
);

const CARD_TONE = {
  blue: 'bg-sky-500/15 text-sky-600',
  indigo: 'bg-indigo-500/15 text-indigo-600',
  emerald: 'bg-emerald-500/15 text-emerald-600',
  violet: 'bg-violet-500/15 text-violet-600',
  amber: 'bg-amber-500/15 text-amber-600',
} as const;

/** (26 Dec 2026) Same look as the summary cards of the Dashboard: grey card, round icon, figure with a pill, trend line, footer. */
export const BigKpiCard: React.FC<{
  label: string;
  value?: string;
  valueNode?: React.ReactNode;
  sub?: string;
  /** the dark figure at the right of the footer */
  subRight?: string;
  icon: React.ElementType;
  accentColor?: keyof typeof CARD_TONE;
  badge?: string;
  /** one value per day; the line is drawn from 2 days on */
  trend?: number[];
  trendLabel?: string;
  onClick?: () => void;
  active?: boolean;
  staggerIndex?: number;
}> = React.memo(({ label, value, valueNode, sub, subRight, icon: Icon, accentColor = 'blue', badge, trend, trendLabel = '', onClick, active, staggerIndex = 0 }) => {
  const spark = useMemo<KpiSparkSummary | null>(
    () => (trend && trend.length > 1 && trend.some((v) => v > 0)
      ? { values: trend, direction: 'up', badgeText: '', colorHex: '#2d6a4f', tooltip: trendLabel }
      : null),
    [trend, trendLabel]
  );
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      style={{ '--silk-i': staggerIndex } as React.CSSProperties}
      className={`group silk-lift rounded-[18px] border px-4 py-3.5 flex flex-col justify-between min-w-0 w-full text-left text-[#0f172a] transition-[transform,box-shadow,border-color,background-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#155484]/40 ${
        onClick ? 'cursor-pointer hover:-translate-y-[1.5px] hover:bg-white hover:border-[#155484]/35 hover:shadow-[0_8px_20px_-8px_rgba(21,84,132,0.18)] active:scale-[0.99]' : 'cursor-default'
      } ${active ? 'bg-white border-[#155484]/50 ring-2 ring-sky-100' : 'bg-[#f8f9fb] border-slate-200/55'}`}
    >
      <div className="w-full">
        <div className="flex items-center justify-between gap-2">
          <span data-kpi-title className="text-xs font-semibold text-slate-500">{label}</span>
          <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${CARD_TONE[accentColor]}`}>
            <Icon className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>
        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="text-2xl sm:text-[27px] font-bold font-figure tabular-nums tracking-tight leading-none text-slate-700">
              {valueNode ?? (value === undefined ? '—' : value)}
            </div>
            {badge ? (
              <span className="mt-1.5 inline-flex items-center px-1.5 py-[2px] rounded-full text-[10px] font-figure font-bold leading-none whitespace-nowrap text-[#155484] bg-[#155484]/10">
                {badge}
              </span>
            ) : null}
          </div>
          {spark && <KpiMiniSparkline metricId={label} summary={spark} cardBgHex="#f8f9fb" />}
        </div>
      </div>
      <div className="w-full flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-2.5 pt-2 border-t border-slate-200/50">
        <span>{sub || '—'}</span>
        {subRight ? <span className="font-semibold whitespace-nowrap text-[#002F4A]">{subRight}</span> : null}
      </div>
    </button>
  );
});
BigKpiCard.displayName = 'BigKpiCard';

export const RankBadge: React.FC<{ rank: number }> = ({ rank }) => {
  if (rank === 1) return <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold text-xs tabular-nums shrink-0">1</span>;
  if (rank === 2) return <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-xs tabular-nums shrink-0">2</span>;
  if (rank === 3) return <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-orange-50 text-orange-700 border border-orange-200 font-semibold text-xs tabular-nums shrink-0">3</span>;
  return <span className="inline-flex items-center justify-center w-6 h-6 text-xs font-medium text-slate-500 tabular-nums shrink-0">{rank}</span>;
};

export const MiniMixBar: React.FC<{ pos: number; sb: number; khqr: number; cc: number; mv?: number; booth?: number; total: number }> = ({ pos, sb, khqr, cc, mv = 0, booth = 0, total }) => {
  if (total <= 0) return null;
  const pPos = (pos / total) * 100;
  const pSb = (sb / total) * 100;
  const pKhqr = (khqr / total) * 100;
  const pCc = (cc / total) * 100;
  const pMv = (mv / total) * 100;
  const pBooth = (booth / total) * 100;
  return (
    <div
      className="w-20 h-2 rounded-full bg-slate-100 overflow-hidden flex gap-[1px]"
      title={`POS: ${fmtPts(pos)} pts · Sound Box: ${fmtPts(sb)} pts · KHQR: ${fmtPts(khqr)} pts · Credit Card: ${fmtPts(cc)} pts${mv > 0 ? ` · MV: ${fmtPts(mv)} pts` : ''}${booth ? ` · Booth Event: ${fmtPts(booth)} pts` : ''}`}
    >
      {pPos > 0 && <div className="bg-[#184e77] h-full" style={{ width: `${pPos}%` }} />}
      {pSb > 0 && <div className="bg-[#4F518C] h-full" style={{ width: `${pSb}%` }} />}
      {pKhqr > 0 && <div className="bg-[#1e6091] h-full" style={{ width: `${pKhqr}%` }} />}
      {pCc > 0 && <div className="bg-[#f59e0b] h-full" style={{ width: `${pCc}%` }} />}
      {pMv > 0 && <div className="bg-[#2d6a4f] h-full" style={{ width: `${pMv}%` }} />}
      {pBooth > 0 && <div className="bg-[#b5446e] h-full" style={{ width: `${pBooth}%` }} />}
    </div>
  );
};

export const SortIcon: React.FC<{ active: boolean; dir: 'asc' | 'desc' }> = ({ active, dir }) => {
  if (!active) {
    return <ArrowUpDown className="w-2.5 h-2.5 opacity-0 group-hover:opacity-60 transition-opacity shrink-0" aria-hidden />;
  }
  return dir === 'asc' ? (
    <ArrowUp className="w-3 h-3 text-sky-300 shrink-0" aria-hidden />
  ) : (
    <ArrowDown className="w-3 h-3 text-sky-300 shrink-0" aria-hidden />
  );
};

export const SortableHeader: React.FC<{
  label: string;
  sortKey: string;
  activeKey: string;
  dir: 'asc' | 'desc';
  onSort: (key: string) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
  title?: string;
  icon?: React.ReactNode;
  /** (27 Nov 2026) the label may take two lines (narrow figure columns) */
  wrap?: boolean;
}> = ({ label, sortKey, activeKey, dir, onSort, align = 'left', className = '', title, icon, wrap = false }) => {
  const active = activeKey === sortKey;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      title={title || `Sort by ${label} (${active ? (dir === 'asc' ? 'ascending' : 'descending') : 'click to sort'})`}
      className={`inline-flex items-center gap-1 min-w-0 max-w-full overflow-hidden cursor-pointer select-none transition-colors group uppercase tracking-wide ${
        align === 'right' ? 'justify-end text-right w-full' : align === 'center' ? 'justify-center text-center w-full' : 'justify-start text-left w-full'
      } ${active ? 'text-white font-semibold' : 'text-white/85 hover:text-white font-semibold'} ${className}`}
    >
      {icon}
      <span className={wrap ? 'whitespace-normal break-words leading-tight' : 'truncate'}>{label}</span>
      {active ? (
        dir === 'asc' ? (
          <ArrowUp className="w-3 h-3 text-sky-300 shrink-0" aria-hidden />
        ) : (
          <ArrowDown className="w-3 h-3 text-sky-300 shrink-0" aria-hidden />
        )
      ) : (
        <ArrowUpDown className="w-2.5 h-2.5 hidden group-hover:inline-block opacity-75 transition-opacity shrink-0" aria-hidden />
      )}
    </button>
  );
};

/**
 * (29 Nov 2026) KPI Performance -> Sub-Category breakdown category tabs. The tapped tab shows as selected at once (its own
 * small state); the page's category filter follows in a transition, so on a slow computer the highlight no longer waits for
 * every KPI table to redraw (~200 ms at 4x slower CPU before).
 */
type SubCatTabItem = { id: 'ALL' | KpiViewCategory; label: string; catStyle: { dot: string } | null; count: number };
export const SubCatCategoryTabs = React.memo(function SubCatCategoryTabs({ value, onChange, items }: {
  value: 'ALL' | KpiViewCategory;
  onChange: (next: 'ALL' | KpiViewCategory) => void;
  items: SubCatTabItem[];
}) {
  const [shown, setShown] = useState(value);
  useEffect(() => { setShown(value); }, [value]);
  return (
    <div role="tablist" aria-label="Filter tasks by category" className={`${CAPSULE_TRACK_CLS} flex-wrap`}>
      {items.map(({ id, label, catStyle, count }) => {
        const active = shown === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              const next = active && id !== 'ALL' ? 'ALL' : id;
              setShown(next);
              runAfterPaint(() => onChange(next));
            }}
            className={`relative px-3 py-1.5 rounded-full text-xs transition-colors cursor-pointer select-none outline-none inline-flex items-center gap-1.5 ${
              active ? CAPSULE_BTN_ACTIVE_CLS : CAPSULE_BTN_INACTIVE_CLS
            }`}
          >
            {active && (
              <PillMotion layoutId={SHARED_LAYOUT_IDS.KPI_SUBCAT_CATEGORY_PILL} aria-hidden transition={SPRING_TAB_PILL} className={CAPSULE_PILL_CLS} />
            )}
            <span className={`w-2 h-2 rounded-full relative z-10 shrink-0 transition-colors ${catStyle ? catStyle.dot : 'bg-[#004e75]'}`} />
            <span className="relative z-10">{label}</span>
            <span className={`relative z-10 text-[10.5px] px-1.5 py-0.2 rounded-full font-mono transition-colors ${active ? CAPSULE_COUNT_ACTIVE_CLS : CAPSULE_COUNT_INACTIVE_CLS}`}>
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
});

/**
 * (29 Nov 2026) KPI Performance -> Branch & Staff Performance Matrix: the matrix tabs, the Level tabs and the By Points /
 * Task Count switch. The tapped tab shows as selected at once (its own small state); the page follows in a transition, so
 * on a slow computer the highlight no longer waits for the KPI tables to redraw (650-820 ms at 4x slower CPU before).
 * A change made elsewhere (a KPI card, Clear filters) still moves the highlight: `value` always wins when it changes.
 */
export type InstantTabItem<T extends string> = { id: T; title?: string; render: (active: boolean) => React.ReactNode };
/** Run `fn` once the browser has painted the next frame, so a highlight set just before shows first (the KPI page's
 *  own redraw is one long piece of work that cannot pause for a paint). */
function runAfterPaint(fn: () => void) {
  if (typeof requestAnimationFrame !== 'function') { fn(); return; }
  requestAnimationFrame(() => fn());
}
function useInstantValue<T>(value: T): [T, (v: T) => void] {
  const [shown, setShown] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setShown(value); }
  return [shown, setShown];
}
function InstantPillTabsInner<T extends string>({ value, onChange, items, ariaLabel, trackCls, btnCls, layoutId, transition, trackRef }: {
  value: T;
  onChange: (next: T) => void;
  items: InstantTabItem<T>[];
  ariaLabel: string;
  trackCls: string;
  btnCls: string;
  layoutId: string;
  transition: typeof SPRING;
  trackRef?: React.Ref<HTMLDivElement>;
}) {
  const [shown, setShown] = useInstantValue(value);
  return (
    <div ref={trackRef} className={trackCls} role="tablist" aria-label={ariaLabel}>
      {items.map((it) => {
        const active = shown === it.id;
        return (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={it.title}
            onClick={() => {
              if (active) return;
              setShown(it.id);
              runAfterPaint(() => onChange(it.id));
            }}
            className={`${btnCls} ${active ? CAPSULE_BTN_ACTIVE_CLS : CAPSULE_BTN_INACTIVE_CLS}`}
          >
            {active && <PillMotion layoutId={layoutId} aria-hidden transition={transition} className={CAPSULE_PILL_CLS} />}
            {it.render(active)}
          </button>
        );
      })}
    </div>
  );
}
export const InstantPillTabs = React.memo(InstantPillTabsInner) as typeof InstantPillTabsInner;

/** (29 Nov 2026) A filter list (Task / Status) that shows the picked choice at once while the table follows in a transition.
 *  Before, React put the old choice back on screen until the table had redrawn. */
export function InstantSelect({ value, onChange, className, children, ...rest }: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange' | 'className'> & {
  value: string;
  onChange: (next: string) => void;
  className: (shown: string) => string;
}) {
  const [shown, setShown] = useInstantValue(value);
  return (
    <select
      {...rest}
      value={shown}
      onChange={(e) => {
        const next = e.target.value;
        setShown(next);
        runAfterPaint(() => onChange(next));
      }}
      className={className(shown)}
    >
      {children}
    </select>
  );
}

export const TargetBar: React.FC<{
  pct: number;
  points?: number;
  target?: number;
  pacingPct?: number;
  pacingTarget?: number;
  isManagement?: boolean;
  title?: string;
}> = React.memo(({ pct, points, target, pacingPct, pacingTarget, isManagement, title }) => {
  if (isManagement) {
    const mgtTooltip =
      title ||
      `Management: no individual field KPI target (Completed: ${points !== undefined ? fmtPts(points) : '0'} pts)`;
    return (
      <div className="flex items-center justify-end min-w-0" title={mgtTooltip}>
        <span className="text-[12px] text-slate-400">—</span>
      </div>
    );
  }
  const tooltip =
    title ||
    (points !== undefined && target !== undefined
      ? `${pct}% of target (${fmtPts(points)} / ${fmtPts(target)} pts)${pacingPct !== undefined && pacingTarget !== undefined ? ` · Pacing: ${pacingPct}% (${fmtPts(points)} / ${fmtPts(pacingTarget)} pts)` : ''}`
      : `${pct}% of target`);
  return (
    // (27 Nov 2026) the percentage only (the bar was removed to save space)
    <div className="min-w-0 text-right" title={tooltip}>
      <span className="text-[12px] font-figure font-medium tabular-nums text-slate-700 whitespace-nowrap">{pct}%</span>
    </div>
  );
});
TargetBar.displayName = 'TargetBar';

export const RatingBadge: React.FC<{ rating: KpiRating; pacingPct?: number; title?: string }> = React.memo(({ rating, pacingPct, title }) => {
  const hoverTitle = title || (pacingPct !== undefined ? `Pacing: ${pacingPct}% against elapsed days` : undefined);
  if (rating === 'Management (Exempt)') {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap bg-slate-100 text-slate-600 border border-slate-200/90"
        title={title || "Management level (Branch Manager, Supervisor, Team Lead, Head, Admin) — no frontline field KPI target"}
      >
        <ShieldCheck className="w-3 h-3 text-slate-500 shrink-0" aria-hidden />
        <span>Management</span>
      </span>
    );
  }
  if (rating === 'Outstanding') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap bg-emerald-50 text-emerald-700 border border-emerald-200/90" title={hoverTitle}>
        <Sun className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden />
        <span>Outstanding</span>
      </span>
    );
  }
  if (rating === 'Meet Target') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap bg-teal-50 text-teal-700 border border-teal-200/90" title={hoverTitle}>
        <CheckSquare className="w-3 h-3 text-teal-600 shrink-0" aria-hidden />
        <span>Meet Target</span>
      </span>
    );
  }
  if (rating === 'Near/Below Target') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap bg-amber-50 text-amber-700 border border-amber-200/90" title={hoverTitle}>
        <Diamond className="w-3 h-3 text-amber-600 shrink-0" aria-hidden />
        <span>Near/Below Target</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap bg-rose-50 text-rose-700 border border-rose-200/90" title={hoverTitle}>
      <X className="w-3 h-3 text-rose-600 shrink-0" aria-hidden />
      <span>Needs Improvement</span>
    </span>
  );
});
RatingBadge.displayName = 'RatingBadge';

export const SubCategoryMiniGrid: React.FC<{ raw: KpiRawCounts; ruleMap: Map<string, KpiPointRule>; mode?: KpiMetricMode; highlightCode?: string }> = ({ raw, ruleMap, mode = 'points', highlightCode }) => {
  const isTasks = mode === 'tasks';
  const posOpMaint = Number(raw.extra?.['POS_MAINT']) || Number(raw.posMaint) || 0;
  const sbMaintenanceCount = Number(raw.extra?.['SB_MAINTENANCE']) || 0;
  const cells: { code: string; label: string; n: number; pts: number; isAdj?: boolean; title?: string }[] = [
    { code: 'POS_INSTALL', label: 'POS Install', n: raw.posInstall, pts: raw.posInstall * rulePts(ruleMap, 'POS_INSTALL') },
    { code: 'POS_REPLACE', label: 'POS Replace', n: raw.posReplace, pts: raw.posReplace * rulePts(ruleMap, 'POS_REPLACE') },
    { code: 'POS_BATTERY', label: 'POS Battery', n: raw.posBattery, pts: raw.posBattery * rulePts(ruleMap, 'POS_BATTERY') },
    { code: 'POS_MAINT', label: 'POS Op. Support', n: posOpMaint, pts: posOpMaint * rulePts(ruleMap, 'POS_MAINT') },
    { code: 'SB_INSTALL', label: 'SB Install', n: raw.sbInstall, pts: raw.sbInstall * rulePts(ruleMap, 'SB_INSTALL') },
    { code: 'SB_REPLACE', label: 'SB Replace', n: raw.sbReplace, pts: raw.sbReplace * rulePts(ruleMap, 'SB_REPLACE') },
    { code: 'SB_MAINTENANCE', label: 'SB Maintenance', n: sbMaintenanceCount, pts: sbMaintenanceCount * rulePts(ruleMap, 'SB_MAINTENANCE') },
    { code: 'SB_MAINT', label: 'SB Op. Support', n: raw.sbMaint, pts: raw.sbMaint * rulePts(ruleMap, 'SB_MAINT') },
    { code: 'SB_RETURN', label: 'SB Return', n: raw.sbReturn, pts: raw.sbReturn * rulePts(ruleMap, 'SB_RETURN') },
    { code: 'KHQR_INSTALL', label: 'KHQR Install', n: raw.khqrInstall, pts: raw.khqrInstall * rulePts(ruleMap, 'KHQR_INSTALL') },
    { code: 'KHQR_REPLACE', label: 'KHQR Replace', n: raw.khqrReplace, pts: raw.khqrReplace * rulePts(ruleMap, 'KHQR_REPLACE') },
    { code: 'KHQR_PRINT_LAMINATE', label: 'KHQR Print & Laminate', n: raw.khqrInstall + raw.khqrReplace, pts: (raw.khqrInstall + raw.khqrReplace) * rulePts(ruleMap, 'KHQR_PRINT_LAMINATE') },
    { code: 'CC_PRIMARY', label: 'CC Primary', n: raw.ccPrimary, pts: raw.ccPrimary * rulePts(ruleMap, 'CC_PRIMARY') },
    { code: 'CC_SUPP', label: 'CC Supp.', n: raw.ccSupp, pts: raw.ccSupp * rulePts(ruleMap, 'CC_SUPP') },
  ].filter((c) => ruleMap.size === 0 || ruleMap.has(c.code));
  for (const [code, n] of Object.entries(raw.extra || {})) {
    if (!n || code === 'POS_MAINT' || code === 'SB_MAINTENANCE' || (ruleMap.size > 0 && !ruleMap.has(code))) continue;
    const rule = ruleMap.get(code);
    const label = rule?.subCategory || code.replace(/^MV_|^POS_|^SB_/, '').replace(/_/g, ' ');
    const pts = n * (rulePts(ruleMap, code) || (rule?.points ?? 1));
    cells.push({ code, label, n, pts });
  }
  if (!isTasks) {
    const adjBooth = Math.round((Number(raw.adjBooth) || 0) * 100) / 100;
    const adjStandby = Math.round(((Number(raw.adjPts) || 0) - adjBooth) * 100) / 100;
    if (adjBooth !== 0) {
      cells.push({
        code: 'BOOTH_ADJ',
        label: 'Booth Event Adj.',
        n: 0,
        pts: adjBooth,
        isAdj: true,
        title: 'Points adjustment so Booth Event days count max(booth rate, shared/own shift points)',
      });
    }
    if (adjStandby !== 0) {
      cells.push({
        code: 'BOOTH_STANDBY_ADJ',
        label: 'Standby VIP Adj.',
        n: 0,
        pts: adjStandby,
        isAdj: true,
        title: 'Points adjustment so Standby VIP shifts count max(standby rate, own shift points)',
      });
    }
  }
  // (27 Dec 2026) a task that would read 0 is left out
  const shown = cells.filter((c) => Math.abs(isTasks ? c.n : c.pts) >= 0.005);
  if (!shown.length) return <p className="text-xs text-slate-500 py-1">{isTasks ? 'No tasks in this period.' : 'No points in this period.'}</p>;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
      {shown.map((c) => {
        const isHi = highlightCode === c.code;
        return (
          <div
            key={c.code}
            title={c.title}
            className={`rounded-lg border px-2.5 py-1.5 transition-colors ${
              isHi
                ? 'border-[#1d5c55] bg-[#eaf4f2] ring-1 ring-[#1d5c55]/25'
                : c.isAdj
                  ? 'border-amber-200/80 bg-amber-50/50'
                  : 'border-slate-200 bg-white'
            }`}
          >
            <div className={`text-[10px] uppercase tracking-wider ${isHi ? 'text-[#1d5c55] font-semibold' : c.isAdj ? 'text-amber-700 font-medium' : 'text-slate-500'}`}>{c.label}</div>
            <div className={`text-xs font-semibold tabular-nums mt-0.5 ${isHi ? 'text-[#1d5c55]' : c.isAdj ? 'text-amber-900' : 'text-slate-900'}`}>
              {isTasks ? (
                <>{fmtInt(c.n)} <span className={`text-[10.5px] font-normal ${isHi ? 'text-[#1d5c55]/80' : 'text-slate-500'}`}>tasks</span></>
              ) : (
                <>{c.isAdj && c.pts > 0 ? `+${fmtPts(c.pts)}` : fmtPts(c.pts)} <span className={`text-[10.5px] font-normal ${isHi ? 'text-[#1d5c55]/80' : c.isAdj ? 'text-amber-700/80' : 'text-slate-500'}`}>pts</span></>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * (3 Dec 2026, speed) The search box keeps its own text, so every key shows at once; the page (hundreds of rows,
 * charts) follows 160 ms after the last key, as a background update. A change from outside (Clear filters) is shown.
 */
export const KpiSearchInput = React.memo(function KpiSearchInput({ value, onCommit, label = 'Search branch or staff', placeholder = 'Search branch or staff…' }: { value: string; onCommit: (v: string) => void; label?: string; placeholder?: string }) {
  const [text, setText] = useState(value);
  const [, startSearch] = useTransition();
  const timer = useRef<number | null>(null);
  const sent = useRef(value);
  useEffect(() => {
    if (value !== sent.current) { sent.current = value; setText(value); }
  }, [value]);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const commit = (v: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      sent.current = v;
      startSearch(() => onCommit(v));
    }, v ? 160 : 0);
  };
  return (
    <input
      aria-label={label}
      value={text}
      onChange={(e) => { setText(e.target.value); commit(e.target.value); }}
      onKeyDown={(e) => { if (e.key === 'Enter') { if (timer.current) window.clearTimeout(timer.current); timer.current = null; sent.current = text; startSearch(() => onCommit(text)); } }}
      placeholder={placeholder}
      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200/90 bg-slate-50/70 focus:bg-white outline-none focus:border-slate-400 text-slate-800 placeholder:text-slate-400 font-medium transition"
    />
  );
});
