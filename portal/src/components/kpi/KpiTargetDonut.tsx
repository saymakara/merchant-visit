// (22 Dec 2026, refactor) Moved unchanged from KpiPerformanceTab.tsx (was one 9,556-line file).
import React, { useState } from 'react';
import { buildAnnularArcPath } from '../Charts';
import { ChevronDown } from 'lucide-react';
import { fmtMonth, fmtPts } from './kpiShared';

export interface KpiTargetComparisonDonutProps {
  periodLabel: string;
  targetLabel: string;
  actualPoints: number;
  targetPoints: number;
  showPacing: boolean;
  pacingRatio: number;
  elapsedWorkDays: number;
  totalWorkDays: number;
  selectedMonth?: string;
  monthOptions?: string[];
  onSelectMonth?: (ym: string) => void;
}

export const KT_VB_W = 592;
export const KT_VB_H = 348;
export const KT_CX = 296;
export const KT_CY = 174;
export const KT_R_INNER = 88;
export const KT_R_OUTER = 104;
export const KT_R_TRACK = (KT_R_INNER + KT_R_OUTER) / 2;
export const KT_TRACK_W = KT_R_OUTER - KT_R_INNER;
export const KT_R_TICK = KT_R_OUTER + 5;

export const KpiTargetComparisonDonut = React.memo<KpiTargetComparisonDonutProps>(({
  periodLabel,
  targetLabel,
  actualPoints,
  targetPoints,
  showPacing,
  pacingRatio,
  elapsedWorkDays,
  totalWorkDays,
  selectedMonth,
  monthOptions,
  onSelectMonth,
}) => {
  const [hoveredKey, setHoveredKey] = useState<'actual' | 'remaining' | 'pace' | 'target' | null>(null);
  const safeTarget = Math.max(0, targetPoints);
  const safeActual = Math.max(0, actualPoints);
  const gapPts = Math.max(0, safeTarget - safeActual);
  const surplusPts = Math.max(0, safeActual - safeTarget);
  const isMet = safeTarget > 0 && safeActual >= safeTarget;
  const achievementPct = safeTarget > 0 ? Math.min(999, Math.round((safeActual / safeTarget) * 1000) / 10) : 0;
  const gapPct = safeTarget > 0 ? Math.max(0, Math.round((gapPts / safeTarget) * 1000) / 10) : 0;

  const effectivePaceRatio = showPacing ? Math.min(1, Math.max(0.01, pacingRatio)) : 1;
  const expectedPacePct = Math.round(effectivePaceRatio * 1000) / 10;
  const expectedPacePts = Math.round(safeTarget * effectivePaceRatio * 10) / 10;

  const actualColor = isMet ? '#2d6a4f' : '#155484';
  const paceColor = isMet ? '#10b981' : '#7ca2c1';
  const remainingColor = '#94a3b8';
  const remainingArcColor = '#EAECEF';
  const actualFrac = safeTarget > 0 ? Math.min(1, safeActual / safeTarget) : 0;
  const paceFrac = showPacing ? Math.min(1, Math.max(0.01, effectivePaceRatio)) : 1;

  interface DonutSlice {
    key: 'actual' | 'pace' | 'remaining';
    f0: number;
    f1: number;
    color: string;
    title: string;
  }

  const ringSlices: DonutSlice[] = (() => {
    if (safeTarget <= 0 || actualFrac <= 0.002) {
      if (showPacing && paceFrac < 0.998) {
        return [
          {
            key: 'pace',
            f0: 0,
            f1: paceFrac,
            color: paceColor,
            title: `Expected Pace (Day ${elapsedWorkDays}/${totalWorkDays}): ${expectedPacePct}% (${fmtPts(expectedPacePts)} pts)`,
          },
          {
            key: 'remaining',
            f0: paceFrac,
            f1: 1,
            color: remainingArcColor,
            title: `Remaining to Target: ${fmtPts(gapPts)} / ${fmtPts(safeTarget)} pts (${gapPct}% left)`,
          },
        ];
      }
      return [
        {
          key: 'remaining',
          f0: 0,
          f1: 1,
          color: remainingArcColor,
          title: `Remaining to Target: ${fmtPts(gapPts)} / ${fmtPts(safeTarget)} pts`,
        },
      ];
    }

    if (isMet || actualFrac >= 0.998) {
      return [
        {
          key: 'actual',
          f0: 0,
          f1: 1,
          color: actualColor,
          title: `Actual Achievement: ${fmtPts(safeActual)} pts (${achievementPct}% of ${fmtPts(safeTarget)} target)`,
        },
      ];
    }

    const out: DonutSlice[] = [];
    if (showPacing && actualFrac < paceFrac - 0.004) {
      // Behind pace: Actual (navy) | Pace Gap (amber) | Remaining Beyond Pace (soft pearl)
      out.push({
        key: 'actual',
        f0: 0,
        f1: actualFrac,
        color: actualColor,
        title: `Actual Achievement: ${fmtPts(safeActual)} pts (${achievementPct}% of ${fmtPts(safeTarget)} target)`,
      });
      out.push({
        key: 'pace',
        f0: actualFrac,
        f1: paceFrac,
        color: paceColor,
        title: `Pace Gap to Day ${elapsedWorkDays}/${totalWorkDays}: ${fmtPts(Math.max(0, expectedPacePts - safeActual))} pts (${expectedPacePct}% expected)`,
      });
      if (1 - paceFrac > 0.004) {
        out.push({
          key: 'remaining',
          f0: paceFrac,
          f1: 1,
          color: remainingArcColor,
          title: `Remaining Beyond Pace: ${fmtPts(gapPts)} / ${fmtPts(safeTarget)} pts (${gapPct}% total left)`,
        });
      }
    } else if (showPacing && actualFrac > paceFrac + 0.004) {
      // Ahead of pace: Expected Pace (0 -> paceFrac, glacier steel) | Actual Lead Beyond Pace (paceFrac -> actualFrac, navy) | Remaining (soft pearl)
      out.push({
        key: 'pace',
        f0: 0,
        f1: paceFrac,
        color: paceColor,
        title: `Expected Pace (Day ${elapsedWorkDays}/${totalWorkDays}): ${expectedPacePct}% (${fmtPts(expectedPacePts)} pts)`,
      });
      out.push({
        key: 'actual',
        f0: paceFrac,
        f1: actualFrac,
        color: actualColor,
        title: `Actual Achievement: ${fmtPts(safeActual)} pts (${achievementPct}% of ${fmtPts(safeTarget)} target · +${fmtPts(safeActual - expectedPacePts)} pts ahead of pace)`,
      });
      out.push({
        key: 'remaining',
        f0: actualFrac,
        f1: 1,
        color: remainingArcColor,
        title: `Remaining to Target: ${fmtPts(gapPts)} / ${fmtPts(safeTarget)} pts (${gapPct}% left)`,
      });
    } else {
      out.push({
        key: 'actual',
        f0: 0,
        f1: actualFrac,
        color: actualColor,
        title: `Actual Achievement: ${fmtPts(safeActual)} pts (${achievementPct}% of ${fmtPts(safeTarget)} target)`,
      });
      out.push({
        key: 'remaining',
        f0: actualFrac,
        f1: 1,
        color: remainingArcColor,
        title: `Remaining to Target: ${fmtPts(gapPts)} / ${fmtPts(safeTarget)} pts (${gapPct}% left)`,
      });
    }
    return out;
  })();

  const targetTitle = targetLabel === 'Monthly target' ? 'Monthly Target' : targetLabel;

  interface KpiCalloutSpec {
    key: 'actual' | 'pace' | 'remaining';
    rowKey: 'actual' | 'pace' | 'target';
    label: string;
    pctText: string;
    subText: string;
    color: string;
    pctColor: string;
    midFrac: number;
  }

  const calloutSpecs: KpiCalloutSpec[] = (() => {
    const sliceMid = (k: 'actual' | 'pace' | 'remaining', fallbackFrac: number) => {
      const s = ringSlices.find((sl) => sl.key === k);
      return s ? (s.f0 + s.f1) / 2 : fallbackFrac;
    };
    const specs: KpiCalloutSpec[] = [
      {
        key: 'actual',
        rowKey: 'actual',
        label: 'Actual',
        pctText: `${achievementPct}%`,
        subText: `${fmtPts(safeActual)} pts`,
        color: actualColor,
        pctColor: isMet ? '#047857' : '#1e6091',
        midFrac: isMet ? 0.25 : sliceMid('actual', Math.max(0.08, actualFrac / 2)),
      },
    ];
    if (showPacing) {
      specs.push({
        key: 'pace',
        rowKey: 'pace',
        label: `Pace (Day ${elapsedWorkDays}/${totalWorkDays})`,
        pctText: `${expectedPacePct}%`,
        subText: `${fmtPts(expectedPacePts)} pts`,
        color: paceColor,
        pctColor: isMet ? '#047857' : '#476d8c',
        midFrac: sliceMid('pace', Math.min(0.92, effectivePaceRatio)),
      });
    }
    specs.push({
      key: 'remaining',
      rowKey: 'target',
      label: isMet ? 'Surplus' : 'Remaining',
      pctText: isMet ? `+${fmtPts(surplusPts)}` : `${gapPct}%`,
      subText: isMet ? 'above target' : `${fmtPts(gapPts)} left`,
      color: isMet ? '#10b981' : remainingColor,
      pctColor: isMet ? '#047857' : '#475569',
      midFrac: isMet ? 0.85 : sliceMid('remaining', 0.9),
    });
    return specs;
  })();

  const calloutLayouts = (() => {
    const items = calloutSpecs.map((spec) => {
      const midAngle = -Math.PI / 2 + spec.midFrac * Math.PI * 2;
      const sx = KT_CX + KT_R_TICK * Math.cos(midAngle);
      const sy = KT_CY + KT_R_TICK * Math.sin(midAngle);
      const side: 'left' | 'right' = Math.cos(midAngle) >= 0 ? 'right' : 'left';
      const targetY = KT_CY + (KT_R_OUTER + 28) * Math.sin(midAngle);
      return { spec, sx, sy, side, targetY };
    });

    const CALLOUT_H = 38;
    const MIN_GAP = 52;
    const Y_MIN = 32;
    const Y_MAX = KT_VB_H - 32;

    const placeSide = (side: 'left' | 'right') => {
      const group = items
        .filter((it) => it.side === side)
        .sort((a, b) => a.targetY - b.targetY);
      if (!group.length) return [];

      const ys = group.map((g) => Math.max(Y_MIN, Math.min(Y_MAX, g.targetY)));
      for (let i = 1; i < ys.length; i++) {
        if (ys[i] - ys[i - 1] < MIN_GAP) ys[i] = ys[i - 1] + MIN_GAP;
      }
      if (ys[ys.length - 1] > Y_MAX) {
        ys[ys.length - 1] = Y_MAX;
        for (let i = ys.length - 2; i >= 0; i--) {
          if (ys[i + 1] - ys[i] < MIN_GAP) ys[i] = ys[i + 1] - MIN_GAP;
        }
      }
      for (let i = 0; i < ys.length; i++) {
        ys[i] = Math.max(Y_MIN, Math.min(Y_MAX, ys[i]));
      }

      return group.map((g, i) => {
        const ey = ys[i];
        const dyNearest =
          ey + CALLOUT_H / 2 < KT_CY
            ? KT_CY - (ey + CALLOUT_H / 2)
            : ey - CALLOUT_H / 2 > KT_CY
              ? ey - CALLOUT_H / 2 - KT_CY
              : 0;
        const minRingR = KT_R_TICK + 4;
        const clearDx =
          dyNearest >= minRingR
            ? 32
            : Math.sqrt(Math.max(0, minRingR * minRingR - dyNearest * dyNearest));
        const rawEx =
          side === 'left'
            ? Math.min(g.sx - 24, KT_CX - clearDx - 20)
            : Math.max(g.sx + 28, KT_CX + clearDx + 24);
        const ex =
          side === 'left'
            ? Math.max(168, Math.min(KT_CX - 28, rawEx))
            : Math.min(KT_VB_W - 164, Math.max(KT_CX + 28, rawEx));
        const qpx =
          side === 'left'
            ? Math.min(g.sx - 6, ex + 10)
            : Math.max(g.sx + 6, ex - 10);
        return { ...g, qpx, qpy: ey, ex, ey };
      });
    };

    return [...placeSide('left'), ...placeSide('right')];
  })();

  const isTargetHovered = hoveredKey === 'remaining' || hoveredKey === 'target';
  const centerReadout = (() => {
    if (hoveredKey === 'actual') {
      return {
        pct: `${achievementPct}%`,
        top: 'ACTUAL',
        sub: `${fmtPts(safeActual)} pts`,
        dot: actualColor,
        pillCls: 'bg-slate-100/95 text-slate-700',
      };
    }
    if (hoveredKey === 'pace') {
      return {
        pct: `${expectedPacePct}%`,
        top: showPacing ? `PACE · DAY ${elapsedWorkDays}/${totalWorkDays}` : 'TARGET PACE',
        sub: `${fmtPts(expectedPacePts)} pts`,
        dot: paceColor,
        pillCls: isMet ? 'bg-emerald-50 text-emerald-700' : 'bg-[#7ca2c1]/15 text-[#476d8c]',
      };
    }
    if (isTargetHovered) {
      return {
        pct: isMet ? `+${fmtPts(surplusPts)}` : `${gapPct}%`,
        top: isMet ? 'SURPLUS' : 'REMAINING',
        sub: `${fmtPts(gapPts)} left`,
        dot: isMet ? '#10b981' : remainingColor,
        pillCls: 'bg-slate-100/95 text-slate-700',
      };
    }
    return {
      pct: fmtPts(safeTarget),
      top: targetTitle.toUpperCase(),
      sub: '',
      dot: actualColor,
      pillCls: '',
    };
  })();

  const centerPctSizeCls =
    centerReadout.pct.length >= 8
      ? 'text-[16px] @[340px]:text-[20px] @[440px]:text-[24px]'
      : centerReadout.pct.length >= 6
        ? 'text-[19px] @[340px]:text-[24px] @[440px]:text-[30px]'
        : 'text-[21px] @[340px]:text-[27px] @[440px]:text-[34px]';

  return (
    <div
      data-testid="kpi-target-donut-card"
      className="h-full flex-1 min-w-0 @container bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col justify-between"
    >
      <div className="px-4 sm:px-5 pt-4 pb-2 border-b border-slate-100">
        <div className="min-w-0 flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-slate-900 truncate">
            {targetTitle} vs Actual Achievement{' '}
            <span className="text-slate-400 font-normal">· {periodLabel}</span>
          </h3>
          {monthOptions && monthOptions.length > 0 && selectedMonth && onSelectMonth && (
            <div className="relative inline-flex items-center shrink-0">
              <select
                aria-label="Select month for Monthly Target"
                value={selectedMonth}
                onChange={(e) => onSelectMonth(e.target.value)}
                className="appearance-none h-[28px] pl-2.5 pr-6 rounded-full text-[11px] font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/90 outline-none cursor-pointer transition-colors leading-none"
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {fmtMonth(m)}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-hidden />
            </div>
          )}
        </div>
        <p className="text-[11px] text-slate-500 truncate mt-0.5">
          Achievement &amp; pace share · Target <span className="font-figure font-semibold text-slate-700">{fmtPts(safeTarget)} pts</span>
        </p>
      </div>

      <div className="px-1 sm:px-1.5 pt-1 pb-2 flex-1 flex items-center justify-center">
        {/* Dashboard-Style Slim Donut + Curved Leaders + 3 Floating Pill Callouts */}
        <div
          className="relative w-full max-w-[592px] aspect-[592/348] flex items-center justify-center"
          onMouseLeave={() => setHoveredKey(null)}
        >
          <svg
            viewBox={`0 0 ${KT_VB_W} ${KT_VB_H}`}
            className="w-full h-full overflow-visible"
            role="img"
            aria-label={`${targetTitle} vs Actual Achievement Donut: ${achievementPct}% achieved (${fmtPts(safeActual)} of ${fmtPts(safeTarget)} points), Expected pace ${expectedPacePct}%`}
            data-testid="kpi-target-donut-svg"
            onMouseLeave={() => setHoveredKey(null)}
          >
            {/* Recessed donut track */}
            <circle
              cx={KT_CX}
              cy={KT_CY}
              r={KT_R_TRACK}
              fill="none"
              stroke="rgba(15, 23, 42, 0.045)"
              strokeWidth={KT_TRACK_W}
            />

            {/* Sculpted separated annular sectors */}
            <g>
              {ringSlices.length === 1 ? (
                <circle
                  data-kpi-target-slice={ringSlices[0].key}
                  cx={KT_CX}
                  cy={KT_CY}
                  r={KT_R_TRACK}
                  fill="none"
                  stroke={ringSlices[0].color}
                  strokeWidth={hoveredKey === ringSlices[0].key ? KT_TRACK_W + 4 : KT_TRACK_W}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHoveredKey(ringSlices[0].key)}
                  onMouseLeave={() => setHoveredKey(null)}
                >
                  <title>{ringSlices[0].title}</title>
                </circle>
              ) : (
                ringSlices.map((sl) => {
                  const isActive = hoveredKey === sl.key || (hoveredKey === 'target' && sl.key === 'remaining');
                  const isDimmed = hoveredKey !== null && !isActive;
                  const spanRad = (sl.f1 - sl.f0) * Math.PI * 2;
                  const gapTrim = Math.min(0.036, spanRad * 0.22);
                  const startRad = -Math.PI / 2 + sl.f0 * Math.PI * 2 + gapTrim / 2;
                  const endRad = startRad + spanRad - gapTrim;
                  const rInner = isActive ? KT_R_INNER - 3 : KT_R_INNER;
                  const rOuter = isActive ? KT_R_OUTER + 4 : KT_R_OUTER;
                  const d = buildAnnularArcPath(KT_CX, KT_CY, rInner, rOuter, startRad, endRad);
                  return (
                    <path
                      key={sl.key}
                      data-kpi-target-slice={sl.key}
                      d={d}
                      fill={sl.key === 'remaining' && isActive ? '#94a3b8' : sl.color}
                      opacity={isDimmed ? 0.32 : 1}
                      style={{
                        filter: isActive ? `drop-shadow(0 4px 10px ${sl.color}55)` : undefined,
                        transition: 'opacity 150ms ease, filter 150ms ease',
                      }}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredKey(sl.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                    >
                      <title>{sl.title}</title>
                    </path>
                  );
                })
              )}
            </g>

            {/* Smooth curved Bezier leader lines anchored at slice rim */}
            {calloutLayouts.map((c) => {
              const isActive = hoveredKey === c.spec.key || (hoveredKey === 'target' && c.spec.key === 'remaining');
              const isDimmed = hoveredKey !== null && !isActive;
              return (
                <g
                  key={`leader-${c.spec.key}`}
                  opacity={isDimmed ? 0.24 : isActive ? 1 : 0.72}
                  style={{ transition: 'opacity 150ms ease' }}
                >
                  <path
                    d={`M ${c.sx.toFixed(1)} ${c.sy.toFixed(1)} Q ${c.qpx.toFixed(1)} ${c.qpy.toFixed(1)} ${c.ex.toFixed(1)} ${c.ey.toFixed(1)}`}
                    fill="none"
                    stroke={c.spec.color}
                    strokeWidth={isActive ? 1.85 : 1.35}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={c.sx}
                    cy={c.sy}
                    r={isActive ? 3.2 : 2.5}
                    fill={c.spec.color}
                  />
                </g>
              );
            })}

            {/* Elevated central frosted hub ring */}
            <circle
              cx={KT_CX}
              cy={KT_CY}
              r={KT_R_INNER - 5}
              fill="#ffffff"
              stroke="rgba(15, 23, 42, 0.08)"
              strokeWidth="1"
              onMouseEnter={() => setHoveredKey(null)}
            />
          </svg>

          {/* Center Interactive Focus Readout */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center pointer-events-none text-center px-1.5"
            style={{
              left: `${(KT_CX / KT_VB_W) * 100}%`,
              top: `${(KT_CY / KT_VB_H) * 100}%`,
              width: `${(((KT_R_INNER - 5) * 1.8) / KT_VB_W) * 100}%`,
            }}
          >
            <span className="inline-flex items-center gap-1 text-[7px] @[360px]:text-[8px] @[430px]:text-[9px] font-bold tracking-wide uppercase text-slate-500 whitespace-nowrap">
              <i
                className="w-1.5 h-1.5 rounded-full inline-block shrink-0"
                style={{ backgroundColor: centerReadout.dot }}
              />
              {centerReadout.top}
            </span>
            <span
              className={`font-bold font-figure leading-none tracking-tight mt-1 tabular-nums text-slate-900 ${centerPctSizeCls}`}
            >
              {centerReadout.pct}
            </span>
            {centerReadout.sub && (
              <span
                className={`text-[8.5px] @[360px]:text-[9.5px] @[430px]:text-[10.5px] font-figure font-semibold px-2 @[430px]:px-2.5 py-0.5 rounded-full mt-1.5 @[430px]:mt-2 tabular-nums whitespace-nowrap ${centerReadout.pillCls}`}
              >
                {centerReadout.sub}
              </span>
            )}
          </div>

          {/* 3 Floating Pill Callout Badges */}
          {calloutLayouts.map((c) => {
            const isActive = hoveredKey === c.spec.key || (hoveredKey === 'target' && c.spec.key === 'remaining');
            const isDimmed = hoveredKey !== null && !isActive;
            const posStyle: React.CSSProperties =
              c.side === 'left'
                ? {
                    right: `${((KT_VB_W - c.ex) / KT_VB_W) * 100}%`,
                    top: `${(c.ey / KT_VB_H) * 100}%`,
                    transform: 'translateY(-50%)',
                  }
                : {
                    left: `${(c.ex / KT_VB_W) * 100}%`,
                    top: `${(c.ey / KT_VB_H) * 100}%`,
                    transform: 'translateY(-50%)',
                  };

            return (
              <button
                key={c.spec.key}
                type="button"
                data-kpi-comparison-row={c.spec.rowKey}
                data-donut-callout={c.spec.key}
                onMouseEnter={() => setHoveredKey(c.spec.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onFocus={() => setHoveredKey(c.spec.key)}
                onBlur={() => setHoveredKey(null)}
                style={{
                  ...posStyle,
                  ...(isActive
                    ? {
                        borderColor: c.spec.color,
                        backgroundColor: '#ffffff',
                      }
                    : undefined),
                }}
                className={`absolute px-1.5 py-0.5 @[380px]:px-2 @[380px]:py-1 rounded-lg border transition-all duration-150 cursor-pointer flex flex-col items-start justify-center gap-0 text-left leading-tight ${
                  isActive
                    ? 'shadow-sm'
                    : 'bg-slate-50/95 border-slate-200/90 hover:bg-white shadow-[0_1px_3px_rgba(15,23,42,0.03)]'
                } ${isDimmed ? 'opacity-40' : ''}`}
              >
                <span className="inline-flex items-center gap-1 text-[8px] @[360px]:text-[8.5px] @[440px]:text-[9.5px] font-bold whitespace-nowrap text-slate-900">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: c.spec.color }} />
                  <span>{c.spec.label}</span>
                </span>
                <span className="text-[7.5px] @[360px]:text-[8px] @[440px]:text-[9px] font-figure font-semibold tabular-nums whitespace-nowrap pl-2.5 text-slate-500">
                  <strong className="font-bold" style={{ color: c.spec.pctColor }}>
                    {c.spec.pctText}
                  </strong>{' '}
                  · {c.spec.subText}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
