import React, { useId, useMemo } from 'react';
import { buildSmoothSparkPaths, type KpiSparkSummary } from '../../utils/sparkPath';

export const KpiMiniSparkline: React.FC<{
  metricId: string;
  summary: KpiSparkSummary;
  cardBgHex: string;
}> = React.memo(({ metricId, summary, cardBgHex }) => {
  const reactId = useId();
  const gradId = `kpi-spark-${metricId}-${reactId}`.replace(/[^\w-]/g, '');
  const { linePath, areaPath, lastX, lastY } = useMemo(
    () => buildSmoothSparkPaths(summary.values, 100, 36),
    [summary.values]
  );

  return (
    <svg
      viewBox="0 0 100 36"
      className="w-[88px] sm:w-[98px] h-[36px] shrink-0 overflow-visible select-none"
      data-kpi-sparkline={metricId}
      aria-label={summary.tooltip}
      role="img"
    >
      <title>{summary.tooltip}</title>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={summary.colorHex} stopOpacity={0.28} />
          <stop offset="100%" stopColor={summary.colorHex} stopOpacity={0.01} />
        </linearGradient>
      </defs>
      {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke={summary.colorHex}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={summary.direction === 'flat' ? '3 3' : undefined}
        />
      )}
      <circle
        cx={lastX}
        cy={lastY}
        r={3}
        fill={summary.colorHex}
        stroke={cardBgHex}
        strokeWidth={1.5}
      />
    </svg>
  );
});
KpiMiniSparkline.displayName = 'KpiMiniSparkline';
