// (26 Dec 2026) The small trend line of the summary cards (Dashboard and KPI Performance). Moved unchanged from DashboardTab.tsx.
export type TrendDirection = 'up' | 'down' | 'flat';

export interface KpiSparkSummary {
  values: number[];
  direction: TrendDirection;
  badgeText: string;
  colorHex: string;
  tooltip: string;
}

export function buildSmoothSparkPaths(values: number[], width = 100, height = 36): {
  linePath: string;
  areaPath: string;
  lastX: number;
  lastY: number;
} {
  const padX = 3;
  const padTop = 5;
  const padBottom = 4;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal;

  const pts = values.map((v, idx) => {
    const x = padX + (values.length <= 1 ? innerW : (idx / (values.length - 1)) * innerW);
    const norm = span > 0 ? (v - minVal) / span : v > 0 ? 0.5 : 0.15;
    const y = padTop + (1 - norm) * innerH;
    return { x, y };
  });

  if (pts.length === 0) {
    return { linePath: '', areaPath: '', lastX: padX, lastY: height - padBottom };
  }
  if (pts.length === 1) {
    const p = pts[0];
    return {
      linePath: `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(width - padX).toFixed(1)} ${p.y.toFixed(1)}`,
      areaPath: `M ${p.x.toFixed(1)} ${height} L ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(width - padX).toFixed(1)} ${p.y.toFixed(1)} L ${(width - padX).toFixed(1)} ${height} Z`,
      lastX: width - padX,
      lastY: p.y,
    };
  }

  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  const clampY = (y: number) => Math.max(padTop, Math.min(height - padBottom, y));
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  const first = pts[0];
  const last = pts[pts.length - 1];
  const areaPath = `${d} L ${last.x.toFixed(2)} ${height} L ${first.x.toFixed(2)} ${height} Z`;
  return { linePath: d, areaPath, lastX: last.x, lastY: last.y };
}
