/** (27 Dec 2026) Small shared pieces of Resource Management. */
import React, { useMemo, useState } from 'react';
import { Check, Minus, Plus, Search, X } from 'lucide-react';
import type { LeaveKind, RmStaff } from '../../services/resourceService';
import { branchCode, branchShort, type LoadStatus, type Roster } from '../../utils/resourcePlan';
import { CAPSULE_BTN_ACTIVE_CLS, CAPSULE_BTN_INACTIVE_CLS, CAPSULE_PILL_CLS, CAPSULE_TRACK_CLS, PillMotion } from '../PillMotion';

export const card = 'surface-card-light text-[#002f49]';
export const muted = 'text-slate-500';
export const field = 'w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 outline-none focus:border-[#2f7fb5] focus:ring-4 focus:ring-[#2f7fb5]/10 transition';
/** Staff at a branch on a day: one set of colours for the calendar and the map. */
export const COVER = {
  full: { label: 'Everyone', bg: '#dcebf5', ink: '#3c6f93' }, some: { label: 'Some away', bg: '#8dbbd9', ink: '#0d3a57' }, few: { label: 'Too few', bg: '#e3b04f', ink: '#3f2a02' }, rest: { label: 'Day off', bg: '#f1f5f9', ink: '#64748b' },
};
export const coverOf = (c: { here: number; total: number; short: boolean }, rest = false) => COVER[rest ? 'rest' : c.short ? 'few' : c.here < c.total ? 'some' : 'full'];
export const label = 'flex flex-col gap-1.5 text-xs font-semibold text-slate-600';
export const th = 'px-3 py-2.5 whitespace-nowrap';
export const td = 'px-3 py-2.5 text-sm whitespace-nowrap';

/** One colour for each thing a person can be doing; the same on every tab. */
export const TONE = { branch: '#2f7fb5', booth: '#c98a1b', standby: '#b5657f', pos_mobile: '#4fb0c6', other_duty: '#a3866a', market: '#1f9a7c', leave: '#9b2c2c', sick: '#8276c9', late: '#7e8ea0' } as const;
const SOFT = { branch: 'bg-[#e8f2f9] text-[#23618b]', booth: 'bg-[#fbf2e0] text-[#8a5c0c]', standby: 'bg-[#f8eaef] text-[#8f3f5b]', pos_mobile: 'bg-[#e4f4f8] text-[#1f6f84]', other_duty: 'bg-[#f3ede6] text-[#6d5438]', market: 'bg-[#e5f5f0] text-[#14705a]', leave: 'bg-[#f9eaea] text-[#8f2626]', sick: 'bg-[#efedf9] text-[#5a4fa3]', late: 'bg-slate-100 text-slate-600' } as const;
export type Tone = keyof typeof TONE;
/** The tag of a leave type: the colour of its line in the Leave graph (dark red, purple, amber, grey). */
const KIND_TONE: Record<LeaveKind, Tone> = { ANNUAL: 'leave', SICK: 'sick', LATE: 'booth', EARLY: 'late' };
export const kindTone = (k: LeaveKind): Tone => KIND_TONE[k];
export const Tag: React.FC<{ tone: Tone; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${SOFT[tone]}`}>{children}</span>
);
export const STATUS: Record<LoadStatus, { label: string; bar: string; cls: string }> = {
  busy: { label: 'Too busy', bar: '#d9982b', cls: 'bg-[#fbf2e0] text-[#8a5c0c]' },
  normal: { label: 'Normal', bar: '#2f7fb5', cls: 'bg-[#e8f2f9] text-[#23618b]' },
  free: { label: 'Has time to help', bar: '#1f9a7c', cls: 'bg-[#e5f5f0] text-[#14705a]' },
  none: { label: 'Not enough data', bar: '#cbd5e1', cls: 'bg-slate-100 text-slate-500' },
};
export const StatusTag: React.FC<{ s: LoadStatus }> = ({ s }) => <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS[s].cls}`}>{STATUS[s].label}</span>;

