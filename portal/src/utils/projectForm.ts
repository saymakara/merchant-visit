/** (2 Jan 2027, SQL 133) The own form of a project: the kinds of field, ready forms of the existing items to start from, and how an answer reads. */
import type { AnswerSummary, CheckAnswer, FieldKind, FormField, Project, ProjectAnswer } from '../services/projectService';
import { workLabel } from './projectFile';
import { stampPP } from './time';

export interface Kind { t: FieldKind; label: string; hint: string; /** filled in by the portal, nothing to do for staff */ auto?: true; /** only once in a form */ once?: true; /** how the new field starts, and where it stands in the list */ more?: Partial<FormField> }
export const KINDS: Array<{ title: string; list: Kind[] }> = [
  { title: 'Merchant details', list: [
    { t: 'merchant', label: 'Merchant Name and MID', hint: 'From your list', once: true },
    { t: 'branch', label: 'Branch', hint: 'From your list', auto: true, once: true }, { t: 'phone', label: 'Contact Number', hint: 'From your list, staff can correct it', once: true },
    { t: 'place', label: 'Location', hint: 'From your list, staff can correct it', once: true }, { t: 'address', label: 'Address', hint: 'From your list, staff can correct it', once: true },
    { t: 'tid', label: 'TID', hint: 'Typed by staff', once: true }, { t: 'sn', label: 'Serial Number (SN)', hint: 'Typed or scanned, one for each terminal', once: true },
  ] },
  { title: 'Staff action', list: [
    { t: 'photo', label: 'Take photo', hint: 'Up to 3 photos in one form' }, { t: 'gps', label: 'Merchant location', hint: 'The position of the phone', once: true },
    { t: 'sign', label: 'Merchant signature', hint: 'Signed on the phone', once: true }, { t: 'when', label: 'Visit date and time', hint: 'Recorded when staff submit', auto: true, once: true },
  ] },
  { title: 'Questionnaire', list: [
    { t: 'text', label: 'Remark', hint: 'Free text, staff can leave it empty', more: { req: false } },
    { t: 'check', label: 'Checklist', hint: 'One answer for each item' }, { t: 'yesno', label: 'Yes / No', hint: 'One of two answers' }, { t: 'one', label: 'Choose one', hint: 'One answer of your list' },
    { t: 'many', label: 'Choose many', hint: 'One or more answers of your list' }, { t: 'rate', label: 'Rating 1 to 5', hint: '5 is the best' }, { t: 'num', label: 'Number', hint: 'Digits only' },
    { t: 'date', label: 'Date', hint: 'Chosen from a calendar' }, { t: 'text', label: 'Text answer', hint: 'Free text' },
  ] },
];
const BY = new Map([...KINDS.flatMap((g) => g.list), { t: 'name', label: 'Merchant Name', hint: 'From your list', auto: true } as Kind, { t: 'mid', label: 'MID', hint: 'From your list', auto: true } as Kind].map((k) => [k.t, k]));
export const kindOf = (t: FieldKind): Kind => BY.get(t)!;
/** Nothing to do for staff. */
export const filledIn = (f: FormField) => !!kindOf(f.t).auto || (f.t === 'merchant' && !f.scan);
export const hasItems = (t: FieldKind) => t === 'check' || t === 'one' || t === 'many';
/** The answers of a question that can ask staff for the reason (SQL 136). The checklist keeps its own. */
export const choicesOf = (f: FormField): string[] => (f.t === 'yesno' ? ['Yes', 'No'] : f.t === 'rate' ? ['1', '2', '3', '4', '5'] : f.t === 'one' || f.t === 'many' ? f.items || [] : []);
/** The words in the editor while the field has no own name yet. */
const ASK: Partial<Record<FieldKind, string>> = { merchant: 'Merchant Name', photo: 'Photo', yesno: 'New question', one: 'New question', many: 'New question', rate: 'New question', num: 'New question', date: 'New date', text: 'New question' };
const newId = () => `f${Math.random().toString(36).slice(2, 10)}`;
export function newField(t: FieldKind, label = ASK[t] || kindOf(t).label, more: Partial<FormField> = {}): FormField {
  return { id: newId(), t, label, req: !kindOf(t).auto && t !== 'merchant', ...(t === 'merchant' ? { scan: true } : {}), ...(hasItems(t) ? { items: t === 'check' ? ['Item 1'] : ['Answer 1', 'Answer 2'] } : {}), ...(t === 'photo' ? { max: 1 } : {}), ...more };
}
export const copyForm = (f: FormField[]): FormField[] => f.filter((x) => !x.hide).map((x) => ({ ...x, id: newId() }));
/** Photos a form can still ask for (3 in total). */
export const photosLeft = (f: FormField[]) => 3 - f.reduce((a, x) => a + (x.t === 'photo' && !x.hide ? x.max || 1 : 0), 0);

