import { colName, type XCell, type XRow, type XSheet } from './xlsx';
import { EVAL_PARTS, dayText, itemScore, lastDay, monthScores, monthText, num, type EvalPage, type EvalScore } from './evaluation';

/** (1 Jan 2027) Staff Evaluation › Monthly Report: for management and HR, to print on A4. All staff, whatever the filters of the page say.
 *  Two sheets: Summary (2 pages) · Staff KPI Performance.
 *  `detail`: the parts (2 to 4) shown item by item in the staff list, with the date, points, reason and manager of every record. `prev` is the month before; January 2027 has none. */
const SUPPORT = 60, W = 9, NONE = 'No Zone-Lead';
const mean = (l: number[]) => (l.length ? Math.round((l.reduce((a, x) => a + x, 0) / l.length) * 10) / 10 : 0);
const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const dateText = (d: string) => `${dayText(d)} ${d.slice(0, 4)}`;

/** Score groups, the highest first: [name, from, below]. */
const GROUPS: Array<[string, number, number]> = [['100% or more', 100, Infinity], ['80% to 99.9%', 80, 100], [`${SUPPORT}% to 79.9%`, SUPPORT, 80], [`Below ${SUPPORT}%`, -Infinity, SUPPORT]];

export function reportFigures(page: EvalPage) {
  const list = monthScores(page), ids = new Set(list.map((s) => s.staff.id)), item = new Map(page.items.map((i) => [i.code, i]));
  const records = page.minus.filter((m) => !m.ended_at && ids.has(m.staff_id)).sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id);
  const down = records.filter((m) => !item.get(m.item)?.add), zones = new Map<string, EvalScore[]>(), items = new Map<string, { text: string; n: number; pts: number }>();
  list.forEach((s) => { const z = s.staff.zone_lead?.trim() || NONE; zones.set(z, [...(zones.get(z) || []), s]); });
  down.forEach((m) => { const x = items.get(m.item) || { text: item.get(m.item)?.text || m.item, n: 0, pts: 0 }; x.n++; x.pts += Number(m.pts); items.set(m.item, x); });
  return {
    list, records, down: down.length, praise: records.length - down.length, total: mean(list.map((s) => s.total)), kpi: mean(list.map((s) => s.kpi)),
    groups: GROUPS.map(([name, from, to]) => ({ name, n: list.filter((s) => s.total >= from && s.total < to).length })),
    zones: [...zones].map(([name, l]) => ({ name, n: l.length, kpi: mean(l.map((s) => s.kpi)), total: mean(l.map((s) => s.total)), full: l.filter((s) => s.total >= 100).length, down: l.reduce((a, s) => a + s.count, 0) }))
      .sort((a, b) => Number(a.name === NONE) - Number(b.name === NONE) || b.total - a.total || a.name.localeCompare(b.name)),
    items: [...items.values()].sort((a, b) => b.n - a.n || b.pts - a.pts || a.text.localeCompare(b.text)),
  };
}

