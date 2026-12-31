/** (31 Dec 2026) The Zone-Lead filter of the map: a list with ticks, so several Zone-Leads can be shown together. */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export const LeadFilter: React.FC<{ leads: Array<{ id: string; name: string }>; ids: string[]; set: (ids: string[]) => void; disabled?: boolean; className?: string }> = ({ leads, ids, set, disabled, className = '' }) => {
  const [at, setAt] = useState<React.CSSProperties | null>(null), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  const chosen = leads.filter((z) => ids.includes(z.id)), open = !!at && !disabled;
  // the bar of the map scrolls sideways on a small screen and would cut the list off, so the list stands on the page itself
  const place = () => {
    const r = button.current!.getBoundingClientRect(), below = innerHeight - r.bottom - 14, above = r.top - 14, up = below < 360 && above > below;
    setAt({ left: Math.max(8, Math.min(r.left, innerWidth - 268)), maxHeight: up ? above : below, ...(up ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  };
  useLayoutEffect(() => { if (open) list.current?.querySelector('input')?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = () => setAt(null), inside = (t: EventTarget | null) => t instanceof Node && (!!list.current?.contains(t) || !!button.current?.contains(t));
    const away = (e: Event) => { if (!inside(e.target)) close(); };
    // the list stays at its button when the page moves, and closes when the button is out of view
    const follow = (e: Event) => { if (e.target instanceof Node && list.current?.contains(e.target)) return; const r = button.current?.getBoundingClientRect(); if (!r || r.bottom < 0 || r.top > innerHeight) close(); else place(); };
    // Escape closes the list only, not the full screen behind it
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); button.current?.focus(); } };
    window.addEventListener('pointerdown', away, true); window.addEventListener('focusin', away); window.addEventListener('scroll', follow, true); window.addEventListener('resize', follow); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('focusin', away); window.removeEventListener('scroll', follow, true); window.removeEventListener('resize', follow); window.removeEventListener('keydown', key, true); };
  }, [open]);
  const row = 'flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-slate-700 cursor-pointer hover:bg-slate-50', tick = 'w-4 h-4 shrink-0 accent-[#2f7fb5] cursor-pointer';
  return (
    <>
      <button ref={button} type="button" aria-label="Zone-Lead" aria-haspopup="dialog" aria-expanded={open} title={chosen.length > 1 ? chosen.map((z) => z.name).join(', ') : undefined} disabled={disabled} onClick={() => (open ? setAt(null) : place())}
        className={`h-9 min-w-0 inline-flex items-center gap-2 max-w-[230px] rounded-full border border-slate-200 bg-slate-100 hover:bg-slate-200/70 px-3 text-sm [@media(pointer:coarse)]:text-base text-slate-900 cursor-pointer transition disabled:opacity-60 disabled:cursor-default ${className}`}>
        <span className="truncate">{!chosen.length ? 'All Zone-Leads' : chosen.length === 1 ? chosen[0].name : `${chosen.length} Zone-Leads`}</span>
        <svg viewBox="0 0 10 8" className="w-2.5 h-2 shrink-0" fill="currentColor" aria-hidden><path d="M0 0h10L5 8z" /></svg>
      </button>
      {open && createPortal(
        <div ref={list} role="dialog" aria-label="Zone-Leads" className="fixed z-[80] w-[260px] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_32px_rgba(15,45,75,0.16)]" style={at!}>
          <label className={row}><input type="checkbox" className={tick} checked={!chosen.length} onChange={() => set([])} />All Zone-Leads</label>
          <div className="my-1 border-t border-slate-100" />
          {leads.map((z) => <label key={z.id} className={row}><input type="checkbox" className={tick} checked={ids.includes(z.id)} onChange={(e) => set(e.target.checked ? [...chosen.map((x) => x.id), z.id] : chosen.filter((x) => x.id !== z.id).map((x) => x.id))} /><span className="min-w-0 break-words">{z.name}</span></label>)}
        </div>, document.body)}
    </>
  );
};
