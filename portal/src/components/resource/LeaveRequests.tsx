/** (30 Dec 2026, SQL 90) Leave requests from the Merchant Visit app: Admin HQ answers them here; Setup says which manager answers in the app. */
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  decideLeaveRequest, deleteLeaveRequest, fetchLeavePhoto, fetchLeaveRequests, saveLeaveApprover, saveLeaveTelegram,
  type ApproverItem, type ApproverScope, type LeaveApprover, type LeaveRequest, type LeaveRequestPage, type RequestStatus, type RmBranch,
} from '../../services/resourceService';
import { OP_HALL, branchShort, compareBranchCode, leaveLabel } from '../../utils/resourcePlan';
import { stampPP } from '../../utils/time';
import { BusyLabel, MaterialDialog, btnLight, btnPrimary, btnRow } from '../MaterialsUi';
import { Empty, SearchBox, Seg, Tag, card, field, kindTone, label, muted, td, th } from './rmUi';

const STATUS: Record<RequestStatus, { text: string; cls: string }> = {
  WAIT: { text: 'Waiting', cls: 'bg-[#fbf2e0] text-[#8a5c0c]' }, APPROVED: { text: 'Approved', cls: 'bg-[#e5f5f0] text-[#14705a]' },
  DECLINED: { text: 'Not approved', cls: 'bg-slate-100 text-slate-600' }, CANCELLED: { text: 'Deleted by staff', cls: 'bg-slate-100 text-slate-600' }, REMOVED: { text: 'Record removed', cls: 'bg-slate-100 text-slate-600' },
};
/** (SQL 95) A cancel request that was approved is the end of that leave; any other cancelled request was deleted by the staff member while it waited. */
const statusText = (r: LeaveRequest) => (r.gone ? 'Deleted' : r.status === 'CANCELLED' && r.cancel && r.by ? 'Leave cancelled' : STATUS[r.status].text);
const problem = (text: string) => <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">{text}</p>;

/** The requests, read when the tab opens and with Refresh. undefined = loading, null = SQL 90 is not installed. */
function useRequests(again: number) {
  const [data, setData] = useState<LeaveRequestPage | null | undefined>(undefined), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    fetchLeaveRequests().then((d) => { if (live) { setData(d); setError(''); } }).catch((e) => { if (live) setError(String(e?.message || e)); });
    return () => { live = false; };
  }, [again]);
  return { data, setData, error };
}