export function monthlyReport(page: EvalPage, prev: EvalPage | null, today: string, detail: number[] = []): XSheet[] {
  const f = reportFigures(page), p = prev && reportFigures(prev), title = monthText(page.month), short = (m: string) => monthText(m).split(' ')[0];
  const full = f.groups[0].n, low = f.groups[3].n, n = f.list.length, zones = f.zones.filter((z) => z.name !== NONE), best = zones[0], last = zones[zones.length - 1], top = f.items[0];
  const open = page.month === page.now, when = open ? `${title}, not finished: figures up to ${dateText(lastDay(page.month, today))}` : title;
  const rows: XRow[] = [], merges: string[] = [];
  const add = (r: XRow, ...m: string[]) => { rows.push({ w: W, ...r }); m.forEach((x) => { const [a, b] = x.split(':'); merges.push(`${a}${rows.length}:${b}${rows.length}`); }); };
  const gap = () => rows.push({ c: [] }), head = (t: string) => add({ s: 22, h: 22, c: [t] });
  const say = (t: string) => add({ s: 33, h: t.length > 150 ? 33 : 19, c: [t] }, 'A:I');
  const c = (t: string): XCell => ({ t, s: 25 }), l = (t: string): XCell => ({ t, s: 24 }), v = (x: number, s = 26): XCell => ({ n: x, s }), t = (x: string, s = 23): XCell => ({ t: x, s });

  add({ s: 21, h: 28, w: 0, c: ['Staff Performance Evaluation Report', '', '', '', '', '', '', '', t('Confidential', 35)] });
  rows.push({ s: 8, c: [`Merchant Support Department | ${when}`] }); gap();

  head('1. Executive Summary');
  const dir = p ? (f.total > p.total ? `increased from ${num(p.total)}% in ${short(prev!.month)} to ${num(f.total)}%` : f.total < p.total ? `decreased from ${num(p.total)}% in ${short(prev!.month)} to ${num(f.total)}%` : `stayed at ${num(f.total)}%, the same as ${short(prev!.month)}`) : `is ${num(f.total)}%`;
  say(`•  ${count(n, 'staff member was', 'staff were')} evaluated. The average total score ${dir}.`);
  say(`•  ${count(full, 'staff member', 'staff')} (${n ? Math.round((full / n) * 100) : 0}%) reached 100% or more. ${count(low, 'staff member', 'staff')} scored below ${SUPPORT}%.`);
  if (zones.length > 1) say(`•  Zone-Lead ${best.name} has the highest average (${num(best.total)}%) and ${last.name} has the lowest (${num(last.total)}%).`);
  say(`•  ${count(f.down, 'deduction')} and ${count(f.praise, 'compliment')} ${f.down + f.praise === 1 ? 'was' : 'were'} recorded.${top ? ` The most common deduction: ${top.text} (${count(top.n, 'record')}).` : ''}`);
  gap();

  head('2. KPI Summary');
  add({ s: 24, h: 18, c: [l('Measure'), '', '', c(short(page.month)), '', c(prev ? short(prev.month) : 'Previous month'), '', c('Change'), ''] }, 'A:C', 'D:E', 'F:G', 'H:I');
  const kpi = (name: string, a: number, b: number | undefined, pct = false) => add({ s: 23, h: 17, c: [name, '', '', v(a, pct ? 29 : 27), '', b == null ? t('—', 26) : v(b, pct ? 28 : 26), '', b == null ? t('—', 26) : v(Math.round((a - b) * 10) / 10, pct ? 32 : 31), ''] }, 'A:C', 'D:E', 'F:G', 'H:I');
  kpi('Staff evaluated', n, p?.list.length); kpi('Average total score', f.total, p?.total, true); kpi('Average KPI achievement', f.kpi, p?.kpi, true);
  kpi('Staff at 100% or more', full, p?.groups[0].n); kpi(`Staff below ${SUPPORT}%`, low, p?.groups[3].n); kpi('Deductions recorded', f.down, p?.down); kpi('Compliments recorded', f.praise, p?.praise);
  gap();

  head('3. Results by Score');
  add({ s: 24, h: 18, c: [l('Total score'), '', '', c('Staff'), '', c('Share of staff'), '', '', ''] }, 'A:C', 'D:E', 'F:I');
  f.groups.forEach((g) => add({ s: 23, h: 17, c: [g.name, '', '', v(g.n, 27), '', v(n ? Math.round((g.n / n) * 1000) / 10 : 0, 28), '', '', ''] }, 'A:C', 'D:E', 'F:I'));
  gap();

  head('4. Zone-Lead Comparison');
  add({ s: 24, h: 18, c: [c('No.'), l('Zone-Lead'), '', c('Staff'), c('Average KPI'), '', c('Average total'), c('100% or more'), c('Deductions')] }, 'B:C', 'E:F');
  f.zones.forEach((z, i) => add({ s: 23, h: 17, c: [v(i + 1), z.name, '', v(z.n), v(z.kpi, 28), '', v(z.total, 29), v(z.full), v(z.down)] }, 'B:C', 'E:F'));
  const page1 = rows.length; gap();

  head('5. Top 10 Staff and 10 Lowest Scores');
  add({ h: 18, w: 0, c: [t('Top 10 staff', 34), '', '', '', '', t('10 lowest scores', 34)] });
  const cols = [c('Rank'), l('Staff'), l('Zone-Lead'), c('Total')]; add({ h: 18, w: 0, c: [...cols, '', ...cols] });
  const who = (k: number): XCell[] => { const s = f.list[k]; return [v(k + 1), t(s.staff.name), t(s.staff.zone_lead?.trim() || '—'), v(s.total, 29)]; };
  for (let i = 0; i < Math.min(10, n); i++) add({ h: 17, w: 0, c: [...who(i), '', ...who(n - 1 - i)] });
  gap();

  head('6. Most Common Deductions');
  if (!top) say('No deductions were recorded.');
  else {
    add({ s: 24, h: 18, c: [c('No.'), l('Item'), '', '', '', '', '', c('Records'), c('Points')] }, 'B:G');
    f.items.slice(0, 5).forEach((x, i) => add({ s: 23, h: 17, c: [v(i + 1), x.text, '', '', '', '', '', v(x.n), v(-x.pts, 30)] }, 'B:G'));
  }
  gap();

  head('7. Recommended Actions');
  const todo: string[] = [];
  if (low && low * 4 > n) todo.push(`${low} of ${n} staff are below ${SUPPORT}%. Review the KPI target and the task allocation before coaching individual staff.`);
  else if (low) todo.push(`Supervisors hold a coaching meeting with the ${count(low, 'staff member', 'staff')} below ${SUPPORT}% and agree a target for next month.`);
  if (zones.length > 1 && best.total - last.total >= 5) todo.push(`Zone-Lead ${last.name} reviews the task plan of the zone: its average is ${num(best.total - last.total)} points below the highest zone.`);
  if (top) todo.push(`Review the most common deduction with all staff: ${top.text} (${count(top.n, 'record')}).`);
  todo.push(full ? `Recognise the ${count(full, 'staff member', 'staff')} at 100% or more in the monthly meeting.` : 'Recognise the top 10 staff in the monthly meeting.');
  todo.forEach((x, i) => say(`${i + 1}.  ${x}`));
  add({ s: 34, h: 20, w: 0, c: ['Manager remarks:'] });
  const box = rows.length + 1; for (let i = 0; i < 3; i++) rows.push({ s: 23, w: W, h: 17, c: [] });
  merges.push(`A${box}:I${box + 2}`); gap();

  head('8. Approval');
  const sign = (s: number, a: XCell[]) => rows.push({ s, h: 17, c: a });
  sign(34, ['Prepared by', '', '', 'Reviewed by', '', '', '', 'Approved by']); gap(); gap();
  const line = t('', 36); rows.push({ h: 17, c: [line, line, '', line, line, line, '', line, line] });
  sign(8, ['Name and position:', '', '', 'Name and position:', '', '', '', 'Name and position:']); sign(8, ['Date:', '', '', 'Date:', '', '', '', 'Date:']);

  const long = (...x: Array<[string, number]>) => (x.some(([a, w]) => a.length > w) ? 31 : 17);
  // the staff list: a part is one column, or its items and then its points
  const parts = EVAL_PARTS.map((x) => ({ ...x, items: detail.includes(x.n) ? page.items.filter((i) => i.part === x.n) : [] })), wide = parts.some((x) => x.items.length), item = new Map(page.items.map((i) => [i.code, i]));
  const why = (id: string) => f.records.filter((m) => m.staff_id === id && detail.includes(item.get(m.item)?.part || 0)).map((m) => `${dayText(m.day)}, ${item.get(m.item)!.add ? '+' : '-'}${num(Number(m.pts))}: ${m.reason} (${m.by})`);
  const info = [c('Rank'), c('Staff ID'), l('Staff Name'), l('Branch'), l('Zone-Lead'), c('Month Target'), c('Actual Performance'), c('Percentage')];
  const cells = parts.flatMap((x): XCell[] => (x.items.length ? [...x.items.map((i) => c(`${i.text} (${i.weight})`)), c(`Points (${x.weight})`)] : [c(`${x.title} (${x.weight})`)]));
  const widths = [7, 10, 26, 26, 22, 11, 13, 13, ...parts.flatMap((x, k) => (x.items.length ? [...x.items.map(() => 17), 10] : [[16, 18, 18, 22][k]])), 10, ...(wide ? [60] : [])];
  const heads: XRow[] = [{ s: 24, h: wide ? 92 : 48, c: [...info, ...cells, c('Total'), ...(wide ? [l('Deductions and compliments')] : [])] }], listMerges: string[] = [];
  if (wide) {   // one row above, with the name of every part shown in detail
    const over: XCell[] = info.map(() => t(' ', 25));
    parts.forEach((x) => { const from = over.length; over.push(c(x.items.length ? `${x.title} (${x.weight})` : ' '), ...x.items.map(() => t(' ', 25))); if (x.items.length) listMerges.push(`${colName(from)}4:${colName(over.length - 1)}4`); });
    heads.unshift({ s: 24, h: 20, c: [...over, t(' ', 25), t(' ', 25)] });
  }
  const headRow = 3 + heads.length;
  const staff: XRow[] = f.list.map(({ staff: s, kpi: pct, parts: got, total }, i) => {
    const own = page.minus.filter((m) => m.staff_id === s.id), notes = wide ? why(s.id) : [];
    return { h: Math.max(long([s.name, 26], [s.branch, 26], [s.zone_lead || '', 22]), notes.reduce((a, x) => a + Math.ceil(x.length / 64), 0) * 15 + 2),
      c: [v(i + 1), t(s.id, 26), t(s.name), t(s.branch), t(s.zone_lead?.trim() || '—'), v(page.target, 37), v(Number(s.pts), 38), v(pct, 28), ...parts.flatMap((x, k): XCell[] => [...x.items.map((it) => v(itemScore(it, own), 30)), v(got[k], x.items.length ? 39 : 30)]), v(total, 29), ...(wide ? [t(notes.join('\n'))] : [])] };
  });

  return [
    { name: 'Summary', rows, merges, widths: [7, 25, 20, 11, 11, 7, 25, 20, 11], print: { portrait: true, scale: 64, breaks: [page1], footer: 'Confidential' } },
    { name: 'Staff KPI Performance', widths, freeze: headRow, filter: true, filterRow: headRow, fit: true, merges: listMerges, print: { titles: [4, headRow], a3: wide, footer: 'Confidential' },
      rows: [{ s: 1, c: ['Staff Performance Evaluation Report'] }, { s: 8, c: [`All staff, ranked by total score, ${when}`] }, { c: [] }, ...heads, ...staff] },
  ];
}