/** The sliding switch of the portal. Scrolls sideways when a phone is too narrow for it. */
export function Seg<T extends string>({ id, items, value, onChange, name, big, fill }: {
  id: string; items: Array<{ id: T; label: string; icon?: React.ElementType }>; value: T; onChange: (v: T) => void; name: string; big?: boolean; fill?: boolean;
}) {
  return (
    <div className={fill ? 'w-full' : 'max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'}>
      <div className={`${CAPSULE_TRACK_CLS} ${fill ? '!flex w-full' : ''}`} role="tablist" aria-label={name}>
        {items.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={(e) => { onChange(t.id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}
            className={`relative ${big ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'} ${fill ? 'flex-1 justify-center' : ''} rounded-full cursor-pointer transition-colors select-none whitespace-nowrap inline-flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-[#2f7fb5]/40 outline-none ${value === t.id ? CAPSULE_BTN_ACTIVE_CLS : CAPSULE_BTN_INACTIVE_CLS}`}>
            {value === t.id && <PillMotion layoutId={`rm-${id}`} aria-hidden className={CAPSULE_PILL_CLS} />}
            <span className="relative z-10 inline-flex items-center gap-1.5">{t.icon && <t.icon className="w-4 h-4 max-sm:hidden" aria-hidden />}{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export const Stepper: React.FC<{ value: number; set: (v: number) => void; min: number; max: number; step?: number; name: string; disabled?: boolean }> = ({ value, set, min, max, step = 1, name, disabled }) => {
  const go = (d: number) => set(Math.min(max, Math.max(min, Math.round((value + d) * 10) / 10)));
  const b = 'w-8 h-8 grid place-items-center rounded-full text-slate-600 hover:bg-white hover:shadow-2xs cursor-pointer transition disabled:opacity-30 disabled:cursor-default';
  return (
    <div className="inline-flex items-center rounded-full bg-slate-100 p-0.5 shrink-0" role="group" aria-label={name}>
      <button type="button" className={b} onClick={() => go(-step)} disabled={disabled || value <= min} aria-label={`${name}: less`}><Minus className="w-3.5 h-3.5" /></button>
      <output className="font-figure min-w-11 text-center text-sm font-semibold text-slate-800">{value}</output>
      <button type="button" className={b} onClick={() => go(step)} disabled={disabled || value >= max} aria-label={`${name}: more`}><Plus className="w-3.5 h-3.5" /></button>
    </div>
  );
};

export const SearchBox: React.FC<{ value: string; set: (v: string) => void; hint: string; className?: string }> = ({ value, set, hint, className = '' }) => (
  <div className={`relative ${className}`}>
    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
    <input value={value} onChange={(e) => set(e.target.value)} placeholder={hint} aria-label={hint} className={`${field} !pl-9`} />
  </div>
);

/** A figure card; with onClick it works as a filter. */
export const Figure: React.FC<{ value: React.ReactNode; text: string; sub?: string; tone?: string; on?: boolean; onClick?: () => void }> = ({ value, text, sub, tone, on, onClick }) => {
  const inner = (
    <>
      <span className="flex items-center gap-2 text-xs font-medium text-slate-500">{tone && <i className="w-2 h-2 rounded-full shrink-0" style={{ background: tone }} aria-hidden />}{text}</span>
      <span className="font-figure text-[28px] leading-none font-semibold tracking-tight text-[#002f49]">{value}</span>
      {sub && <span className="text-xs text-slate-500">{sub}</span>}
    </>
  );
  const cls = `${card} !rounded-2xl p-4 flex flex-col gap-2 text-left min-w-0`;
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={!!on} className={`${cls} cursor-pointer active:scale-[0.985] transition ${on ? '!border-[#2f7fb5] ring-4 ring-[#2f7fb5]/10' : ''}`}>{inner}</button>
    : <div className={cls}>{inner}</div>;
};

export const Empty: React.FC<{ title: string; text?: string; children?: React.ReactNode }> = ({ title, text, children }) => (
  <div className="py-10 px-6 text-center flex flex-col items-center gap-1.5">
    <p className="text-sm font-semibold text-slate-700">{title}</p>
    {text && <p className="text-sm text-slate-500 max-w-md">{text}</p>}
    {children}
  </div>
);

/** Choose one or more people: type a name, staff ID or branch. */
export const StaffPicker: React.FC<{ roster: Roster; ids: string[]; set: (ids: string[]) => void }> = ({ roster, ids, set }) => {
  const [q, setQ] = useState('');
  const place = (s: RmStaff) => {
    if (s.group === 'Special Shift') return 'Special Shift';
    const b = branchShort(roster.branchById.get(s.branch_id || '')?.name || 'No branch');
    return s.group ? `${b} · ${s.group}` : b;
  };
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? roster.allStaff.filter((s) => `${s.name} ${s.id} ${roster.branchById.get(s.branch_id || '')?.name || ''} ${branchCode(s.branch_id)} ${s.group || ''}`.toLowerCase().includes(t)).slice(0, 50) : [];
  }, [q, roster]);
  const toggle = (id: string) => set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <div className="flex flex-col gap-2">
      {ids.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => {
            const s = roster.allStaffById.get(id);
            return (
              <span key={id} className="inline-flex items-center gap-1 rounded-full bg-[#e8f2f9] text-[#23618b] text-xs font-medium pl-3 pr-1 py-1">
                {s?.name || id}{s ? `, ${place(s)}` : ''}
                <button type="button" onClick={() => toggle(id)} aria-label={`Take out ${s?.name || id}`} className="w-5 h-5 grid place-items-center rounded-full hover:bg-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            );
          })}
        </div>
      )}
      <SearchBox value={q} set={setQ} hint="Name, staff ID or branch" />
      {q.trim() && (
        <div role="listbox" aria-label="Staff" aria-multiselectable className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {found.map((s) => {
            const on = ids.includes(s.id);
            return (
              <button key={s.id} type="button" role="option" aria-selected={on} onClick={() => { toggle(s.id); if (!on) setQ(''); }} className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50 cursor-pointer">
                <span className="min-w-0"><span className="block text-sm text-slate-800 truncate">{s.name}</span><span className="block text-xs text-slate-500 truncate">{s.id}, {place(s)}</span></span>
                {on && <Check className="w-4 h-4 text-[#2f7fb5] shrink-0" aria-hidden />}
              </button>
            );
          })}
          {!found.length && <p className="px-3 py-3 text-sm text-slate-500">No one found. A person without a user can be added in Setup.</p>}
        </div>
      )}
    </div>
  );
};
