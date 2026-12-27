/** (27 Dec 2026) Planner: who is the best choice for a booth or market. It only suggests; the team is assigned in KHQR Refreshment Plan. */
import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { HEAD_OFFICE, branchShort, daysBetween, pickTeam, rankStaff, type BranchLoad, type Roster } from '../../utils/resourcePlan';
import { rangeLong } from '../../utils/reportPeriods';
import { btnLight, btnPrimary } from '../MaterialsUi';
import { Empty, Stepper, card, field, label, muted } from './rmUi';

export const PlannerView: React.FC<{ roster: Roster; loads: BranchLoad[] | null; onOpenPlan?: () => void; triggerToast?: (m: string) => void }> = ({ roster, loads, onOpenPlan, triggerToast }) => {
  const { today, to: last, branches, lines } = roster.page;
  const next = useMemo(() => lines.filter((l) => l.end >= today).sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name)), [lines, today]);
  const [event, setEvent] = useState(''), [from, setFrom] = useState(today), [to, setTo] = useState(today), [need, setNeed] = useState(2), [near, setNear] = useState(''), [office, setOffice] = useState(false);
  const [own, setOwn] = useState<string[] | null>(null), [all, setAll] = useState(false);
  const days = useMemo(() => (from && to && to >= from ? daysBetween(from, to).slice(0, 62) : []), [from, to]);
  const { free, away } = useMemo(() => (days.length ? rankStaff(roster, loads, days, near, office) : { free: [], away: [] }), [roster, loads, days, near, office]);
  const picked = useMemo(() => (own ? own.filter((id) => free.some((c) => c.s.id === id)) : pickTeam(free, need)), [own, free, need]);
  const reset = () => setOwn(null);
  const toggle = (id: string) => setOwn(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  // two chosen people of one branch: is the branch still covered?
  const thin = [...new Set(free.filter((c) => picked.includes(c.s.id) && c.s.branch_id !== HEAD_OFFICE).filter((c) => c.left + 1 - free.filter((o) => picked.includes(o.s.id) && o.s.branch_id === c.s.branch_id).length < c.need).map((c) => branchShort(c.branch)))];
  const copy = async () => {
    const text = [event ? next.find((l) => `${l.kind}|${l.id}` === event)?.name : '', rangeLong(from, to), ...free.filter((c) => picked.includes(c.s.id)).map((c) => `${c.s.id} ${c.s.name}, ${branchShort(c.branch)}`)].filter(Boolean).join('\n');
    try { await navigator.clipboard.writeText(text); triggerToast?.('Names copied'); } catch { triggerToast?.('The names could not be copied.'); }
  };
  const list = all ? free : free.slice(0, 15);

  return (
    <div className="grid lg:grid-cols-[23rem_minmax(0,1fr)] gap-4 items-start">
      <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4 lg:sticky lg:top-4`} aria-label="What is needed">
        <div><h2 className="text-base font-semibold">What do you need?</h2><p className={`text-sm ${muted}`}>The best people are suggested straight away.</p></div>
        <label className={label}><span>Booth or market <span className="font-normal text-slate-400">(optional)</span></span>
          <select className={field} value={event} onChange={(e) => { const l = next.find((x) => `${x.kind}|${x.id}` === e.target.value); setEvent(e.target.value); reset(); if (l) { setFrom(l.start > today ? l.start : today); setTo(l.end); } }}>
            <option value="">Choose dates myself</option>{next.map((l) => <option key={`${l.kind}|${l.id}`} value={`${l.kind}|${l.id}`}>{l.name} ({l.kind === 'booth' ? 'Booth' : 'Market'})</option>)}
          </select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>From<input type="date" className={field} value={from} min={today} max={last} onChange={(e) => { const v = e.target.value; setFrom(v); if (v && to < v) setTo(v); setEvent(''); reset(); }} /></label>
          <label className={label}>To<input type="date" className={field} value={to} min={from || today} max={last} onChange={(e) => { setTo(e.target.value); setEvent(''); reset(); }} /></label>
        </div>
        <label className={label}><span>Near which branch? <span className="font-normal text-slate-400">(optional)</span></span>
          <select className={field} value={near} onChange={(e) => { setNear(e.target.value); reset(); }}><option value="">Anywhere</option>{branches.filter((b) => b.lat != null).map((b) => <option key={b.id} value={b.id}>{branchShort(b.name)}</option>)}</select></label>
        <div className="flex items-center justify-between gap-3"><span className="text-sm">How many staff?</span><Stepper name="How many staff" value={need} min={1} max={20} set={(v) => { setNeed(v); reset(); }} /></div>
        <label className="flex items-center gap-2.5 text-sm cursor-pointer"><input type="checkbox" className="w-4 h-4 accent-[#2f7fb5]" checked={office} onChange={(e) => { setOffice(e.target.checked); reset(); }} />Include Head Office staff</label>
      </section>

      <section className={`${card} !rounded-2xl overflow-hidden`} aria-label="Suggested staff">
        <div className="p-5 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-base font-semibold">{own ? 'Your choice' : 'Suggested team'}</h2><p className={`text-sm ${muted}`}>{days.length ? `${picked.length} of ${need} chosen, ${free.length} free on ${rangeLong(from, to)}` : 'Choose the dates.'}</p></div>
          <div className="flex flex-wrap gap-2">
            {own && <button type="button" className={btnLight} onClick={reset}>Suggest again</button>}
            <button type="button" className={btnLight} disabled={!picked.length} onClick={() => void copy()}><Copy className="w-3.5 h-3.5" aria-hidden />Copy names</button>
            {onOpenPlan && <button type="button" className={btnPrimary} onClick={onOpenPlan}><ExternalLink className="w-3.5 h-3.5" aria-hidden />Assign in the plan</button>}
          </div>
        </div>
        {!own && days.length > 0 && picked.length < need && <p className="mx-5 mb-4 rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">Only {picked.length} can go without leaving a branch below its fewest staff. You can still tick others.</p>}
        {thin.length > 0 && <p className="mx-5 mb-4 rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm">Too few staff would stay at {thin.join(', ')}.</p>}
        {!free.length ? <Empty title="No one is free" text="Try other dates, or include Head Office staff." /> : (
          <ul className="border-t border-slate-100 divide-y divide-slate-100">
            {list.map((c, i) => {
              const on = picked.includes(c.s.id);
              const facts = [c.s.branch_id === HEAD_OFFICE ? '' : c.left === Infinity ? '' : c.left < c.need ? `Only ${c.left} would stay at the branch` : `${c.left} stay at the branch`,
                c.shiftDays ? `${c.shiftDays} booth or market days` : 'no booth or market days', c.load != null ? `branch does ${c.load} points a day` : '', c.km != null ? `${c.km.toFixed(1)} km` : '', ...c.notes.map((n) => n.toLowerCase())].filter(Boolean);
              return (
                <li key={c.s.id}>
                  <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(c.s.id)} className={`w-full text-left px-5 py-3.5 flex items-center gap-4 cursor-pointer transition-colors ${on ? 'bg-[#f3f8fc]' : 'hover:bg-slate-50'}`}>
                    <span className={`w-6 h-6 rounded-full grid place-items-center shrink-0 border transition ${on ? 'bg-[#2f7fb5] border-[#2f7fb5] text-white' : 'border-slate-300 bg-white text-transparent'}`}><Check className="w-3.5 h-3.5" aria-hidden /></span>
                    <span className="flex-1 min-w-0"><span className="block text-sm font-medium truncate">{c.s.name}<span className="font-normal text-slate-500">, {branchShort(c.branch)}</span></span>
                      <span className="block text-xs text-slate-500 mt-0.5">{facts.map((f, k) => <React.Fragment key={f}>{k > 0 && ', '}<span className={k === 0 && !c.keeps ? 'text-[#8a5c0c]' : ''}>{f}</span></React.Fragment>)}</span></span>
                    <span className="text-right shrink-0" title="Match out of 100"><span className="font-figure text-lg font-semibold">{c.score}</span><span className="block text-[11px] text-slate-400">{i === 0 && !own ? 'Best match' : 'Match'}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {free.length > 15 && <button type="button" className="w-full py-3 text-sm font-semibold text-[#23618b] border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => setAll(!all)}>{all ? 'Show the first 15' : `Show all ${free.length}`}</button>}
        <details className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium">How the match is worked out{away.length ? `, and ${away.length} who cannot go` : ''}</summary>
          <p className="mt-2">Branch stays covered 40, fair share of booth and market days 25 (30 days before and after today), less busy branch 20, distance 15. Without a branch to be near, distance is left out.</p>
          {away.length > 0 && <ul className="mt-2 columns-1 sm:columns-2 gap-6">{away.map((a) => <li key={a.s.id} className="truncate py-0.5">{a.s.name}: {a.why}</li>)}</ul>}
        </details>
      </section>
    </div>
  );
};
