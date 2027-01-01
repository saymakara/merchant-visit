// (22 Dec 2026, refactor) Moved unchanged from KpiPerformanceTab.tsx (was one 9,556-line file).
import React from 'react';
import { Layers, Cpu, Volume2, QrCode, CreditCard, ClipboardList, Tent, Briefcase, UserCheck } from 'lucide-react';

import { KpiCategory, KpiPeriod, ppYmdOf, KpiPointRule, KpiRawCounts, computeKpiPoints, isBoothEventCode, isTeamLeadTaskCode, addExtraCounts, rulePts, KpiTimeBucketRaw } from '../../services/kpiService';
import { pastPts } from '../../utils/kpiPoints';
import { isHoTaskCode } from '../../services/hoSupportService';
import { todayPP, addDaysYmd } from '../../utils/time';

export { SPRING_ROW as SPRING } from '../../utils/animationRules';

export type KpiView = 'all' | 'branches' | 'staff' | 'timeline' | 'top10';
export type Granularity = 'daily' | 'weekly' | 'monthly' | 'quarterly';
export type KpiRating = 'Outstanding' | 'Meet Target' | 'Near/Below Target' | 'Needs Improvement' | 'Management (Exempt)';

export function getKpiRating(pct: number, isManagement = false): KpiRating {
  if (isManagement) return 'Management (Exempt)';
  if (pct >= 120) return 'Outstanding';
  if (pct >= 100) return 'Meet Target';
  if (pct >= 70) return 'Near/Below Target';
  return 'Needs Improvement';
}

// (27 Nov 2026) name and branch get the room (shown in full), figures are narrower, Status fits its widest label
export const KPI_BRANCH_GRID =
  'grid items-center gap-x-1.5 grid-cols-[24px_minmax(150px,1.7fr)_minmax(40px,0.32fr)_minmax(50px,0.56fr)_minmax(50px,0.56fr)_minmax(50px,0.56fr)_minmax(50px,0.56fr)_minmax(62px,0.58fr)_minmax(54px,0.58fr)_minmax(50px,0.52fr)_minmax(44px,0.42fr)_minmax(58px,0.6fr)_minmax(50px,0.44fr)_minmax(142px,0.95fr)_14px]';
export const KPI_BRANCH_TASK_GRID =
  'grid items-center gap-x-1.5 grid-cols-[24px_minmax(145px,1.6fr)_minmax(40px,0.32fr)_minmax(86px,0.75fr)_minmax(48px,0.52fr)_minmax(48px,0.52fr)_minmax(48px,0.52fr)_minmax(48px,0.52fr)_minmax(58px,0.55fr)_minmax(52px,0.54fr)_minmax(48px,0.5fr)_minmax(44px,0.42fr)_minmax(56px,0.58fr)_minmax(50px,0.44fr)_minmax(136px,0.9fr)_14px]';

export const KPI_STAFF_GRID =
  'grid items-center gap-x-1.5 grid-cols-[24px_minmax(145px,1.55fr)_minmax(58px,0.48fr)_minmax(120px,1.3fr)_minmax(48px,0.54fr)_minmax(48px,0.54fr)_minmax(48px,0.54fr)_minmax(48px,0.54fr)_minmax(62px,0.58fr)_minmax(52px,0.56fr)_minmax(42px,0.42fr)_minmax(56px,0.58fr)_minmax(50px,0.44fr)_minmax(142px,0.95fr)_14px]';
export const KPI_STAFF_TASK_GRID =
  'grid items-center gap-x-1.5 grid-cols-[24px_minmax(138px,1.45fr)_minmax(56px,0.46fr)_minmax(112px,1.18fr)_minmax(86px,0.75fr)_minmax(46px,0.5fr)_minmax(46px,0.5fr)_minmax(46px,0.5fr)_minmax(46px,0.5fr)_minmax(58px,0.54fr)_minmax(50px,0.52fr)_minmax(42px,0.42fr)_minmax(56px,0.56fr)_minmax(50px,0.44fr)_minmax(136px,0.9fr)_14px]';

// Balanced proportional column widths for Top 10 Leaderboard tables (100% total prevents oversized text-column voids)
export const TOP10_STAFF_COL_WIDTHS = [
  '2.5%', '10%', '4.5%', '12%', '6%',
  '8%', '7.6%', '7.2%', '7.8%', '8%', '7.4%',
  '6.6%', '6.2%', '6.2%',
] as const;

