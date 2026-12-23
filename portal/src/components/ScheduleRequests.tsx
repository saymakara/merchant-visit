/**
 * (23 Dec 2026, SQL 43) KHQR Refreshment Plan › Schedule and Booth Events: the team's change requests of today, reviewed here, and
 * the approved changes. The schedule line keeps its team and dates; an approval changes one person on the chosen dates.
 */
import React, { useMemo, useState } from 'react';
import { ClipboardCheck, Undo2 } from 'lucide-react';
import type { KrpStaff, RequestAction, RequestDecisionInput, ScheduleAnswers, ScheduleDecision } from '../services/reportsService';
import { dayLong, rangeLong } from '../utils/reportPeriods';
import { addDaysYmd } from '../utils/time';

export type SchedKind = 'market' | 'booth';
/** One market schedule or booth, as the review needs it. */
export interface SchedLine { id: number; name: string; start_date: string; end_date: string; staff_ids: string[]; hours?: string }
export interface OpenRequest { line: SchedLine; staff_id: string; status: 'CHANGE_REQUESTED' | 'DECLINED'; note: string }
type Changes = ScheduleAnswers['changes'];

/** Who works on a line on a day: its team without those off, plus replacements and moved staff (the server's rule). */
export const teamOnDay = (changes: Changes, kind: SchedKind, l: { id: number; staff_ids: string[]; start_date: string; end_date: string }, day: string): string[] => {
  if (day < l.start_date || day > l.end_date) return [];
  const c = (changes || []).filter((x) => x.kind === kind && x.schedule_id === l.id && x.day === day);
  if (!c.length) return l.staff_ids;
  const off = new Set(c.filter((x) => !x.on).map((x) => x.staff_id));
  return [...new Set([...l.staff_ids.filter((id) => !off.has(id)), ...c.filter((x) => x.on).map((x) => x.staff_id)])];
};
export const hoursOnDay = (changes: Changes, kind: SchedKind, id: number, staffId: string, day: string): string =>
  (changes || []).find((x) => x.kind === kind && x.schedule_id === id && x.staff_id === staffId && x.day === day && x.on)?.hours || '';

const span = (a: string, b: string) => (a === b ? dayLong(a) : rangeLong(a, b));
/** "Off 23-Dec-2026 · replacement X" */
export const decisionText = (d: ScheduleDecision, name: (id: string) => string, place: (id: number) => string): string => [
  `${d.action === 'OFF' ? 'Off' : d.action === 'HOURS' ? `Works ${d.hours}` : `Moved to ${place(d.move_to || 0)}`} ${span(d.from, d.to)}`,
  d.replacement_id && `replacement ${name(d.replacement_id)}`].filter(Boolean).join(' · ');

