/** (27 Dec 2026) Setup: the limits, and the people who have no Merchant Visit user. */
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { savePerson } from '../../services/resourceService';
import { branchShort, type BranchLoad, type Roster } from '../../utils/resourcePlan';
import { BusyLabel, btnLight, btnPrimary, btnRow } from '../MaterialsUi';
import { LimitsCard } from './BranchesView';
import { Empty, card, field, label, muted } from './rmUi';

export const SetupView: React.FC<{ roster: Roster; loads: BranchLoad[] | null; onSaveLimits: (l: { busy: number; free: number; min_staff: number }) => Promise<boolean>; onSaved: (text: string) => void }> = ({ roster, loads, onSaveLimits, onSaved }) => {
  const { page } = roster, edit = page.can_edit;
  const [f, setF] = useState<{ staff_id: string; name: string; branch_id: string; old: boolean } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [ask, setAsk] = useState('');
  const run = async (job: () => Promise<unknown>, text: string) => {
    setBusy(true); setError('');
    try { await job(); setF(null); setAsk(''); onSaved(text); } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(false); }
  };
  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      <LimitsCard limits={page.limits} target={page.target} loads={loads || []} canEdit={edit} onSave={onSaveLimits} />
      <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4`} aria-label="Staff without a user">
        <div className="flex items-start justify-between gap-3">
          <div><h3 className="text-base font-semibold">Staff without a user</h3><p className={`text-sm ${muted}`}>Add people who do not use the Merchant Visit app, so their leave can be recorded. Everyone else comes from the staff list.</p></div>
          {edit && !f && <button type="button" className={`${btnPrimary} shrink-0`} onClick={() => { setError(''); setF({ staff_id: '', name: '', branch_id: '', old: false }); }}><Plus className="w-4 h-4" aria-hidden />Add</button>}
        </div>
        {f && (
          <form className="rounded-2xl bg-slate-50 p-4 grid sm:grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); void run(() => savePerson(f), `${f.name} saved`); }}>
            <label className={label}>Name<input className={field} autoFocus value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label className={label}>Staff ID<input className={field} value={f.staff_id} maxLength={40} disabled={f.old} onChange={(e) => setF({ ...f, staff_id: e.target.value.trim() })} /></label>
            <label className={`${label} sm:col-span-2`}>Branch<select className={field} value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}><option value="">Choose the branch</option>{page.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <div className="sm:col-span-2 flex justify-end gap-2"><button type="button" className={btnLight} disabled={busy} onClick={() => setF(null)}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy || !f.name.trim() || !f.staff_id || !f.branch_id}><BusyLabel busy={busy}>Save</BusyLabel></button></div>
          </form>
        )}
        {error && <p role="alert" className="rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">{error}</p>}
        {!edit ? <p className="text-sm text-slate-500">Only an Admin can see and change this list.</p> : !page.people.length ? !f && <Empty title="No one added" /> : (
          <ul className="divide-y divide-slate-100">{page.people.map((x) => (
            <li key={x.id} className="py-2.5 flex items-center justify-between gap-3">
              <span className="min-w-0"><span className="block text-sm truncate">{x.name}</span><span className="block text-xs text-slate-500">{x.id}, {branchShort(roster.branchById.get(x.branch_id)?.name || x.branch_id)}</span></span>
              {ask === x.id ? <span className="flex items-center gap-2 text-xs">Take off the list?<button type="button" className={btnRow} disabled={busy} onClick={() => setAsk('')}>Keep</button><button type="button" className={btnRow} disabled={busy} onClick={() => void run(() => savePerson({ staff_id: x.id, active: false }), `${x.name} taken off`)}>Take off</button></span>
                : <span className="flex gap-2"><button type="button" className={btnRow} onClick={() => { setError(''); setF({ staff_id: x.id, name: x.name, branch_id: x.branch_id, old: true }); }}>Edit</button><button type="button" className={btnRow} onClick={() => setAsk(x.id)}>Take off</button></span>}
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
};