export const TOP10_BRANCH_COL_WIDTHS = [
  '2.5%', '12%', '6%', '6%',
  '8%', '7.6%', '7.2%', '7.8%', '8%', '7.4%',
  '7.5%', '7%', '6.5%', '6.5%',
] as const;

/** (27 Nov 2026) Booth Event is shown as its own category on this page (on the server it is a Merchant Visit task). */
export type KpiViewCategory = KpiCategory | 'Booth Event' | 'Back Office' | 'Zone-Lead';
export const SPLIT_BOOTH = { splitBooth: true } as const;

export const CAT_COLORS: Record<KpiViewCategory, { hex: string; badge: string; bar: string; dot: string; Icon: React.ElementType }> = {
  'POS Terminal': { hex: '#184e77', badge: 'bg-[#184e77]/10 text-[#184e77] border-[#184e77]/20 font-semibold', bar: 'bg-[#184e77]', dot: 'bg-[#184e77]', Icon: Cpu },
  'Sound Box': { hex: '#4F518C', badge: 'bg-[#4F518C]/10 text-[#4F518C] border-[#4F518C]/20', bar: 'bg-[#4F518C]', dot: 'bg-[#4F518C]', Icon: Volume2 },
  KHQR: { hex: '#1e6091', badge: 'bg-[#1e6091]/10 text-[#1e6091] border-[#1e6091]/20', bar: 'bg-[#1e6091]', dot: 'bg-[#1e6091]', Icon: QrCode },
  'Credit Card': { hex: '#f59e0b', badge: 'bg-amber-50 text-amber-700 border-amber-200/90', bar: 'bg-[#f59e0b]', dot: 'bg-[#f59e0b]', Icon: CreditCard },
  'Merchant Visit': { hex: '#2d6a4f', badge: 'bg-[#2d6a4f]/10 text-[#2d6a4f] border-[#2d6a4f]/20 font-semibold', bar: 'bg-[#2d6a4f]', dot: 'bg-[#2d6a4f]', Icon: ClipboardList },
  'Booth Event': { hex: '#b5446e', badge: 'bg-[#b5446e]/10 text-[#b5446e] border-[#b5446e]/20 font-semibold', bar: 'bg-[#b5446e]', dot: 'bg-[#b5446e]', Icon: Tent },
  'Back Office': { hex: '#64748b', badge: 'bg-slate-50 text-slate-600 border-slate-200', bar: 'bg-slate-500', dot: 'bg-slate-500', Icon: Briefcase },
  'Zone-Lead': { hex: '#2f7f86', badge: 'bg-[#2f7f86]/10 text-[#2f7f86] border-[#2f7f86]/20', bar: 'bg-[#2f7f86]', dot: 'bg-[#2f7f86]', Icon: UserCheck },
  Other: { hex: '#64748b', badge: 'bg-slate-50 text-slate-600 border-slate-200', bar: 'bg-slate-500', dot: 'bg-slate-500', Icon: Layers },
};

export const isPointsOnlyBonusRule = (code: string): boolean =>
  code === 'KHQR_PRINT_LAMINATE' || code === 'KHQR_MATERIAL';

export const subCatTaskVolume = (sc: { code: string; count: number }): number =>
  isPointsOnlyBonusRule(sc.code) ? 0 : sc.count;

export const formatSubCatSharePct = (v: number): string =>
  v >= 1 ? `${Math.round(v)}%` : v > 0 ? `${v.toFixed(1)}%` : '0%';

/** Largest-remainder integer percentages so non-zero items always sum to exactly 100%. */
export function allocateShares100(values: number[]): number[] {
  const positive = values.map((v) => Math.max(0, v));
  const total = positive.reduce((a, b) => a + b, 0);
  if (total <= 0) return positive.map(() => 0);
  const exact = positive.map((v) => (v / total) * 100);
  const floors = exact.map((e) => Math.floor(e));
  const rem = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e - floors[i], val: positive[i] }))
    .filter((x) => x.val > 0)
    .sort((a, b) => b.frac - a.frac || b.val - a.val);
  for (let k = 0; k < rem && k < order.length; k++) {
    floors[order[k].i] += 1;
  }
  return floors;
}

export const KPI_CAT_CARDS_ORDER_KEY = 'kpi_category_cards_order_v1';
const DEFAULT_KPI_CAT_ORDER: KpiViewCategory[] = [
  'KHQR',
  'Booth Event',
  'Sound Box',
  'POS Terminal',
  'Merchant Visit',
  'Credit Card',
];

