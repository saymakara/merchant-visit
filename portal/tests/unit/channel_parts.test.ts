// (25 Dec 2026) Channel Mix: the sub-categories add up to their channel. Run: npx tsx tests/unit/channel_parts.test.ts
import { channelParts, computeKpiPoints } from '../../src/utils/kpiPoints';
import type { KpiPointRule, KpiRawCounts } from '../../src/services/kpiService';
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const cats = ['POS Terminal', 'Sound Box', 'KHQR', 'Credit Card', 'Merchant Visit', 'Back Office'] as KpiPointRule['category'][];
const codes = ['POS_MAINT', 'POS_INACTIVE', 'POS_RETURN', 'POS_ADAPTOR', 'POS_OP_PAPER', 'SB_ADAPTOR', 'SB_MAINTENANCE', 'SB_OP_TRAIN', 'KHQR_X', 'CC_ONBOARD_FAIL', 'MV_KHQR_ISSUE', 'MV_BOOTH_EVENT_FULL_DAY', 'MV_BOOTH_EVENT_HALF_DAY', 'MV_ADD_DUAL_CCY', 'HO_REPORT', 'CUSTOM_1', 'POS_INSTALL'];
let seed = 7;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
let same = 0, hundred = 0, sorted = 0;
for (let t = 0; t < 500; t++) {
  const rules = new Map<string, KpiPointRule>();
  codes.forEach((code) => { if (rnd(4)) rules.set(code, { code, category: cats[rnd(6)], subCategory: 'Name of ' + code, description: '', points: rnd(4), unit: '', active: rnd(3) > 0, isSystem: false, sortOrder: 1, updatedBy: null, updatedAt: null }); });
  const c = Object.fromEntries(['posInstall', 'posReplace', 'posBattery', 'posMaint', 'posInactive', 'posReturn', 'posAdaptor', 'posStand', 'posDock', 'sbInstall', 'sbReplace', 'sbMaint', 'sbReturn', 'sbAdaptor', 'khqrInstall', 'khqrReplace', 'khqrMaterials', 'ccPrimary', 'ccSupp'].map((k) => [k, rnd(3) ? rnd(900) : 0])) as unknown as KpiRawCounts;
  c.extra = Object.fromEntries(codes.filter(() => rnd(2)).map((k) => [k, rnd(300)]));
  const p = channelParts(c, rules), k = computeKpiPoints(c, rules), sum = (l: { count: number }[]) => l.reduce((n, x) => n + x.count, 0);
  if (sum(p.khqr) === k.khqrTasks && sum(p.sb) === k.sbTasks && sum(p.pos) === k.posTasks && sum(p.mv) === k.mvTasks && sum(p.cc) === k.ccTasks) same++;
  if (Object.values(p).every((l) => !l.length || Math.round(l.reduce((n, x) => n + x.sharePct, 0) * 10) === 1000)) hundred++;
  if (Object.values(p).every((l) => l.every((x, i) => !i || l[i - 1].count >= x.count))) sorted++;
}
ok(same === 500, `parts add up to the channel's tasks (${same}/500 random cases)`);
ok(hundred === 500, `shares add up to 100.0% (${hundred}/500)`);
ok(sorted === 500, `largest first (${sorted}/500)`);
const e = channelParts({ posInstall: 0, posReplace: 0, posBattery: 0, sbInstall: 0, sbReplace: 0, sbMaint: 0, sbReturn: 0, khqrInstall: 3, khqrReplace: 1, khqrMaterials: 9, ccPrimary: 0, ccSupp: 0 }, new Map());
ok(e.pos.length === 0 && e.khqr[0].sharePct === 75 && e.khqr[0].label === 'KHQR New Installation', 'no tasks gives no rows; names work without rules');
process.exit(fails ? 1 : 0);
