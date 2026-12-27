/** (27 Dec 2026) Add or edit a leave record: Annual Leave, Sick Leave, Late, Leave early. Opened from Today, Calendar and Leave records. */
import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Trash2 } from 'lucide-react';
import { removeLeave, saveLeave, type LeaveKind, type LeavePart, type LeaveRow } from '../../services/resourceService';
import { LEAVE_KINDS, LEAVE_PARTS, branchShort, isFullLeave, leaveCheck, leaveLabel, type Roster } from '../../utils/resourcePlan';
import { rangeLong } from '../../utils/reportPeriods';
import { addDaysYmd } from '../../utils/time';
import { BusyLabel, MaterialDialog, btnLight, btnPrimary } from '../MaterialsUi';
import { Seg, StaffPicker, field, label } from './rmUi';

export interface LeaveDraft { row?: LeaveRow; staff_ids?: string[]; day?: string }

export const LeaveForm: React.FC<{ roster: Roster; draft: LeaveDraft; onClose: () => void; onSaved: (text: string) => void }> = ({ roster, draft, onClose, onSaved }) => {
  const { row } = draft, today = roster.page.today;
  const [ids, setIds] = useState<string[]>(row ? [row.staff_id] : draft.staff_ids || []);
  const [kind, setKind] = useState<LeaveKind>(row?.kind || 'ANNUAL');
  const [start, setStart] = useState(row?.start || draft.day || today);
  const [end, setEnd] = useState(row?.end || draft.day || today);
  const [part, setPart] = useState<LeavePart>(row?.part || 'FULL');
  const [time, setTime] = useState(row?.time || '');
  const [by, setBy] = useState(row?.approved_by || '');
  const [note, setNote] = useState(row?.note || '');
  const [busy, setBusy] = useState(false), [asking, setAsking] = useState(false), [error, setError] = useState('');

  const leave = isFullLeave({ kind }), last = leave ? end : start, oneDay = start === last;
  const names = useMemo(() => [...new Set([...roster.page.leave.map((l) => l.approved_by), ...roster.page.staff.map((s) => s.supervisor || '')].filter(Boolean))].sort(), [roster]);
  const check = useMemo(() => leaveCheck(roster, ids, { kind, start, end: last }), [roster, ids, kind, start, last]);
  const warn = [...check.short.map((x) => `${x}.`), ...check.shifts.map((x) => `${x} is planned on these dates.`)];
  const ready = ids.length > 0 && start && last && last >= start && by.trim();

  const run = async (job: () => Promise<string>) => {
    setBusy(true); setError('');
    try { onSaved(await job()); } catch (e: any) { setError(String(e?.message || e)); setBusy(false); setAsking(false); }
  };
  const save = () => run(async () => {
    const r = await saveLeave({ ...(row ? { id: row.id } : { staff_ids: ids }), kind, start_date: start, end_date: last, part: leave && oneDay ? part : 'FULL', at_time: leave ? '' : time, approved_by: by.trim(), note: note.trim() });
    return row ? 'Record updated' : r.saved === 1 ? '1 record saved' : `${r.saved} records saved`;
  });
  const person = row ? roster.staffById.get(row.staff_id) : null;

  return (
    <MaterialDialog open title={row ? 'Edit record' : 'Add a record'} sub={row ? `${row.staff_name}, ${branchShort(roster.branchById.get(person?.branch_id || '')?.name || row.staff_id)}` : 'Already approved in the Telegram group'} busy={busy} onClose={onClose}
      footer={asking && row ? (
        <>
          <span className="mr-auto text-sm text-slate-700">Remove this {leaveLabel(row.kind)} record?</span>
          <button type="button" className={btnLight} disabled={busy} onClick={() => setAsking(false)}>Keep</button>
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => void run(async () => { await removeLeave(row.id); return 'Record removed'; })}><BusyLabel busy={busy}>Remove record</BusyLabel></button>
        </>
      ) : (
        <>
          {row && <button type="button" className={`${btnLight} mr-auto`} disabled={busy} onClick={() => setAsking(true)}><Trash2 className="w-3.5 h-3.5" aria-hidden />Remove</button>}
          <button type="button" className={btnLight} disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={busy || !ready} onClick={() => void save()}><BusyLabel busy={busy}>{row ? 'Save changes' : ids.length > 1 ? `Save ${ids.length} records` : 'Save record'}</BusyLabel></button>
        </>
      )}>
      <div className="flex flex-col gap-5">
        {!row && <div className={label}><span>Staff</span><StaffPicker roster={roster} ids={ids} set={setIds} /></div>}
        <div className={label}><span>Type</span><Seg id="kind" name="Type" fill value={kind} onChange={setKind} items={LEAVE_KINDS.map((k) => ({ id: k.k, label: k.label.replace(' Leave', '') }))} /></div>
        {leave ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>From<input type="date" className={field} value={start} min={addDaysYmd(today, -400)} max={addDaysYmd(today, 400)} onChange={(e) => { const v = e.target.value; setStart(v); if (v && (!end || end < v || oneDay)) setEnd(v); }} /></label>
              <label className={label}>To<input type="date" className={field} value={end} min={start} max={addDaysYmd(today, 400)} onChange={(e) => setEnd(e.target.value)} /></label>
            </div>
            {oneDay && <div className={label}><span>Day</span><Seg id="part" name="Day" fill value={part} onChange={setPart} items={LEAVE_PARTS.map((p) => ({ id: p.k, label: p.label }))} /></div>}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>Date<input type="date" className={field} value={start} min={addDaysYmd(today, -400)} max={addDaysYmd(today, 400)} onChange={(e) => { setStart(e.target.value); setEnd(e.target.value); }} /></label>
            <label className={label}>{kind === 'LATE' ? 'Arrives at' : 'Leaves at'}<input type="time" className={field} value={time} onChange={(e) => setTime(e.target.value)} /></label>
          </div>
        )}
        <label className={label}>Approved by<input className={field} list="rm-approvers" value={by} maxLength={120} onChange={(e) => setBy(e.target.value)} placeholder="Supervisor or manager" /></label>
        <datalist id="rm-approvers">{names.map((n) => <option key={n} value={n} />)}</datalist>
        <label className={label}><span>Note <span className="font-normal text-slate-400">(optional, Viewers cannot see it)</span></span><input className={field} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
        {ids.length > 0 && start && last >= start && (
          <div className={`flex gap-2.5 rounded-xl px-3.5 py-3 text-sm ${warn.length ? 'bg-[#fbf2e0] text-[#7a520b]' : 'bg-[#e5f5f0] text-[#14604e]'}`} role="status">
            {warn.length ? <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> : <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />}
            <div>{warn.length ? <>{warn.slice(0, 4).map((w) => <p key={w}>{w}</p>)}{warn.length > 4 && <p>And {warn.length - 4} more.</p>}<p className="mt-1 opacity-80">You can still save. {check.shifts.length > 0 && 'Change the team in KHQR Refreshment Plan.'}</p></>
              : <p>{leave ? 'The branch keeps enough staff. ' : ''}No booth or market on {rangeLong(start, last)}.</p>}</div>
          </div>
        )}
        {error && <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">{error}</p>}
      </div>
    </MaterialDialog>
  );
};
