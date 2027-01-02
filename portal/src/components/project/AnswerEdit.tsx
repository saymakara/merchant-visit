/** (2 Jan 2027, SQL 138) An Admin corrects the answers of one submission. What was recorded at the shop (photo, signature, position, scanned KHQR) stays as it is. */
import React, { useMemo, useState } from 'react';
import { editAnswer, type FormField, type ProjectAnswer } from '../../services/projectService';
import { answersOf, checkText, choicesOf } from '../../utils/projectForm';
import { BusyLabel, MaterialDialog, btnLight, btnPrimary } from '../MaterialsUi';
import { field, label } from '../resource/rmUi';
import { Note } from './ProjectDialogs';

const FIXED = new Set(['merchant', 'name', 'mid', 'branch', 'when', 'photo', 'sign', 'gps']);
export const canEdit = (form: FormField[]) => form.some((f) => !f.hide && !FIXED.has(f.t));
type Check = Record<string, { v: string; note?: string }>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const AnswerEdit: React.FC<{ id: number; form: FormField[]; row: ProjectAnswer; onClose: () => void; onSaved: () => void }> = ({ id, form, row, onClose, onSaved }) => {
  const was = useMemo(() => (row.a || {}) as Record<string, unknown>, [row]), [v, setV] = useState<Record<string, unknown>>(was), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const fields = form.filter((f) => !f.hide && !FIXED.has(f.t)), put = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const keys = fields.flatMap((f) => [f.id, `${f.id}_note`]).filter((k) => !same(v[k], was[k]));
  const save = async () => {
    setBusy(true); setError('');
    try { await editAnswer(id, row.answer!, Object.fromEntries(keys.map((k) => [k, v[k] ?? null]))); onSaved(); } catch (e: any) { setError(String(e?.message || e)); setBusy(false); }
  };
  const pick = (name: string, list: Array<[string, string]>, value: string, set: (x: string) => void, req: boolean) => <select className={field} aria-label={name} value={value} onChange={(e) => set(e.target.value)}>{(!value || !req) && <option value="">{req ? 'Choose…' : 'No answer'}</option>}{value && !list.some((x) => x[0] === value) && <option value={value}>{value}</option>}{list.map(([x, t]) => <option key={x} value={x}>{t}</option>)}</select>;
  const reason = (k: string, name: string) => <input className={`${field} mt-1.5`} aria-label={`Reason: ${name}`} placeholder="Reason" maxLength={300} value={String(v[k] ?? '')} onChange={(e) => put(k, e.target.value)} />;
  const input = (f: FormField) => {
    const x = v[f.id], choices = choicesOf(f), why = !!f.notes && (Array.isArray(x) ? x : [x]).some((y) => f.notes!.includes(String(y)));
    if (f.t === 'check') return <div className="flex flex-col gap-3">{(f.items || []).map((item) => {
      const c = ((x || {}) as Check)[item], ask = answersOf(f).find((a) => a.t === (c ? checkText(f, c.v) : ''))?.note, codes: Array<[string, string]> = f.answers ? f.answers.map((a) => [a.t, a.t]) : [['OK', 'OK'], ['NO', 'Not OK'], ['NA', 'N/A']];
      const set = (y: { v: string; note?: string } | null) => { const n = { ...((x || {}) as Check) }; if (y) n[item] = y; else delete n[item]; put(f.id, n); };
      return <div key={item}><span className="block mb-1 font-normal text-slate-600">{item}</span>{pick(item, codes, c?.v || '', (y) => set(y ? { v: y, ...(c?.note ? { note: c.note } : {}) } : null), f.req)}{ask && <input className={`${field} mt-1.5`} aria-label={`Remark: ${item}`} placeholder="Remark" maxLength={300} value={c?.note || ''} onChange={(e) => set({ v: c!.v, note: e.target.value })} />}</div>;
    })}</div>;
    if (f.t === 'many') return <><div className="flex flex-wrap gap-x-4 gap-y-2">{choices.map((y) => <label key={y} className="inline-flex items-center gap-2 text-sm font-normal text-slate-700 cursor-pointer"><input type="checkbox" className="accent-[#155484]" checked={Array.isArray(x) && x.includes(y)} onChange={(e) => { const n = choices.filter((z) => (z === y ? e.target.checked : Array.isArray(x) && x.includes(z))); put(f.id, n.length ? n : undefined); }} />{y}</label>)}</div>{why && reason(`${f.id}_note`, f.label)}</>;
    if (choices.length) return <>{pick(f.label, choices.map((y) => [y, y]), x === undefined || x === null ? '' : String(x), (y) => put(f.id, y === '' ? undefined : f.t === 'rate' ? Number(y) : y), f.req)}{why && reason(`${f.id}_note`, f.label)}</>;
    if (f.t === 'sn') return <textarea className={`${field} min-h-16 font-figure`} aria-label={f.label} placeholder="One serial number on each line" value={Array.isArray(x) ? x.join('\n') : ''} onChange={(e) => put(f.id, e.target.value.split('\n'))} />;
    if (f.t === 'text' || f.t === 'address') return <textarea className={`${field} min-h-16`} aria-label={f.label} maxLength={f.t === 'text' ? 1000 : 400} value={String(x ?? '')} onChange={(e) => put(f.id, e.target.value || undefined)} />;
    return <input className={field} aria-label={f.label} type={f.t === 'date' ? 'date' : 'text'} inputMode={f.t === 'num' ? 'decimal' : f.t === 'phone' ? 'tel' : undefined} value={String(x ?? '')} onChange={(e) => put(f.id, e.target.value || undefined)} />;
  };
  return (
    <MaterialDialog open title="Edit answers" sub={`${row.name || row.mid}, ${row.staff}`} busy={busy} onClose={onClose} footer={(
      <><button type="button" className={btnLight} disabled={busy} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || !keys.length} onClick={() => void save()}><BusyLabel busy={busy}>Save changes</BusyLabel></button></>
    )}>
      <div className="flex flex-col gap-4">{fields.map((f) => <div key={f.id} className={label} role="group" aria-label={f.label}><span>{f.label}{f.req && <span className="text-rose-600"> *</span>}</span>{input(f)}</div>)}{error && <Note>{error}</Note>}</div>
    </MaterialDialog>
  );
};
