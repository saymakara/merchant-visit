import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { checkMinus, checkNone, saveMinusMany } from '../services/evaluationService';
import { EVAL_PARTS, lastDay, monthText, num, pointsLeft, recordText, type EvalLeave, type EvalPage, type EvalStaff } from '../utils/evaluation';
import { todayPP } from '../utils/time';

const field = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1e5b88]/30 focus:border-[#1e5b88]';
const main = 'rounded-lg bg-[#1e5b88] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184a70] disabled:opacity-50 cursor-pointer disabled:cursor-default';
const second = 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 cursor-pointer';
const label = 'flex flex-col gap-1 text-xs text-slate-600';
const Alert = ({ text }: { text: string }) => (text ? <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{text}</p> : null);
const halfStep = (n: number) => n >= 0.5 && Number.isInteger(n * 2);
interface Shared { page: EvalPage; reload: () => Promise<void>; toast: (m: string) => void }

/** (1 Jan 2027) One deduction, or one compliment (praise), for one or many staff. The list follows the filters of the page; who was ticked stays ticked. */
export function AddDeduction({ page, staff, praise, close, reload, toast }: Shared & { staff: EvalStaff[]; praise: boolean; close: () => void }) {
  const max = lastDay(page.month, todayPP());
  const [code, setCode] = useState(praise ? 'COMPLIMENT' : ''), [day, setDay] = useState(max), [pts, setPts] = useState(''), [why, setWhy] = useState(''), [find, setFind] = useState('');
  const [picked, setPicked] = useState<string[]>([]), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  const item = page.items.find((i) => i.code === code), n = Number(pts);
  const list = useMemo(() => { const q = find.trim().toLowerCase(); return staff.filter((s) => s.id !== page.me && (!q || `${s.name} ${s.id} ${s.branch}`.toLowerCase().includes(q))); }, [staff, find, page.me]);
  const left = (id: string) => (item ? pointsLeft(item, id, page.minus) : Infinity);
  const short = (id: string) => left(id) < (item && item.weight > 0 && halfStep(n) ? n : 0.5);
  const ok = picked.filter((id) => !short(id)), blocked = picked.filter(short), free = list.filter((s) => !short(s.id));
  const allOn = free.length > 0 && free.every((s) => picked.includes(s.id)), name = (id: string) => page.staff.find((s) => s.id === id)?.name || id;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) { setBad('Choose what happened.'); return; }
    if (!day || day.slice(0, 7) !== page.month || day > max) { setBad(`Choose a date in ${monthText(page.month)}, up to today.`); return; }
    if (item.weight > 0 && !(halfStep(n) && n <= item.weight)) { setBad(`Enter 0.5 to ${num(item.weight)} points, in steps of 0.5.`); return; }
    if (why.trim().length < 5) { setBad(praise ? 'Write the reason, for example: a merchant thanked them for the fast repair.' : 'Write the reason, for example: monthly report sent two days late.'); return; }
    if (!picked.length) { setBad('Tick at least one staff member.'); return; }
    if (blocked.length) { setBad(`Not enough points left for this item: ${blocked.map(name).join(', ')}. Untick them or enter fewer points.`); return; }
    setBusy(true); setBad('');
    try {
      await saveMinusMany({ staff_ids: picked, item: item.code, day, pts: item.weight > 0 ? n : undefined, reason: why, add: item.add });
      toast(`${praise ? 'Compliment' : 'Deduction'} saved for ${picked.length} staff.`); close(); await reload();
    } catch (x) { setBad(x instanceof Error ? x.message : String(x)); setBusy(false); }
  };
  return (
    <form noValidate aria-label={praise ? 'Add compliment' : 'Add deduction'} onSubmit={save} onChange={() => setBad('')} className="border-y border-slate-200 bg-[#f3f8fb] px-4 py-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${label} grow basis-full lg:basis-80 min-w-0`}>Item
          {praise ? <span className="py-2 text-sm font-semibold text-slate-900">{item?.text}</span> : <select value={code} onChange={(e) => setCode(e.target.value)} className={`${field} w-full`}>
            <option value="">Choose an item</option>
            {EVAL_PARTS.slice(1).map((p) => <optgroup key={p.n} label={p.title}>{page.items.filter((i) => i.part === p.n && i.code !== 'NO_MISTAKE' && !i.add).map((i) => <option key={i.code} value={i.code}>{i.text}</option>)}</optgroup>)}
          </select>}</label>
        <label className={label}>Date<input type="date" min={`${page.month}-01`} max={max} value={day} onChange={(e) => setDay(e.target.value)} className={field} /></label>
        {item && item.weight < 0 ? <div className={label}>Points to minus<span className="w-28 py-2 text-center text-sm font-semibold text-slate-900">{num(-item.weight)}</span></div>
          : <label className={label}>{praise ? 'Points to add' : 'Points to minus'}<input type="number" inputMode="decimal" min={0.5} max={item?.weight} step={0.5} value={pts} onChange={(e) => setPts(e.target.value)} className={`${field} w-28 text-center tabular-nums`} /></label>}
      </div>
      <label className={label}>Reason<input type="text" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} className={field} /></label>
      <fieldset className="rounded-lg border border-slate-200 bg-white">
        <legend className="sr-only">Staff</legend>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-3 py-2">
          <span className="relative grow basis-48 max-w-xs"><Search className="pointer-events-none absolute left-2.5 top-1/2 w-4 h-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input type="search" aria-label="Search staff" placeholder="Search staff" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} className={`${field} w-full !pl-8 !py-1.5`} /></span>
          <button type="button" disabled={!free.length} onClick={() => setPicked(allOn ? picked.filter((id) => !free.some((s) => s.id === id)) : [...new Set([...picked, ...free.map((s) => s.id)])])} className="text-sm font-semibold text-[#1e5b88] hover:underline disabled:opacity-50 cursor-pointer">{allOn ? 'Clear these' : `Tick all ${free.length}`}</button>
          <span aria-live="polite" className="ml-auto text-sm text-slate-600 tabular-nums">{picked.length} ticked</span>
        </div>
        <div className="grid max-h-60 grid-cols-1 overflow-y-auto p-1.5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => {
            const on = picked.includes(s.id), no = short(s.id);
            return (
              <label key={s.id} className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 ${no && !on ? 'opacity-50' : 'cursor-pointer hover:bg-slate-50'}`}>
                <input type="checkbox" checked={on} disabled={no && !on} onChange={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className="h-4 w-4 shrink-0 accent-[#1e5b88]" />
                <span className="min-w-0"><span className="block truncate text-sm text-slate-900">{s.name}</span><span className="block truncate text-[11px] text-slate-500">{s.branch}{item && item.weight > 0 && left(s.id) < item.weight ? `, ${num(left(s.id))} of ${num(item.weight)} left` : ''}</span></span>
              </label>
            );
          })}
          {!list.length && <p className="px-2 py-3 text-sm text-slate-500">No staff found.</p>}
        </div>
      </fieldset>
      <Alert text={bad} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className={main}>{busy ? 'Saving…' : ok.length > 1 ? `Save for ${ok.length} staff` : 'Save'}</button>
        <button type="button" disabled={busy} onClick={close} className={second}>Cancel</button>
      </div>
    </form>
  );
}

/** Late and leave-early records a manager still has to decide about: Minus or No deduction. */
export function ToCheck({ page, list, reload, toast }: Shared & { list: EvalLeave[] }) {
  const hours = page.items.find((i) => i.code === 'HOURS');
  const [on, setOn] = useState(0), [pts, setPts] = useState(''), [why, setWhy] = useState(''), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<void>, said: string) => {
    setBusy(true); setBad('');
    try { await job(); toast(said); setOn(0); await reload(); } catch (x) { setBad(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); }
  };
  return (
    <section aria-label="To Check" className="border-y border-slate-200 bg-[#f3f8fb] px-4 py-3">
      <p className="text-xs text-slate-600">{list.length ? 'Late and leave-early records of this month. Approved Annual Leave and Sick Leave are not listed.' : 'Nothing to check. Every late and leave-early record has been checked.'}</p>
      {!!bad && <div className="mt-2"><Alert text={bad} /></div>}
      {!!list.length && <ul className="mt-2 max-h-[70vh] overflow-y-auto rounded-lg border border-slate-200 bg-white">
        {list.map((l) => {
          const s = page.staff.find((x) => x.id === l.staff_id)!, left = hours ? pointsLeft(hours, s.id, page.minus) : 0, n = Number(pts);
          return (
            <li key={l.id} className="border-t border-slate-100 first:border-t-0 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="basis-44 min-w-0"><div className="text-sm text-slate-900">{s.name}</div><div className="text-[11px] text-slate-500">{s.branch}</div></div>
                <div className="grow basis-52 min-w-0 text-sm text-slate-700">{recordText(l)}{l.time ? ` (${l.time})` : ''}{l.note && <div className="text-xs text-slate-500 break-words">{l.note}</div>}</div>
                {on !== l.id && <div className="flex gap-2">
                  {left > 0 ? <button type="button" disabled={busy} aria-label={`Minus: ${s.name}`} onClick={() => { setOn(l.id!); setPts(''); setWhy(recordText(l)); setBad(''); }} className={`${second} !px-3 !py-1.5 !text-xs !text-[#1e5b88]`}>Minus</button> : <span className="self-center text-xs text-slate-500">No points left</span>}
                  <button type="button" disabled={busy} aria-label={`No deduction: ${s.name}`} onClick={() => void run(() => checkNone(l.id!), `No deduction for ${s.name}.`)} className={`${second} !px-3 !py-1.5 !text-xs`}>No deduction</button>
                </div>}
              </div>
              {on === l.id && (
                <form noValidate className="mt-2.5 flex flex-wrap items-end gap-3" onSubmit={(e) => {
                  e.preventDefault();
                  if (!(halfStep(n) && n <= left)) { setBad(`Enter 0.5 to ${num(left)} points, in steps of 0.5.`); return; }
                  if (why.trim().length < 5) { setBad('Write the reason.'); return; }
                  void run(() => checkMinus({ leave_id: l.id!, pts: n, reason: why }), `Deduction saved for ${s.name}.`);
                }}>
                  <label className={label}>Points to minus<input autoFocus type="number" inputMode="decimal" min={0.5} max={left} step={0.5} value={pts} onChange={(e) => { setPts(e.target.value); setBad(''); }} className={`${field} w-28 text-center tabular-nums`} /></label>
                  <label className={`${label} grow basis-64`}>Reason<input type="text" maxLength={300} value={why} onChange={(e) => { setWhy(e.target.value); setBad(''); }} className={field} /></label>
                  <div className="flex gap-2"><button type="submit" disabled={busy} className={main}>{busy ? 'Saving…' : 'Save'}</button><button type="button" disabled={busy} onClick={() => setOn(0)} className={second}>Cancel</button></div>
                </form>
              )}
            </li>
          );
        })}
      </ul>}
    </section>
  );
}
