import type { KpiCategory } from '../services/kpiService';

/** (27 Dec 2026) Back Office tasks from an Excel / CSV file or a table pasted from Excel: tasks and KPI points together. */
export const BO_CATEGORIES: KpiCategory[] = ['POS Terminal', 'Sound Box', 'KHQR', 'Credit Card', 'Merchant Visit', 'Other'];
export const boCategoryLabel = (c: KpiCategory): string => (c === 'Other' ? 'Back Office' : c);
export const BO_COLUMNS = ['Category', 'Sub-Category', 'Items', 'Description / Rule', 'KPI Points', 'Unit'] as const;

/** Left out = the list has no such column. cat '' = the category is empty or not known: it must be chosen. */
export interface BoTaskLine { name: string; pts: string; cat?: KpiCategory | ''; catText?: string; group?: string; desc?: string; unit?: string }

type Field = 'cat' | 'group' | 'name' | 'desc' | 'pts' | 'unit';
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const HEADS: Record<string, Field> = {
  category: 'cat', subcategory: 'group', items: 'name', item: 'name', itemname: 'name', taskname: 'name', task: 'name', tasks: 'name',
  descriptionrule: 'desc', description: 'desc', rule: 'desc', kpipoints: 'pts', kpipoint: 'pts', points: 'pts', point: 'pts', pts: 'pts', unit: 'unit',
};
const ALL: Field[] = ['cat', 'group', 'name', 'desc', 'pts', 'unit'];
const categoryOf = (s: string): KpiCategory | '' => BO_CATEGORIES.find((c) => plain(c) === plain(s) || plain(boCategoryLabel(c)) === plain(s)) || '';
/** "2.5 pts" -> "2.5"; anything that is not a number is kept as it is, so the row is refused, not guessed. */
const pointsOf = (s: string) => { const m = /^(\d+(?:\.\d+)?)\s*(?:pts?|points?)?$/i.exec(s.trim()); return m ? String(Number(m[1])) : s.trim(); };

/** The columns are found by their headings; without headings: task and points, or the order of the template. */
export function boTaskLines(all: string[][]): BoTaskLine[] {
  const margin = Math.max(0, Math.min(...all.map((r) => r.findIndex(Boolean)).filter((i) => i >= 0)));   // empty columns on the left (the template has one)
  const rows = Number.isFinite(margin) ? all.map((r) => r.slice(margin)) : [];
  const at = rows.slice(0, 10).findIndex((r) => r.some((c) => HEADS[plain(c)] === 'name') && r.filter((c) => HEADS[plain(c)]).length > 1);
  const width = Math.max(0, ...rows.map((r) => r.length));
  const cols: Array<Field | undefined> = at >= 0 ? rows[at].map((c) => HEADS[plain(c)]) : width <= 2 ? ['name', 'pts'] : ALL;
  const get = (r: string[], f: Field) => { const i = cols.indexOf(f); return i < 0 ? undefined : (r[i] || '').trim(); };
  return rows.slice(at + 1).filter((r) => get(r, 'name')).map((r) => {
    const catText = get(r, 'cat');
    return {
      name: get(r, 'name')!.slice(0, 120), pts: pointsOf(get(r, 'pts') || ''), group: get(r, 'group')?.slice(0, 60), desc: get(r, 'desc'), unit: get(r, 'unit'),
      ...(catText === undefined ? {} : { cat: categoryOf(catText), catText }),
    };
  });
}