export const RequestStrip: React.FC<{
  requests: OpenRequest[]; decisions: ScheduleDecision[]; lines: SchedLine[]; staffById: Map<string, { name: string; branch: string | null }>;
  isLight: boolean; muted: string; btn: string; btnPrimary: string; undoing: number | null; onReview: (r: OpenRequest) => void; onUndo: (d: ScheduleDecision) => void;
}> = ({ requests, decisions, lines, staffById, isLight, muted, btn, btnPrimary, undoing, onReview, onUndo }) => {
  if (!requests.length && !decisions.length) return null;
  const name = (id: string) => staffById.get(id)?.name || id;
  const place = (id: number) => lines.find((l) => l.id === id)?.name || 'another place';
  const box = `rounded-xl border ${isLight ? 'bg-white border-slate-200 divide-slate-100' : 'bg-white/[0.03] border-white/10 divide-white/10'} divide-y`;
  const small = '!py-1.5 !text-xs shrink-0';
  return (
    <div className="flex flex-col gap-3 p-3">
      {requests.length > 0 && (
        <section className={box} aria-label="Requests to review">
          <h3 className="px-3 py-2 text-sm font-semibold">Requests to review ({requests.length})</h3>
          {requests.map((r) => (
            <div key={`${r.line.id}|${r.staff_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
              <div className="flex-1 min-w-[220px]">
                <b>{name(r.staff_id)}</b> <span className={muted}>· {r.line.name}</span>
                <div className={`text-xs ${muted}`}>{r.status === 'DECLINED' ? 'Declined' : 'Change requested'}{r.note ? `: ${r.note}` : ''}</div>
              </div>
              <button type="button" className={`${btnPrimary} ${small}`} onClick={() => onReview(r)} aria-label={`Review the request of ${name(r.staff_id)}`}><ClipboardCheck className="w-4 h-4" aria-hidden="true" />Review</button>
            </div>
          ))}
        </section>
      )}
      {decisions.length > 0 && (
        <section className={box} aria-label="Approved changes">
          <h3 className="px-3 py-2 text-sm font-semibold">Approved changes ({decisions.length})</h3>
          {decisions.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
              <div className="flex-1 min-w-[220px]">
                <b>{name(d.staff_id)}</b> <span className={muted}>· {place(d.schedule_id)}</span>
                <div className="text-xs">{decisionText(d, name, place)}<span className={muted}>{d.by ? ` · approved by ${d.by}` : ''}</span></div>
              </div>
              <button type="button" className={`${btn} ${small}`} disabled={undoing != null} onClick={() => onUndo(d)} aria-label={`Undo the change of ${name(d.staff_id)}`}><Undo2 className="w-4 h-4" aria-hidden="true" />{undoing === d.id ? 'Undoing…' : 'Undo'}</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};

const firstAction = (r: OpenRequest): RequestAction => (
  r.status === 'DECLINED' ? 'OFF' : /^swap/i.test(r.note) ? 'MOVE' : /^(half-day|change hours)/i.test(r.note) ? 'HOURS' : 'OFF');

export const RequestReview: React.FC<{
  kind: SchedKind; request: OpenRequest; lines: SchedLine[]; staff: KrpStaff[]; changes: Changes; today: string; saving: boolean;
  onDecide: (d: RequestDecisionInput) => void; onClose: () => void; isLight: boolean; inset: string; btn: string; btnPrimary: string; muted: string;
}> = ({ kind, request: r, lines, staff, changes, today, saving, onDecide, onClose, isLight, inset, btn, btnPrimary, muted }) => {
  const [action, setAction] = useState<RequestAction>(() => firstAction(r));
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [h1, setH1] = useState('');
  const [h2, setH2] = useState('');
  const [moveTo, setMoveTo] = useState('');
  const [rep, setRep] = useState('');
  const [reply, setReply] = useState('');
  const word = kind === 'market' ? 'market' : 'booth';
  const me = staff.find((s) => s.id === r.staff_id)?.name || r.staff_id;
  const datesOk = !!from && !!to && from >= today && from <= to && to <= r.line.end_date;
  const moves = useMemo(() => lines.filter((l) => l.id !== r.line.id && l.start_date <= from && l.end_date >= to), [lines, r, from, to]);
  // replacements: active staff without a line of this kind on these dates (the server checks it again)
  const free = useMemo(() => {
    const busy = new Set<string>();
    if (datesOk) for (let d = from; d <= to; d = addDaysYmd(d, 1)) lines.forEach((l) => teamOnDay(changes, kind, l, d).forEach((id) => busy.add(id)));
    const mine = staff.find((s) => s.id === r.staff_id)?.branch;
    return staff.filter((s) => s.active && s.id !== r.staff_id && !busy.has(s.id))
      .sort((a, b) => Number(b.branch === mine) - Number(a.branch === mine) || (a.branch || '').localeCompare(b.branch || '') || a.name.localeCompare(b.name));
  }, [staff, lines, changes, kind, from, to, datesOk, r.staff_id]);
  const move = moves.find((l) => String(l.id) === moveTo), repl = free.find((s) => s.id === rep);
  const hoursOk = !!h1 && !!h2 && h1 < h2;
  const ready = datesOk && (action !== 'HOURS' || hoursOk) && (action !== 'MOVE' || !!move);
  const when = datesOk ? (from === to ? `on ${dayLong(from)}` : `from ${dayLong(from)} to ${dayLong(to)}`) : '';
  const back = action !== 'HOURS' && datesOk && to < r.line.end_date ? ` Back at ${r.line.name} on ${dayLong(addDaysYmd(to, 1))}.` : '';
  const result = !ready ? '' : (action === 'OFF' ? `${me} is off ${when}.` : action === 'HOURS' ? `${me} works ${h1}–${h2} at ${r.line.name} ${when}.` : `${me} works at ${move?.name} ${when}.`)
    + (repl && action !== 'HOURS' ? ` ${repl.name} covers ${r.line.name}.` : '') + back;
  const field = `${inset} rounded-lg px-2.5 py-2 text-sm`;
  const choice = (on: boolean) => `px-3 py-2 rounded-xl text-sm font-semibold border cursor-pointer ${on
    ? 'bg-[#eaf4f2] text-[#1d5c55] border-[#9fd0c7]' : isLight ? 'bg-white border-slate-200 hover:bg-slate-50' : 'border-white/10 hover:bg-white/5'}`;
  const base = { kind, schedule_id: r.line.id, staff_id: r.staff_id, reply: reply.trim() };
  return (
    <div className="flex flex-col gap-4">
      <div className={`rounded-xl px-3 py-2.5 text-sm ${isLight ? 'bg-slate-50' : 'bg-white/5'}`}>
        <b>{me}</b> <span className={muted}>· {r.line.name} · {rangeLong(r.line.start_date, r.line.end_date)}{r.line.hours ? ` · ${r.line.hours}` : ''}</span>
        <div className="mt-0.5">{r.status === 'DECLINED' ? 'Declined' : 'Change requested'}{r.note ? `: ${r.note}` : ''}</div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs">What changes</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What changes">
          {([['OFF', 'Day off'], ['HOURS', 'Different hours'], ['MOVE', `Move to another ${word}`]] as Array<[RequestAction, string]>).map(([k, t]) => (
            <button key={k} type="button" role="radio" aria-checked={action === k} className={choice(action === k)} onClick={() => setAction(k)}>{t}</button>))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col text-xs gap-1">From<input type="date" value={from} min={today} max={r.line.end_date} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} className={field} /></label>
        <label className="flex flex-col text-xs gap-1">To<input type="date" value={to} min={from || today} max={r.line.end_date} onChange={(e) => setTo(e.target.value)} className={field} /></label>
      </div>
      {!datesOk && <p className="text-xs text-amber-700 dark:text-amber-300">Choose dates from {dayLong(today)} to {dayLong(r.line.end_date)}.</p>}
      {action === 'HOURS' && (
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col text-xs gap-1">Starts at<input type="time" value={h1} onChange={(e) => setH1(e.target.value)} className={field} /></label>
          <label className="flex flex-col text-xs gap-1">Ends at<input type="time" value={h2} onChange={(e) => setH2(e.target.value)} className={field} /></label>
        </div>
      )}
      {action === 'MOVE' && (
        <label className="flex flex-col text-xs gap-1">New {word}
          <select value={move ? moveTo : ''} onChange={(e) => setMoveTo(e.target.value)} className={field}>
            <option value="">{moves.length ? `Choose a ${word}` : `No other ${word} is scheduled on these dates`}</option>
            {moves.map((l) => <option key={l.id} value={l.id}>{l.name} · {rangeLong(l.start_date, l.end_date)}</option>)}
          </select>
        </label>
      )}
      {action !== 'HOURS' && (
        <label className="flex flex-col text-xs gap-1">Replacement at {r.line.name} (optional)
          <select value={repl ? rep : ''} onChange={(e) => setRep(e.target.value)} className={field}>
            <option value="">No replacement</option>
            {free.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.id}){s.branch ? ` · ${s.branch}` : ''}</option>)}
          </select>
        </label>
      )}
      <label className="flex flex-col text-xs gap-1">Reply to {me} (optional)<input value={reply} maxLength={200} onChange={(e) => setReply(e.target.value)} className={field} /></label>
      <p className="text-sm min-h-[20px]" aria-live="polite">{result && <><b>After approval:</b> {result}</>}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={btn} onClick={onClose} disabled={saving}>Cancel</button>
        <button type="button" className={btn} onClick={() => onDecide({ ...base, decision: 'REJECT' })} disabled={saving}>Do not approve</button>
        <button type="button" className={btnPrimary} disabled={saving || !ready}
          onClick={() => onDecide({ ...base, decision: 'APPROVE', action, from, to, hours: action === 'HOURS' ? `${h1}–${h2}` : undefined, move_to: action === 'MOVE' ? move?.id : undefined, replacement_id: action !== 'HOURS' && repl ? repl.id : undefined })}>
          {saving ? 'Saving…' : 'Approve'}</button>
      </div>
    </div>
  );
};
