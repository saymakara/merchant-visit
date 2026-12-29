import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { SummaryScope, SummaryStaff } from '../services/telegramSummaryService';

/** Send Summary: the Zone-Leads, branches or staff of a post, chosen from a list. */
export const SummaryPicker: React.FC<{ staff: SummaryStaff[]; scope: SummaryScope; value: string[]; onChange: (ids: string[]) => void }> = ({ staff, scope, value, onChange }) => {
  const [find, setFind] = useState('');
  const options = useMemo(() => {
    const m = new Map<string, { id: string; name: string; sub: string; n: number }>();
    for (const s of staff) {
      const id = scope === 'teams' ? s.lead : scope === 'branches' ? s.branch : s.id;
      if (!id) continue;
      const o = m.get(id);
      if (o) o.n++;
      else m.set(id, { id, name: scope === 'teams' ? s.lead_name || id : scope === 'branches' ? s.branch : s.name, sub: scope === 'staff' ? s.branch : '', n: 1 });
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  }, [staff, scope]);
  const f = find.trim().toLowerCase();
  const shown = f ? options.filter((o) => `${o.name} ${o.sub} ${o.id}`.toLowerCase().includes(f)) : options;
  const chosen = new Set(value);
  const allShown = shown.length > 0 && shown.every((o) => chosen.has(o.id));
  const toggleAll = () => {
    const s = new Set(shown.map((o) => o.id));
    onChange(allShown ? value.filter((x) => !s.has(x)) : [...new Set([...value, ...s])]);
  };
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center gap-2 px-2.5 py-2 border-b border-slate-100 bg-slate-50/60">
        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <input aria-label="Search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search" className="flex-1 min-w-0 bg-transparent text-xs font-normal !outline-none !shadow-none placeholder:text-slate-400" />
        <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">{value.length} selected</span>
        <button type="button" className="text-[11px] font-medium text-[#155484] hover:underline cursor-pointer whitespace-nowrap" onClick={toggleAll}>{allShown ? 'Clear' : 'Select All'}</button>
      </div>
      <div className="max-h-56 overflow-y-auto py-1">
        {shown.map((o) => (
          <label key={o.id} className="flex items-center gap-2.5 px-3 py-1.5 text-xs hover:bg-slate-50 cursor-pointer">
            <input type="checkbox" checked={chosen.has(o.id)} onChange={() => onChange(chosen.has(o.id) ? value.filter((x) => x !== o.id) : [...value, o.id])} className="w-3.5 h-3.5 accent-[#1d5c55]" />
            <span className="flex-1 min-w-0 truncate text-slate-800">{o.name}</span>
            <span className="text-[11px] text-slate-500 truncate max-w-[45%]">{o.sub || `${o.n} staff`}</span>
          </label>
        ))}
        {!shown.length && <div className="px-3 py-3 text-xs text-slate-500">Nothing found</div>}
      </div>
    </div>
  );
};

const MAX = 10;
/** Telegram usernames to mention in the post (kept without @). Several can be typed or pasted at once. */
export const SummaryMentions: React.FC<{ value: string[]; onChange: (names: string[]) => void }> = ({ value, onChange }) => {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const add = () => {
    const names = text.split(/[\s,;]+/).map((x) => x.replace(/^(https?:\/\/)?t\.me\//i, '').replace(/^@/, '')).filter(Boolean);
    if (!names.length) return setError('');
    const bad = names.find((n) => !/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(n));
    if (bad) return setError(`"${bad.slice(0, 40)}" is not a Telegram username. Example: @username`);
    const next = [...value];
    for (const n of names) if (!next.some((x) => x.toLowerCase() === n.toLowerCase())) next.push(n);
    if (next.length > MAX) return setError(`Mention at most ${MAX} people.`);
    onChange(next);
    setText('');
    setError('');
  };
  return (
    <div className="space-y-2">
      <div>
        <div className="text-[12px] font-semibold text-slate-700">Mention managers</div>
        <div className="text-[11.5px] text-slate-500">Telegram usernames of people in the group</div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl border bg-slate-50/80 border-slate-200 focus-within:bg-white focus-within:border-[#155484] transition">
        {value.map((n) => (
          <span key={n} className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-lg bg-[#eaf2f8] text-[#155484] text-xs font-medium">
            @{n}
            <button type="button" aria-label={`Remove @${n}`} onClick={() => onChange(value.filter((x) => x !== n))} className="p-0.5 rounded hover:bg-white cursor-pointer"><X className="w-3 h-3" /></button>
          </span>
        ))}
        <input aria-label="Telegram username" value={text} placeholder={value.length ? 'Add another' : '@username'} autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setText(e.target.value); setError(''); }} onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
            else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
          }}
          className="flex-1 min-w-[110px] h-6 px-1.5 bg-transparent text-xs font-normal !outline-none !shadow-none placeholder:text-slate-400" />
      </div>
      {error && <div role="alert" className="text-[11.5px] text-amber-800">{error}</div>}
    </div>
  );
};