export const LeaveRequests: React.FC<{ again: number; onSaved: (text: string) => void }> = ({ again, onSaved }) => {
  const { data, setData, error } = useRequests(again);
  const [view, setView] = useState<'wait' | 'done'>('wait'), [ask, setAsk] = useState<{ r: LeaveRequest; yes: boolean } | null>(null), [why, setWhy] = useState(''), [drop, setDrop] = useState<LeaveRequest | null>(null), [busy, setBusy] = useState(0), [fail, setFail] = useState(''), [photo, setPhoto] = useState<{ r: LeaveRequest; src: string; error: string } | null>(null);
  if (data === null || (data === undefined && !error)) return null;
  const rows = !data ? [] : view === 'wait' ? data.waiting : data.decided;
  const decide = async (r: LeaveRequest, approve: boolean) => {
    setBusy(r.id); setFail('');
    try { setData(await decideLeaveRequest(r, approve, why.trim())); setAsk(null); setWhy(''); onSaved(approve ? `${r.name}: ${r.cancel ? 'leave cancelled' : r.was ? 'change approved' : 'approved'}` : `${r.name}: not approved`); }
    catch (e: any) { setFail(String(e?.message || e)); fetchLeaveRequests().then((d) => d && setData(d)).catch(() => undefined); } finally { setBusy(0); }
  };
  const remove = async (r: LeaveRequest) => {
    setBusy(r.id); setFail('');
    try { setData(await deleteLeaveRequest(r)); setDrop(null); onSaved(`${r.name}: request deleted`); }
    catch (e: any) { setFail(String(e?.message || e)); fetchLeaveRequests().then((d) => d && setData(d)).catch(() => undefined); } finally { setBusy(0); }
  };
  const openPhoto = (r: LeaveRequest) => {
    const put = (x: { src: string; error: string }) => setPhoto((p) => (p?.r.id === r.id ? { r, ...x } : p));   // closed or another one opened meanwhile: left alone
    setPhoto({ r, src: '', error: '' });
    fetchLeavePhoto(r.id).then((src) => put({ src, error: '' })).catch((e) => put({ src: '', error: String(e?.message || e) }));
  };
  return (
    <section className={`${card} !rounded-2xl overflow-hidden`} aria-label="Leave requests">
      <div className="p-5 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-base font-semibold">Leave requests</h3><p className={`text-sm ${muted}`}>Sent by staff in the Merchant Visit app. An approved request becomes a leave record.</p></div>
        <Seg id="lr" name="Leave requests" value={view} onChange={setView} items={[{ id: 'wait', label: `Waiting (${data?.waiting.length || 0})` }, { id: 'done', label: 'Answered' }]} />
      </div>
      {(error || (fail && !ask && !drop)) && <div className="px-5 pb-4">{problem(error || fail)}</div>}
      {!rows.length ? !error && <div className="border-t border-slate-100"><Empty title={view === 'wait' ? 'No request is waiting' : 'No answered request yet'} /></div> : (
        <div className="overflow-x-auto"><table className="w-full text-left">
          <thead><tr>{['Staff', 'Type', 'Date', 'Reason', view === 'wait' ? 'Approver' : 'Result', view === 'wait' ? 'Sent' : 'Answered', ...(view === 'wait' ? ['Action'] : [])].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'text-left' : 'text-center'}`}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((r) => (
            <tr key={r.id}>
              <td className={td}><span className="block">{r.name}</span><span className="block text-xs text-slate-500">{r.staff_id}{r.branch ? `, ${branchShort(r.branch)}` : ''}</span></td>
              <td className={`${td} text-center`}><Tag tone={kindTone(r.kind)}>{leaveLabel(r.kind)}</Tag></td>
              <td className={`${td} text-center ${r.was ? '!whitespace-normal min-w-52' : ''}`}><span className="block">{r.when}</span>
                {r.cancel ? <span className="block text-xs text-[#23618b] mt-0.5">Asks to cancel this approved leave</span> : r.was ? <span className="block text-xs text-[#23618b] mt-0.5">Change. Before: {r.was}</span>
                  : r.edited && view === 'wait' ? <span className="block text-xs text-slate-500 mt-0.5">Edited by the staff member</span> : null}</td>
              <td className={`${td} text-center !whitespace-normal min-w-44 max-w-72 break-words`}><span className="block">{r.reason}</span>{r.photo && <button type="button" className={`${btnRow} mt-1.5`} aria-label={`View photo of ${r.name}`} onClick={() => openPhoto(r)}>View photo</button>}</td>
              {view === 'wait' ? <td className={`${td} text-center`}>{r.to}</td> : (
                <td className={`${td} text-center !whitespace-normal`}><span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS[r.status].cls}`}>{statusText(r)}</span>
                  {(r.by || r.answer) && <span className="block text-xs text-slate-500 mt-1">{[r.by, r.answer].filter(Boolean).join(': ')}</span>}</td>)}
              <td className={`${td} text-center`}>{stampPP(new Date((view === 'wait' ? r.sent_at : r.decided_at) || r.sent_at))}</td>
              {view === 'wait' && <td className={`${td} text-center`}><span className="inline-flex items-center gap-2">
                {data?.super && <button type="button" className={btnRow} disabled={!!busy} aria-label={`Delete request of ${r.name}, ${r.when}`} onClick={() => { setFail(''); setDrop(r); }}>Delete</button>}
                <button type="button" className={btnRow} disabled={!!busy} onClick={() => { setFail(''); setWhy(''); setAsk({ r, yes: false }); }}>Not approve</button>
                <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => { setFail(''); setWhy(''); setAsk({ r, yes: true }); }}>Approve</button></span></td>}
            </tr>))}</tbody>
        </table></div>
      )}
      <MaterialDialog open={!!photo} title="Photo of the request" sub={photo ? `${photo.r.name}, ${leaveLabel(photo.r.kind)}, ${photo.r.when}` : ''} onClose={() => setPhoto(null)}
        footer={<button type="button" className={btnLight} onClick={() => setPhoto(null)}>Close</button>}>
        {photo?.error ? problem(photo.error) : photo?.src ? <img src={photo.src} alt={`Sent by ${photo.r.name}`} className="block mx-auto max-w-full max-h-[65vh] object-contain rounded-xl bg-slate-50" /> : <p role="status" className={`py-10 text-center text-sm ${muted}`}>Opening the photo…</p>}
      </MaterialDialog>
      <MaterialDialog open={!!drop} title="Delete request" sub={drop ? `${drop.name}, ${leaveLabel(drop.kind)}, ${drop.when}` : ''} busy={!!busy} onClose={() => setDrop(null)}
        footer={<><button type="button" className={btnLight} disabled={!!busy} onClick={() => setDrop(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={!!busy} onClick={() => drop && void remove(drop)}><BusyLabel busy={!!busy}>Delete</BusyLabel></button></>}>
        <div className="flex flex-col gap-4"><p className="text-sm text-slate-700">{drop?.cancel || drop?.was ? 'The request is deleted. The approved leave stays as it is.' : 'The request is deleted and no leave is recorded.'}{data?.telegram ? ' The Telegram post then shows it as deleted.' : ''}</p>{fail && problem(fail)}</div>
      </MaterialDialog>
      <MaterialDialog open={!!ask} title={ask?.yes ? 'Approve' : 'Not approve'} sub={ask ? `${ask.r.name}, ${leaveLabel(ask.r.kind)}, ${ask.r.when}` : ''} busy={!!busy} onClose={() => setAsk(null)}
        footer={<><button type="button" className={btnLight} disabled={!!busy} onClick={() => setAsk(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={!!busy || (!ask?.yes && !why.trim())} onClick={() => ask && void decide(ask.r, ask.yes)}><BusyLabel busy={!!busy}>{ask?.yes ? 'Approve' : 'Not approve'}</BusyLabel></button></>}>
        <div className="flex flex-col gap-4"><label className={label}>{ask?.yes ? 'Remark (optional)' : 'Why is it not approved?'}<input className={field} value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} placeholder={data?.telegram ? 'The staff member and the Telegram group see this' : 'The staff member sees this'} /></label>{fail && problem(fail)}</div>
      </MaterialDialog>
    </section>
  );
};

const SCOPES: Array<{ id: ApproverScope; label: string }> = [{ id: 'ZONE', label: 'Zone' }, { id: 'BRANCH', label: 'Branch' }, { id: 'STAFF', label: 'Staff' }];
const keyOf = (i: ApproverItem) => `${i.scope}|${i.target}`;

export const LeaveApprovers: React.FC<{ again: number; branches: RmBranch[]; onSaved: (text: string) => void }> = ({ again, branches, onSaved }) => {
  const { data, setData, error } = useRequests(again);
  const [edit, setEdit] = useState<{ id: string; items: ApproverItem[]; old: boolean } | null>(null), [scope, setScope] = useState<ApproverScope>('ZONE'), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [fail, setFail] = useState('');
  const options = useMemo(() => ({
    ZONE: (data?.zones || []).map((z) => ({ id: z.id, name: z.name, sub: 'Zone-Lead' })),
    BRANCH: branches.filter((b) => b.id !== OP_HALL).sort((a, b) => compareBranchCode(a, b)).map((b) => ({ id: b.id, name: branchShort(b.name), sub: b.id })),
    STAFF: (data?.staff || []).map((s) => ({ id: s.id, name: s.name, sub: `${s.id}${s.branch ? `, ${branchShort(s.branch)}` : ''}` })),
  }), [data, branches]);
  if (data === null || (data === undefined && !error)) return null;
  const nameOf = (i: ApproverItem) => { const o = options[i.scope].find((x) => x.id === i.target)?.name || i.target; return i.scope === 'ZONE' ? `Zone of ${o}` : o; };
  const taken = new Map<string, string>();
  data?.approvers.forEach((a) => { if (a.id !== edit?.id) a.items.forEach((i) => taken.set(keyOf(i), a.name)); });
  const mine = new Set(edit?.items.map(keyOf)), t = q.trim().toLowerCase();
  const shown = options[scope].filter((o) => (scope !== 'STAFF' || o.id !== edit?.id) && (!t || `${o.name} ${o.sub}`.toLowerCase().includes(t)));
  const run = async (job: () => Promise<LeaveRequestPage>, text: string) => { setBusy(true); setFail(''); try { setData(await job()); setEdit(null); onSaved(text); } catch (e: any) { setFail(String(e?.message || e)); } finally { setBusy(false); } };
  const open = (a?: LeaveApprover) => { setFail(''); setQ(''); setScope(a?.items[0]?.scope || 'ZONE'); setEdit({ id: a?.id || '', items: a?.items || [], old: !!a }); };
  const flip = (i: ApproverItem) => setEdit((e) => e && { ...e, items: mine.has(keyOf(i)) ? e.items.filter((x) => keyOf(x) !== keyOf(i)) : [...e.items, i] });
  return (
    <section className={`${card} !rounded-2xl overflow-hidden`} aria-label="Leave approvers">
      <div className="p-5 flex items-start justify-between gap-3">
        <div><h3 className="text-base font-semibold">Leave approvers</h3><p className={`text-sm ${muted}`}>Choose who approves the requests of each zone, branch or staff member in the app. Admin HQ can always approve.</p></div>
        {data && <button type="button" className={`${btnPrimary} shrink-0`} onClick={() => open()}><Plus className="w-4 h-4" aria-hidden />Add approver</button>}
      </div>
      {(error || (fail && !edit)) && <div className="px-5 pb-4">{problem(error || fail)}</div>}
      {!!data?.approvers.length && (
        <div className="overflow-x-auto"><table className="w-full text-left">
          <thead><tr>{['Manager', 'Approves for', 'Staff', 'Action'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'text-left' : 'text-center'}`}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{data.approvers.map((a) => (
            <tr key={a.id}>
              <td className={td}><span className="block">{a.name}</span><span className="block text-xs text-slate-500">{a.id}{a.branch ? `, ${branchShort(a.branch)}` : ''}{a.active ? (a.telegram === false ? ', Telegram not linked' : '') : ', not in the staff list now'}</span></td>
              <td className={`${td} text-center !whitespace-normal`}>{a.items.slice(0, 6).map(nameOf).join(', ')}{a.items.length > 6 && `, and ${a.items.length - 6} more`}</td>
              <td className={`${td} text-center`}>{a.staff}</td>
              <td className={`${td} text-center`}><button type="button" className={btnRow} aria-label={`Edit ${a.name}`} onClick={() => open(a)}>Edit</button></td>
            </tr>))}</tbody>
        </table></div>
      )}
      {data && <p className="px-5 py-3.5 border-t border-slate-100 text-sm text-slate-600">{data.no_approver ? `${data.no_approver} staff have no approver yet. Their requests go to Admin HQ.` : 'Every staff member has an approver.'}</p>}
      {data && (
        <div className="px-5 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><p className="text-sm font-semibold">Post requests to Telegram</p>
            <p className={`text-sm ${muted}`}>{data.group ? `Group: ${data.group}. The post shows the type, date, reason and remark, never the photo.${data.buttons ? ' Managers can answer there.' : ''}` : 'No group is linked yet. Link it in the Google Sheet: Registration App, Telegram groups, Leave Request group.'}</p></div>
          {data.super ? <button type="button" role="switch" aria-checked={!!data.telegram} aria-label="Post requests to Telegram" disabled={busy || (!data.group && !data.telegram)} onClick={() => void run(() => saveLeaveTelegram(!data.telegram), data.telegram ? 'Telegram posts are off' : 'Telegram posts are on')}
            className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2f7fb5] ${data.telegram ? 'bg-[#2f7fb5]' : 'bg-slate-300'}`}><span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${data.telegram ? 'translate-x-5' : ''}`} /></button>
            : <span className="text-sm text-slate-500">{data.telegram ? 'On' : 'Off'}, Super Admin can change it</span>}
        </div>
      )}
      <MaterialDialog open={!!edit} title={edit?.old ? 'Edit approver' : 'Add approver'} busy={busy} onClose={() => setEdit(null)}
        footer={<><button type="button" className={btnLight} disabled={busy} onClick={() => setEdit(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || !edit?.id || (!edit.old && !edit.items.length)}
          onClick={() => edit && void run(() => saveLeaveApprover(edit.id, edit.items), edit.items.length ? 'Approver saved' : 'Approver taken off')}><BusyLabel busy={busy}>{edit?.old && !edit.items.length ? 'Take off approver' : 'Save'}</BusyLabel></button></>}>
        {edit && <div className="flex flex-col gap-5">
          <label className={label}>Manager<select className={field} value={edit.id} disabled={edit.old} onChange={(e) => { const v = e.target.value, had = data?.approvers.find((a) => a.id === v); setEdit({ id: v, items: had ? had.items : edit.items.filter((i) => i.scope !== 'STAFF' || i.target !== v), old: !!had }); }}>
            <option value="">Choose the manager</option>{edit.old && !data?.staff.some((s) => s.id === edit.id) && <option value={edit.id}>{data?.approvers.find((a) => a.id === edit.id)?.name || edit.id}</option>}{data?.staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}</select></label>
          <div className={label}><span>Approves for</span>
            {edit.items.length > 0 && <div className="flex flex-wrap gap-1.5">{edit.items.map((i) => <button key={keyOf(i)} type="button" aria-label={`Take off ${nameOf(i)}`} onClick={() => flip(i)} className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f2f9] text-[#23618b] px-3 py-1.5 text-xs font-medium cursor-pointer">{nameOf(i)}<X className="w-3 h-3" aria-hidden /></button>)}</div>}
            <Seg id="lrscope" name="Approves for" fill value={scope} onChange={(s) => { setScope(s); setQ(''); }} items={SCOPES} />
            {scope !== 'ZONE' && <SearchBox value={q} set={setQ} hint={scope === 'STAFF' ? 'Name or staff ID' : 'Branch'} />}
            <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-80 overflow-y-auto font-normal">{shown.map((o) => { const i = { scope, target: o.id }, other = taken.get(keyOf(i)); return (
              <li key={o.id}><label className={`flex items-center gap-3 px-3.5 py-2.5 text-sm ${other ? 'opacity-60' : 'cursor-pointer'}`}><input type="checkbox" className="w-4 h-4 accent-[#2f7fb5]" checked={mine.has(keyOf(i))} disabled={!!other} onChange={() => flip(i)} />
                <span className="min-w-0"><span className="block text-slate-800">{o.name}</span><span className="block text-xs text-slate-500">{other ? `Already with ${other}` : o.sub}</span></span></label></li>); })}
              {!shown.length && <li className="px-3.5 py-6 text-center text-sm text-slate-500">Nothing found</li>}</ul>
            <span className="font-normal text-slate-500">A staff member wins over a branch, and a branch over a zone.</span></div>
          {fail && problem(fail)}
        </div>}
      </MaterialDialog>
    </section>
  );
};