/* -------- ready forms: the questions of the existing items in the Merchant Visit app -------- */
type Line = [FieldKind, string?, Partial<FormField>?];
const opt = { req: false }, yes = ['Yes', 'No'], stockItems = ['Returned', 'N/A', 'Lost'];
const pos: Line[] = [['merchant', 'Terminal Name'], ['sn']], end = (photos: number, remark = 'Remark', must = false): Line[] => [['gps'], ['photo', 'Photos', { max: photos }], ['text', remark, { req: must }]];
const MAT = ['Paper Roll', 'AC Power Adaptor', 'AC Power Cable', 'Charging Dock', 'SIM Card', 'POS Stand', 'Cover Printer', 'Roller Printer', 'Battery Cover'], SBMAT = ['AC Adaptor', 'SIM Card'], CCFAIL = ['Merchant Not Interested', 'Credit Limit Offered Too Low', 'Insufficient Supporting Documents', 'Transaction History Not Eligible', 'Adverse CBC Record', 'Other'];
const inspect = (items: string[]): Line[] => [...pos, ['yesno', 'Any item to request for change?'], ['many', 'Items requested (not changed yet)', { req: false, items }], ['text', 'Issue', opt], ['text', 'Resolution', opt], ...end(3)];
const visit = (...more: Line[]): Line[] => [['merchant'], ['place'], ...more, ...end(3)];
const LIST: Array<{ group: string; items: Array<[string, Line[]]> }> = [
  { group: 'POS Terminal', items: [
    ['POS Terminal Inspection', inspect(['POS Terminal', 'Adaptor', 'Charging Dock', 'SIM Card'])],
    ['POS Refreshment Training', [...pos, ...end(3)]],
    ['POS In-Active Maintenance', [...pos, ['one', 'POS Terminal', { items: ['Good', 'Fair', 'Need change'] }], ['one', 'Battery', { items: ['Good', 'Fair', 'Need change'] }], ['one', 'Charger', { items: ['Good', 'Need change', 'Lost'] }], ['one', 'Business', { items: ['Good', 'Average', 'Weak'] }],
      ['one', 'Suspicious device', { items: [...yes, 'N/A'] }], ['one', 'Access control', { items: ['Secure', 'Unsecure', 'N/A'] }], ['one', 'Acceptance sticker', { items: [...yes, 'Re-tap'] }], ['yesno', "Does the merchant use another bank's POS?"], ['text', "Merchant's comment on our service", opt], ...end(3)]],
    ['POS Installation', [...pos, ['yesno', 'SIM Card given'], ['yesno', 'Charging Dock given'], ['yesno', 'POS Stand Holder given'], ['text', 'Merchant Business Hours'], ...end(3, 'Comments / Remarks', true)]],
    ['POS Replacement', [['merchant', 'Terminal Name'], ['sn', 'New Terminal Serial'], ['text', 'Old Terminal Serial'], ['text', 'Merchant Business Hours'], ...end(3, 'Comments / Remarks', true)]],
    ['POS Battery Replacement', [...pos, ['text', 'Old Battery'], ['text', 'New Battery'], ...end(3)]],
    ['POS Configuration', [...pos, ['gps'], ['text', 'Remark', opt]]],
    ['POS Offline', [['merchant'], ['one', 'Visit Type', { items: ['On-site', 'Remote'] }], ['gps'], ['text', 'Remark', opt]]],
    ['Request Paper Roll', [['merchant', 'Terminal Name'], ...end(3)]], ['Request Add Material', [...pos, ['many', 'Items', { items: MAT }], ...end(3)]], ['Request Return Materials', [...pos, ['many', 'Items', { items: MAT }], ...end(3)]],
    ['POS Return & Terminate', [...pos, ...['POS Terminal', 'AC Power Adaptor', 'AC Power Cable', 'Charging Dock', 'SIM Card', 'POS Stand Holder'].map((x): Line => ['one', x, { items: stockItems }]), ...end(3)]],
  ] },
  { group: 'Sound Box', items: [
    ['SB Inspection', inspect(['Sound Box', 'Battery', 'Adaptor', 'SIM Card'])],
    ['Sound Box Maintenance', [...pos, ['one', 'Visit Result', { items: ['Maintenance done', 'Maintenance undone'] }], ['check', 'Checklist', { items: ['Audio notifications', 'Connectivity', 'Battery condition', 'Hardware & accessories', 'Overall performance'] }], ['text', 'Merchant Feedback & Comments', opt], ...end(3, 'Remarks / Resolution')]],
    ['SB Refresh Training', [...pos, ...end(3)]], ['SB Battery Replacement', [...pos, ...end(3)]],
    ['Sound Box Installation', [...pos, ['yesno', 'SIM Card given'], ['text', 'Merchant Business Hours'], ...end(3, 'Comments / Remarks', true)]], ['Sound Box Replacement', [['merchant', 'Terminal Name'], ['sn', 'New Sound Box Serial'], ['text', 'Old Sound Box Serial'], ...end(3, 'Comments / Remarks', true)]],
    ['SB Add Material', [...pos, ['many', 'Items', { items: SBMAT }], ...end(3)]], ['SB Returns Material', [...pos, ['many', 'Items', { items: SBMAT }], ...end(3)]],
    ['SB Return & Terminate', [...pos, ...['Sound Box', 'AC Adaptor', 'SIM Card'].map((x): Line => ['one', x, { items: stockItems }]), ...end(3)]],
  ] },
  { group: 'KHQR', items: [
    ['QR Refreshment', visit()], ['Add Dual CCY', visit()],
    ['QR API Inspection', [['merchant'], ['place'], ['one', 'QR shows on screen', { items: ['OK', 'Not OK'] }], ['one', 'Test payment', { items: ['Success', 'Failed'] }], ['yesno', 'Payment alert received'], ['yesno', 'Cashier knows how to use'], ['yesno', 'Any issue?'], ['text', 'Issue and action taken', opt], ...end(3)]],
    ['KHQR in Good Condition', visit()], ['Return & Terminate QR', visit()], ['Review Giant QR', visit(['phone', 'Contact Number', opt])],
  ] },
  { group: 'Credit Card', items: [
    ['Credit Card Onboarding', [['merchant'], ['phone'], ['one', 'Card Status', { items: ['Onboarded Successfully', 'Onboarding Failed'] }], ['one', 'Onboarding Failure Reason', { req: false, items: CCFAIL }], ['gps'], ['text', 'Remark', opt]]],
  ] },
  { group: 'Merchant Visit', items: [
    ['Key Merchant Visit', visit(['phone', 'Contact Number', opt])], ['Mobile Phone Support', visit(['phone', 'Contact Number', opt])], ['Referral Loan', visit(['phone'])], ['Payway Inspection', visit()], ['On-site ATM Location', visit()], ['Bring Document to Merchant', visit()],
  ] },
];
export const READY = LIST.map((g) => ({ group: g.group, items: g.items.map(([name]) => name) }));
export const readyForm = (group: string, name: string): FormField[] => (LIST.find((g) => g.group === group)?.items.find((x) => x[0] === name)?.[1] || []).map(([t, label, more]) => newField(t, label, more));