export function loadKpiCatOrder(): KpiViewCategory[] {
  try {
    const raw = localStorage.getItem(KPI_CAT_CARDS_ORDER_KEY);
    if (!raw) return DEFAULT_KPI_CAT_ORDER;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const kept = parsed.filter((c): c is KpiViewCategory => DEFAULT_KPI_CAT_ORDER.includes(c));
      const uniqueKept = Array.from(new Set(kept));
      const missing = DEFAULT_KPI_CAT_ORDER.filter((c) => !uniqueKept.includes(c));
      if (uniqueKept.length > 0 && uniqueKept.length + missing.length === DEFAULT_KPI_CAT_ORDER.length) {
        return [...uniqueKept, ...missing];
      }
    }
  } catch { /* ignore */ }
  return DEFAULT_KPI_CAT_ORDER;
}

export interface PpDirMember {
  empId: string;
  name: string;
  branchId: string;
  position: string;
  role: string;
  isManagement: boolean;
  /** (3 Dec 2026) the branch / unit as written in the Merchant Visit Staff tab, used when the branch list has no name for it */
  branchName?: string;
  /** (3 Dec 2026) KPI role Special Shift (a Phnom Penh staff member shown under 100 Special Shift) */
  isSpecialShift?: boolean;
}

/** KPI Performance shows All staff, Phnom Penh branch staff only, or Special Shift staff only */
export type KpiRegionView = 'ALL' | 'PP' | 'SS';   // (3 Dec 2026) SS = Special Shift staff only
export const KPI_REGION_KEY = 'kpi_region_view_v1';
export const KPI_REGION_TABS: Array<{ id: KpiRegionView; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'PP', label: 'Phnom Penh' },
  { id: 'SS', label: 'Special Shift' },
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${MONTH_NAMES[m - 1] || m} ${y}`;
}
export function monthShortParts(ym: string): { shortMonth: string; year: string } {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return { shortMonth: ym, year: '' };
  return { shortMonth: MONTH_NAMES[m - 1] || String(m), year: String(y) };
}
export function emptyRawCounts(): KpiRawCounts {
  return {
    posInstall: 0, posReplace: 0, posBattery: 0,
    posInstallUnits: 0, posReplaceUnits: 0,
    sbInstall: 0, sbReplace: 0, sbMaint: 0, sbReturn: 0,
    sbInstallUnits: 0, sbReplaceUnits: 0,
    khqrInstall: 0, khqrReplace: 0, khqrMaterials: 0,
    ccPrimary: 0, ccSupp: 0,
    adjPts: 0,
    adjBooth: 0,
    boPos: 0, boSb: 0, boKhqr: 0, boCc: 0, boMv: 0,
    stPos: 0, stSb: 0, stKhqr: 0, stCc: 0,
    alPos: 0, alSb: 0,
  };
}
export function accumulateRawCounts(acc: KpiRawCounts, src: KpiRawCounts): void {
  acc.posInstall += src.posInstall || 0;
  acc.posReplace += src.posReplace || 0;
  acc.posBattery += src.posBattery || 0;
  acc.posInstallUnits = (acc.posInstallUnits || 0) + (src.posInstallUnits || 0);
  acc.posReplaceUnits = (acc.posReplaceUnits || 0) + (src.posReplaceUnits || 0);
  acc.sbInstall += src.sbInstall || 0;
  acc.sbReplace += src.sbReplace || 0;
  acc.sbInstallUnits = (acc.sbInstallUnits || 0) + (src.sbInstallUnits || 0);
  acc.sbReplaceUnits = (acc.sbReplaceUnits || 0) + (src.sbReplaceUnits || 0);
  acc.sbMaint += src.sbMaint || 0;
  acc.sbReturn += src.sbReturn || 0;
  acc.khqrInstall += src.khqrInstall || 0;
  acc.khqrReplace += src.khqrReplace || 0;
  acc.khqrMaterials += src.khqrMaterials || 0;
  acc.ccPrimary += src.ccPrimary || 0;
  acc.ccSupp += src.ccSupp || 0;
  acc.adjPts = (acc.adjPts || 0) + (src.adjPts || 0);
  acc.adjBooth = (acc.adjBooth || 0) + (src.adjBooth || 0);
  acc.boPos = (acc.boPos || 0) + (src.boPos || 0);
  acc.boSb = (acc.boSb || 0) + (src.boSb || 0);
  acc.boKhqr = (acc.boKhqr || 0) + (src.boKhqr || 0);
  acc.boCc = (acc.boCc || 0) + (src.boCc || 0);
  acc.boMv = (acc.boMv || 0) + (src.boMv || 0);
  acc.stPos = (acc.stPos || 0) + (src.stPos || 0);
  acc.stSb = (acc.stSb || 0) + (src.stSb || 0);
  acc.stKhqr = (acc.stKhqr || 0) + (src.stKhqr || 0);
  acc.stCc = (acc.stCc || 0) + (src.stCc || 0);
  acc.alPos = (acc.alPos || 0) + (src.alPos || 0);
  acc.alSb = (acc.alSb || 0) + (src.alSb || 0);
  addExtraCounts(acc, src);
}
export function pickCategoryKpiVal(
  pts: ReturnType<typeof computeKpiPoints>,
  cat: 'ALL' | KpiViewCategory,
  isTask: boolean
): number {
  switch (cat) {
    case 'POS Terminal': return isTask ? pts.posTasks : pts.posPoints;
    case 'Sound Box': return isTask ? pts.sbTasks : pts.sbPoints;
    case 'KHQR': return isTask ? pts.khqrTasks : pts.khqrPoints;
    case 'Credit Card': return isTask ? pts.ccTasks : pts.ccPoints;
    case 'Merchant Visit': return isTask ? pts.mvTasks : pts.mvPoints;
    case 'Booth Event': return isTask ? pts.boothTasks : pts.boothPoints;
    case 'Zone-Lead': return isTask ? pts.tlTasks : pts.tlPoints;
    default: return isTask ? pts.totalTasks : pts.totalPoints;
  }
}

interface SubCategoryItem {
  code: string;
  category: KpiViewCategory;
  label: string;
  count: number;
  unitPts: number;
  points: number;
  unit: string;
}

export const STATIC_SUBCATEGORY_DEFS: ReadonlyArray<{
  code: string;
  category: KpiViewCategory;
  defaultLabel: string;
  unit: string;
  getCount: (r: KpiRawCounts) => number;
}> = [
  { code: 'POS_INSTALL', category: 'POS Terminal', defaultLabel: 'POS New Installation', unit: 'submissions', getCount: (r) => r.posInstall || 0 },
  { code: 'POS_REPLACE', category: 'POS Terminal', defaultLabel: 'POS Replacement', unit: 'submissions', getCount: (r) => r.posReplace || 0 },
  { code: 'POS_BATTERY', category: 'POS Terminal', defaultLabel: 'POS Battery Replacement', unit: 'batteries', getCount: (r) => r.posBattery || 0 },
  { code: 'POS_MAINT', category: 'POS Terminal', defaultLabel: 'POS Operational Support', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_MAINT']) || Number(r.posMaint) || 0 },
  { code: 'POS_OP_INSPECT', category: 'POS Terminal', defaultLabel: 'POS Terminal Inspection', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_OP_INSPECT']) || 0 },
  { code: 'POS_OP_TRAIN', category: 'POS Terminal', defaultLabel: 'POS Refreshment Training', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_OP_TRAIN']) || 0 },
  { code: 'POS_OP_PAPER', category: 'POS Terminal', defaultLabel: 'Request Paper Roll', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_OP_PAPER']) || 0 },
  { code: 'POS_OP_ADD_MAT', category: 'POS Terminal', defaultLabel: 'Request Add Material', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_OP_ADD_MAT']) || 0 },
  { code: 'POS_OP_RET_MAT', category: 'POS Terminal', defaultLabel: 'Request Return Materials', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_OP_RET_MAT']) || 0 },
  { code: 'POS_OP_OTHERS', category: 'POS Terminal', defaultLabel: 'Others (POS Support)', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_OP_OTHERS']) || 0 },
  { code: 'POS_INACTIVE', category: 'POS Terminal', defaultLabel: 'POS In-Active Maintenance', unit: 'visits', getCount: (r) => Number(r.extra?.['POS_INACTIVE']) || Number(r.posInactive) || 0 },
  { code: 'POS_RETURN', category: 'POS Terminal', defaultLabel: 'POS Return & Terminate', unit: 'terminals', getCount: (r) => Number(r.extra?.['POS_RETURN']) || Number(r.posReturn) || 0 },
  { code: 'POS_ADAPTOR', category: 'POS Terminal', defaultLabel: 'POS AC Adaptor Delivery', unit: 'adaptors', getCount: (r) => Number(r.extra?.['POS_ADAPTOR']) || Number(r.posAdaptor) || 0 },
  { code: 'POS_STAND', category: 'POS Terminal', defaultLabel: 'POS Stand Setup', unit: 'stands', getCount: (r) => Number(r.extra?.['POS_STAND']) || Number(r.posStand) || 0 },
  { code: 'POS_DOCK', category: 'POS Terminal', defaultLabel: 'Charging Dock Installation', unit: 'docks', getCount: (r) => Number(r.extra?.['POS_DOCK']) || Number(r.posDock) || 0 },
  { code: 'SB_INSTALL', category: 'Sound Box', defaultLabel: 'Sound Box New Installation', unit: 'submissions', getCount: (r) => r.sbInstall || 0 },
  { code: 'SB_REPLACE', category: 'Sound Box', defaultLabel: 'Sound Box Replacement', unit: 'submissions', getCount: (r) => r.sbReplace || 0 },
  { code: 'SB_MAINTENANCE', category: 'Sound Box', defaultLabel: 'Sound Box Maintenance', unit: 'visits', getCount: (r) => Number(r.extra?.['SB_MAINTENANCE']) || 0 },
  { code: 'SB_MAINT', category: 'Sound Box', defaultLabel: 'Sound Box Operational Support', unit: 'visits', getCount: (r) => r.sbMaint || 0 },
  { code: 'SB_OP_INSPECT', category: 'Sound Box', defaultLabel: 'SB Inspection', unit: 'visits', getCount: (r) => Number(r.extra?.['SB_OP_INSPECT']) || 0 },
  { code: 'SB_OP_TRAIN', category: 'Sound Box', defaultLabel: 'SB Refresh Training', unit: 'visits', getCount: (r) => Number(r.extra?.['SB_OP_TRAIN']) || 0 },
  { code: 'SB_OP_BATTERY', category: 'Sound Box', defaultLabel: 'SB Battery Replacement', unit: 'batteries', getCount: (r) => Number(r.extra?.['SB_OP_BATTERY']) || 0 },
  { code: 'SB_OP_ADD_MAT', category: 'Sound Box', defaultLabel: 'Add Material', unit: 'visits', getCount: (r) => Number(r.extra?.['SB_OP_ADD_MAT']) || 0 },
  { code: 'SB_OP_RET_MAT', category: 'Sound Box', defaultLabel: 'Returns Material', unit: 'visits', getCount: (r) => Number(r.extra?.['SB_OP_RET_MAT']) || 0 },
  { code: 'SB_OP_OTHERS', category: 'Sound Box', defaultLabel: 'Others (SB Support)', unit: 'visits', getCount: (r) => Number(r.extra?.['SB_OP_OTHERS']) || 0 },
  { code: 'SB_RETURN', category: 'Sound Box', defaultLabel: 'Sound Box Return / Recovery', unit: 'units', getCount: (r) => r.sbReturn || 0 },
  { code: 'SB_ADAPTOR', category: 'Sound Box', defaultLabel: 'Sound Box AC Adaptor Delivery', unit: 'adaptors', getCount: (r) => Number(r.extra?.['SB_ADAPTOR']) || Number(r.sbAdaptor) || 0 },
  { code: 'KHQR_INSTALL', category: 'KHQR', defaultLabel: 'KHQR New Installation', unit: 'merchants', getCount: (r) => r.khqrInstall || 0 },
  { code: 'KHQR_REPLACE', category: 'KHQR', defaultLabel: 'KHQR Replacement', unit: 'merchants', getCount: (r) => r.khqrReplace || 0 },
  { code: 'KHQR_PRINT_LAMINATE', category: 'KHQR', defaultLabel: 'KHQR Print & Laminate', unit: 'submissions', getCount: (r) => (r.khqrInstall || 0) + (r.khqrReplace || 0) },
  { code: 'CC_PRIMARY', category: 'Credit Card', defaultLabel: 'Primary Credit Card Onboarded', unit: 'cards', getCount: (r) => r.ccPrimary || 0 },
  { code: 'CC_SUPP', category: 'Credit Card', defaultLabel: 'Supplementary Card Onboarded', unit: 'supp. cards', getCount: (r) => r.ccSupp || 0 },
  { code: 'CC_ONBOARD_FAIL', category: 'Credit Card', defaultLabel: 'Credit Card Onboarding Failed', unit: 'applications', getCount: (r) => Number(r.extra?.['CC_ONBOARD_FAIL']) || 0 },
];
export const STATIC_SUBCATEGORY_MAP = new Map(STATIC_SUBCATEGORY_DEFS.map((d) => [d.code, d]));

export function resolveTaskRuleCategory(code: string, ruleMap: Map<string, KpiPointRule>): KpiViewCategory {
  if (isBoothEventCode(code)) return 'Booth Event';
  if (isHoTaskCode(code)) return 'Back Office';
  if (isTeamLeadTaskCode(code)) return 'Zone-Lead';
  const stat = STATIC_SUBCATEGORY_MAP.get(code);
  if (stat) return stat.category;
  const rule = ruleMap.get(code);
  if (rule?.category) return rule.category;
  if (code.startsWith('MV_')) return 'Merchant Visit';
  if (code.startsWith('POS_')) return 'POS Terminal';
  if (code.startsWith('SB_')) return 'Sound Box';
  if (code.startsWith('KHQR_')) return 'KHQR';
  if (code.startsWith('CC_')) return 'Credit Card';
  return 'Other';
}

/** (1 Jan 2027) points of one task; a period with days before a change of points shows the average per task */
function taskPoints(r: KpiRawCounts, code: string, count: number, unitPts: number): { count: number; unitPts: number; points: number } {
  const past = pastPts(r, code), points = Math.round((count * unitPts + past) * 100) / 100;
  return { count, unitPts: past && count ? Math.round((points / count) * 100) / 100 : unitPts, points };
}

export function getTaskMetric(
  r: KpiRawCounts,
  code: string,
  ruleMap: Map<string, KpiPointRule>
): { count: number; points: number; unitPts: number } {
  if (!code || code === 'ALL') return { count: 0, points: 0, unitPts: 0 };
  const stat = STATIC_SUBCATEGORY_MAP.get(code);
  if (stat) {
    const count = stat.getCount(r);
    return taskPoints(r, code, count, rulePts(ruleMap, code));
  }
  const count = Number(r.extra?.[code]) || 0;
  const rule = ruleMap.get(code);
  const unitPts = isBoothEventCode(code)
    ? (rule && (rule.active || rule.points > 0) ? rule.points : 0)
    : (rulePts(ruleMap, code) || (rule?.points ?? 1));
  return taskPoints(r, code, count, unitPts);
}

export function buildSubCategoryItems(
  r: KpiRawCounts,
  ruleMap: Map<string, KpiPointRule>,
  includeAdjustments = true
): SubCategoryItem[] {
  const items: SubCategoryItem[] = [];
  if (ruleMap.size > 0) {
    // Mirror the exact rules configured in Settings -> KPI Rules
    ruleMap.forEach((rule, code) => {
      const stat = STATIC_SUBCATEGORY_MAP.get(code);
      const count = stat ? stat.getCount(r) : (Number(r.extra?.[code]) || 0);
      const unitPts = isBoothEventCode(code)
        ? (rule.active || rule.points > 0 ? rule.points : 0)
        : rulePts(ruleMap, code);
      items.push({
        code,
        category: resolveTaskRuleCategory(code, ruleMap),
        label: rule.subCategory || stat?.defaultLabel || code.replace(/^MV_|^POS_|^SB_/, '').replace(/_/g, ' '),
        ...taskPoints(r, code, count, unitPts),
        unit: stat?.unit || rule.unit || 'visits',
      });
    });
  } else {
    for (const def of STATIC_SUBCATEGORY_DEFS) {
      const count = def.getCount(r);
      const unitPts = rulePts(ruleMap, def.code);
      items.push({
        code: def.code,
        category: def.category,
        label: def.defaultLabel,
        ...taskPoints(r, def.code, count, unitPts),
        unit: def.unit,
      });
    }
  }
  if (includeAdjustments) {
    // (22 Nov 2026) Booth Event / Standby VIP: points adjustment for shared booth tags
    const adjBooth = Math.round((Number(r.adjBooth) || 0) * 100) / 100;
    const adj = Math.round(((Number(r.adjPts) || 0) - adjBooth - (Number(r.alPos) || 0) - (Number(r.alSb) || 0)) * 100) / 100;
    if (r.alPos) items.push({ code: 'ALLOW_POS', category: 'POS Terminal', label: 'Management Allowance', count: 0, unitPts: 0, points: Number(r.alPos), unit: 'points' });
    if (r.alSb) items.push({ code: 'ALLOW_SB', category: 'Sound Box', label: 'Management Allowance', count: 0, unitPts: 0, points: Number(r.alSb), unit: 'points' });
    if (adjBooth) items.push({ code: 'BOOTH_ADJ', category: 'Booth Event', label: 'Booth Event sharing (same Booth Tag)', count: 0, unitPts: 0, points: adjBooth, unit: 'points' });
    if (adj) items.push({ code: 'BOOTH_STANDBY_ADJ', category: 'Merchant Visit', label: 'Standby VIP adjustment', count: 0, unitPts: 0, points: adj, unit: 'points' });
  }
  return items
    .map((it) => ({ ...it, points: Math.round(it.points * 100) / 100 }))
    .sort((a, b) => b.points - a.points || b.count - a.count || a.label.localeCompare(b.label));
}
/** (27 Nov 2026) day tooltips: Merchant Visit without the Booth Event days, then the Booth Event days */
export function mvBoothNote(raw?: { mvTasks?: number; boothTasks?: number } | null): string {
  const booth = Number(raw?.boothTasks) || 0;
  const mv = Math.max(0, (Number(raw?.mvTasks) || 0) - booth);
  return `${mv > 0 ? ` · MV: ${mv}` : ''}${booth > 0 ? ` · Booth Event: ${booth}` : ''}`;
}
export function fmtShortDate(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!m || !d) return ymd;
  return `${MONTH_NAMES[m - 1] || parts[1]} ${String(d).padStart(2, '0')}`;
}

const NF_PTS = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });   // supports 2-decimal weights like 0.78
export const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
export const fmtPts = (n: number) => NF_PTS.format(round2(n));
const NF_INT = new Intl.NumberFormat('en-US');
export const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
export const fmtInt = (n: number) => NF_INT.format(n);

/**
 * (3 Dec 2026) Search: digits only = a Staff ID or a branch code (matches from the start: "105" finds branch 105 and
 * Staff IDs starting 105); anything else = name, ID, branch or position containing the text.
 */
export const OP_HALL_BRANCH_ID = 'OP_HALL';
export const isOperationalHallName = (s?: string | null): boolean => /^operational\s+hall$/i.test(String(s || '').trim());

const isCodeQuery = (q: string) => /^\d+$/.test(q);
export function matchStaffQuery(q: string, s: { staffId?: string; staffName?: string; branchId?: string; branchName?: string; position?: string }): boolean {
  if (!q) return true;
  if (isCodeQuery(q)) return String(s.staffId || '').startsWith(q) || String(fmtBranchCode(s.branchId)).startsWith(q);
  return `${s.staffId || ''} ${s.staffName || ''} ${fmtBranchCode(s.branchId)} ${s.branchName || ''} ${s.position || ''}`.toLowerCase().includes(q);
}
export function matchBranchQuery(q: string, branchId: string, branchName: string): boolean {
  if (!q) return true;
  if (isCodeQuery(q)) return String(fmtBranchCode(branchId)).startsWith(q);
  return `${fmtBranchCode(branchId)} ${branchName}`.toLowerCase().includes(q);
}

export function cleanBranchName(name: string, _stripSuffix = false): string {
  const base = (name || '')
    .replace(/^Code\s+\d+\s*[·-]\s*|^\d{3}\s*[-·]\s*/i, '')
    .trim();
  if (!base || base.toLowerCase() === 'unassigned') return 'Unassigned';
  if (/^head\s*office(\s+branch)?$/i.test(base)) return 'Head Office'; // (3 Dec 2026) Head Office is not a branch
  if (/^special\s+shift$/i.test(base)) return 'Special Shift'; // (3 Dec 2026) nor is Special Shift (code 100)
  if (isOperationalHallName(base)) return 'Operational Hall'; // (20 Dec 2026) Operational Hall stays separate from Head Office (code 100)
  if (/^Branch\s+\d+/i.test(base) || /\bbranch$/i.test(base)) {
    return base;
  }
  return `${base} Branch`;
}

export function fmtBranchLabel(branchId: string, branchName: string, _short = false): string {
  const clean = cleanBranchName(branchName);
  const code = fmtBranchCode(branchId);
  if (!code || code === '—') return clean;
  if (clean.endsWith(`(${code})`)) return clean;
  return `${clean} (${code})`;
}

/**
 * (3 Dec 2026) "524-Ponhea Kraek District Branch" -> code 524 + name; "Regional Support" -> no code + name.
 * A staff member whose branch is not (yet) in the portal's branch list still shows their own branch, never "Unassigned".
 */
export function splitBranchText(text?: string | null): { code: string; name: string } {
  const t = String(text || '').trim();
  const m = t.match(/^(\d{3})\s*[-·:]?\s*(.*)$/);
  return m ? { code: m[1], name: m[2].trim() } : { code: '', name: t };
}

/** the small line under a branch name: its code; a unit with no code (e.g. Regional Support): "No branch code" */
export function branchCodeLine(id?: string | null, name?: string | null): string {
  if (id === OP_HALL_BRANCH_ID) return '100';
  if (id && id !== 'UNASSIGNED' && id.toLowerCase() !== 'unassigned') return id;
  const n = String(name || '').trim();
  return n && n.toLowerCase() !== 'unassigned' ? 'No branch code' : 'Unassigned';
}

export function fmtBranchCode(id?: string | null): string {
  if (id === OP_HALL_BRANCH_ID) return '100';
  if (!id || id === 'UNASSIGNED' || id.toLowerCase() === 'unassigned') return '—';
  return id;
}

/**
 * Ensures that daily time-series data always contains every calendar date
 * in the requested period (or up to today), populating zero-activity placeholder
 * buckets so dates without data are never omitted from graphs and tables.
 */
export function buildDailyContiguousSeries(
  rawDaily: KpiTimeBucketRaw[] | undefined,
  period: KpiPeriod,
  range: { from: string | null; to: string | null }
): KpiTimeBucketRaw[] {
  const today = todayPP(); // 'YYYY-MM-DD'
  const map = new Map<string, KpiTimeBucketRaw>();
  let minRecorded: string | null = null;
  let maxRecorded: string | null = null;

  for (const row of rawDaily || []) {
    if (row && row.period) {
      map.set(row.period, row);
      if (!minRecorded || row.period < minRecorded) minRecorded = row.period;
      if (!maxRecorded || row.period > maxRecorded) maxRecorded = row.period;
    }
  }

  // Determine start date
  let startIso: string;
  if (range.from) {
    startIso = ppYmdOf(range.from);
  } else if (minRecorded) {
    startIso = minRecorded;
  } else {
    // Fallback: 29 days before today
    const [y, m, d] = today.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - 29);
    startIso = dt.toISOString().split('T')[0];
  }

  // Determine end date
  let endIso: string;
  if (range.to) {
    // range.to is an exclusive midnight (+07:00) boundary; subtract 1 calendar day
    endIso = addDaysYmd(ppYmdOf(range.to), -1);
  } else if (period === 'MONTH') {
    // Show the full calendar month (01 .. last day of month), matching Daily Volume
    const [sy, sm] = startIso.split('-').map(Number);
    const lastDay = new Date(Date.UTC(sy, sm, 0));
    endIso = lastDay.toISOString().split('T')[0];
  } else if (period === 'WEEK') {
    // Show entire week Monday through Sunday
    const [sy, sm, sd] = startIso.split('-').map(Number);
    const dt = new Date(Date.UTC(sy, sm - 1, sd));
    dt.setUTCDate(dt.getUTCDate() + 6);
    endIso = dt.toISOString().split('T')[0];
  } else {
    // Upper bound is at least today (or latest recorded date if in the future)
    endIso = maxRecorded && maxRecorded > today ? maxRecorded : today;
  }

  // Safety check: ensure startIso <= endIso
  if (startIso > endIso) {
    startIso = endIso;
  }

  // Generate contiguous dates from startIso to endIso
  const result: KpiTimeBucketRaw[] = [];
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));

  while (true) {
    const curIso = cur.toISOString().split('T')[0];
    const existing = map.get(curIso);
    if (existing) {
      result.push(existing);
    } else {
      result.push({
        period: curIso,
        activeBranches: 0,
        activeStaff: 0,
        posInstall: 0,
        posReplace: 0,
        posBattery: 0,
        sbInstall: 0,
        sbReplace: 0,
        sbMaint: 0,
        sbReturn: 0,
        khqrInstall: 0,
        khqrReplace: 0,
        khqrMaterials: 0,
        ccPrimary: 0,
        ccSupp: 0,
      });
    }

    if (curIso >= endIso) break;
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  // Return descending (newest first) to maintain compatibility with data.daily
  return result.reverse();
}

export type KpiMetricMode = 'points' | 'tasks';

export function remapMetricSortKey(key: string, next: KpiMetricMode, allowStaffPerRatio: boolean): string {
  if (next === 'tasks') {
    if (key === 'totalPoints') return 'totalTasks';
    if (key.endsWith('Points')) return key.replace(/Points$/, 'Tasks');
    if (allowStaffPerRatio && key === 'ptsPerStaff') return 'tasksPerStaff';
    return key;
  }
  if (key === 'totalTasks') return 'totalPoints';
  if (key.endsWith('Tasks')) return key.replace(/Tasks$/, 'Points');
  if (allowStaffPerRatio && key === 'tasksPerStaff') return 'ptsPerStaff';
  return key;
}