/* -------- words and answers -------- */
export const TYPES = ['POS Terminal', 'Sound Box', 'KHQR', 'Credit Card'];
export const ownForm = (p: Pick<Project, 'work'>) => p.work === 'FORM';
export const projectKind = (p: Pick<Project, 'work' | 'type'>) => (ownForm(p) ? p.type || 'Own form' : workLabel(p.work));
export const BASIS = { OUTLET: { label: 'Outlet', text: 'Once for each outlet (MID), at its first visit' }, TERMINAL: { label: 'Terminal', text: 'For each serial number in the form' }, VISIT: { label: 'Visit', text: 'For each visit, one a day for the same merchant' } } as const;
const CHECK: Record<string, string> = { OK: 'OK', NO: 'Not OK', NA: 'N/A' };   // the codes of the usual answers
export const ANSWERS: CheckAnswer[] = [{ t: 'OK' }, { t: 'Not OK', note: true }, { t: 'N/A' }];
/** The answers of a checklist; own answers are saved in their own words (SQL 134). */
export const answersOf = (f: FormField) => f.answers || ANSWERS;
export const checkText = (f: FormField, v: string) => (f.answers?.some((x) => x.t === v) ? v : CHECK[v] || v);

/** A column of the answers: a field, or one item of a checklist. */
export interface Col { key: string; f: FormField; item?: string; /** the reason of the answer */ note?: true; label: string }
export const columnsOf = (form: FormField[], rows: ProjectAnswer[] = []): Col[] => form.filter((f) => !['name', 'mid', 'branch', 'when'].includes(f.t) && !(f.t === 'merchant' && !f.scan)).flatMap((f): Col[] => {
  if (f.t === 'merchant') return [{ key: f.id, f, label: 'Scan KHQR' }];
  if (f.t !== 'check') return [{ key: f.id, f, label: f.label }, ...(f.notes || rows.some((r) => r.a?.[`${f.id}_note`]) ? [{ key: `${f.id}_note`, f, note: true as const, label: `Reason: ${f.label}` }] : [])];
  const had = rows.flatMap((r) => Object.keys((r.a?.[f.id] as object) || {}));   // an item that was taken out keeps its answers
  return [...new Set([...(f.items || []), ...had])].map((item) => ({ key: `${f.id}:${item}`, f, item, label: item }));
});
type Check = Record<string, { v: string; note?: string }>;
/** The KHQR that staff scanned at the shop; other: its MID is not the MID of the list. */
const scanOf = (r: ProjectAnswer, c: Col) => { const s = c.f.t === 'merchant' ? (r.a?.[c.f.id] as { scan?: { name: string; mid: string } } | undefined)?.scan : undefined; return s && { ...s, other: s.mid !== r.mid }; };
export const isProblem = (r: ProjectAnswer, c: Col) => !!scanOf(r, c)?.other || !!r.a?.[`${c.f.id}_note`] || !!c.item && ((r.a?.[c.f.id] as Check)?.[c.item]?.note);
export const photosOf = (r: ProjectAnswer, c: Col): string[] => ((c.f.t === 'photo' || c.f.t === 'sign') && Array.isArray(r.a?.[c.f.id]) ? (r.a![c.f.id] as string[]) : []);
export const mapOf = (r: ProjectAnswer, c: Col) => { const g = c.f.t === 'gps' ? (r.a?.[c.f.id] as { lat: number; lng: number } | undefined) : undefined; return g ? `https://www.google.com/maps?q=${g.lat},${g.lng}` : ''; };
export function answerText(r: ProjectAnswer, c: Col): string {
  if (c.note) return String(r.a?.[c.key] ?? '');
  const v = r.a?.[c.f.id];
  if (v === undefined || v === null) return '';
  if (c.item) { const x = (v as Check)[c.item]; return x ? `${checkText(c.f, x.v)}${x.note ? `: ${x.note}` : ''}` : ''; }
  if (c.f.t === 'merchant') { const s = scanOf(r, c); return !s ? '' : s.other ? `Other MID: ${s.name}, ${s.mid}` : 'Same MID'; }
  if (c.f.t === 'photo') return `${(v as string[]).length} ${(v as string[]).length === 1 ? 'photo' : 'photos'}`;
  if (c.f.t === 'sign') return 'Signed';
  if (c.f.t === 'gps') return mapOf(r, c);
  return Array.isArray(v) ? v.join(', ') : String(v);
}
export const sentAt = (r: ProjectAnswer) => (r.at ? stampPP(new Date(r.at)) : '');
/** The totals of each question, as lines for Excel: question, answer, count. */
export function summaryRows(form: FormField[], sum: AnswerSummary): Array<[string, string, number | string]> {
  return form.flatMap((f): Array<[string, string, number | string]> => {
    const s = sum[f.id];
    if (!s?.n) return [];
    if (f.t === 'check') return [...new Set([...(f.items || []), ...Object.keys(s.i || {})])].filter((i) => s.i?.[i]).flatMap((i) => {
      const t = new Map(answersOf(f).map((x) => [x.t, 0]));
      Object.entries(s.i![i]).forEach(([v, c]) => { const w = checkText(f, v); t.set(w, (t.get(w) || 0) + c); });
      return [...t].map(([w, c]): [string, string, number] => [`${f.label}: ${i}`, w, c]);
    });
    if (f.t === 'num') return [[f.label, 'Average', s.avg || 0], [f.label, 'Lowest', s.min || 0], [f.label, 'Highest', s.max || 0]];
    if (f.t !== 'yesno' && f.t !== 'one' && f.t !== 'many' && f.t !== 'rate') return [];
    const list = f.t === 'yesno' ? ['Yes', 'No'] : f.t === 'rate' ? ['5', '4', '3', '2', '1'] : f.items || [];
    return [...new Set([...list, ...Object.keys(s.c || {})])].map((x): [string, string, number] => [f.label, x, s.c?.[x] || 0]);
  });
}
