/** (27 Dec 2026) Today: where everyone is, branch by branch. One dot is one person. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Filter, Plus, Users, X } from 'lucide-react';
import type { DutyKind, LeaveRow, RmLine, RmStaff } from '../../services/resourceService';
import { DUTIES, HEAD_OFFICE, branchCode, branchLabel, branchShort, leaveLabel, restDay, type Roster } from '../../utils/resourcePlan';
import { dayLong } from '../../utils/reportPeriods';
import { addDaysYmd } from '../../utils/time';
import { MaterialDialog, btnLight, btnPrimary } from '../MaterialsUi';
import type { LeaveDraft } from './LeaveForm';
import { Empty, SearchBox, TONE, Tag, card, muted, type Tone } from './rmUi';

const FILTER_KEY = 'rm_today_branches_v1';
let keptFilter: string[] = (() => {
  try {
    const raw = sessionStorage.getItem(FILTER_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
})();

type Place = 'branch' | DutyKind | 'leave';
interface Person { s: RmStaff; place: Place; line?: RmLine; leave?: LeaveRow; other: LeaveRow[] }
const PLACES: Array<{ id: Place; label: string }> = [{ id: 'branch', label: 'Daily Operations' }, ...DUTIES.map((d) => ({ id: d.k, label: d.label })), { id: 'leave', label: 'On leave' }];
const PLACE_LABEL = Object.fromEntries([...DUTIES.map((d) => [d.k, d.label]), ['leave', 'Leave']]) as Record<Exclude<Place, 'branch'>, string>;
/** Second line: hours of a Standby VIP, or the Zone-Lead who answered it. */
const detail = (p: Person): string => (p.line?.kind === 'standby' && p.line.hours ? p.line.hours : p.line?.by ? `Informed by ${p.line.by}` : '');
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });
const why = (p: Person): string => (p.leave ? `${leaveLabel(p.leave.kind)}${p.leave.part === 'AM' ? ', morning' : p.leave.part === 'PM' ? ', afternoon' : ''}` : p.line ? p.line.name : 'Daily Operations');
const timed = (l: LeaveRow) => `${l.kind === 'LATE' ? 'Late' : 'Leaves early'}${l.time ? `, ${l.time}` : ''}`;

export const TodayView: React.FC<{ roster: Roster; day: string; setDay: (d: string) => void; onRecord: (d: LeaveDraft) => void }> = ({ roster, day, setDay, onRecord }) => {
  const { page } = roster, rest = restDay(day);
  const [open, setOpen] = useState<string | null>(null);
  const [includeHoMgmt, setIncludeHoMgmt] = useState(false);
  const [selected, setSelectedRaw] = useState<string[]>(keptFilter);
  const [menu, setMenu] = useState<'branch' | 'zone' | null>(null), [pickQ, setPickQ] = useState('');
  const filterRef = useRef<HTMLDivElement | null>(null);
  const setSelected = (next: string[]) => {
    keptFilter = next;
    try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    setSelectedRaw(next);
  };
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => { if (filterRef.current && !filterRef.current.contains(e.target as Node)) setMenu(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menu]);
  const hoMgmtExtra = useMemo(() => {
    const seen = new Set(page.staff.map((s) => s.id));
    return roster.allStaff.filter((s) => !seen.has(s.id) && (s.group === 'HO Support' || s.group === 'Management Level'));
  }, [page.staff, roster.allStaff]);
  const staffList = useMemo(
    () => (includeHoMgmt ? [...page.staff, ...hoMgmtExtra].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)) : page.staff),
    [page.staff, hoMgmtExtra, includeHoMgmt],
  );
  const allPeople = useMemo(() => staffList.map((s): Person => {
    const leave = roster.awayOf(s.id, day), line = leave ? undefined : roster.shiftOf(s.id, day);
    return { s, leave, line, place: leave ? 'leave' : line ? line.kind : 'branch', other: roster.leaveOf(s.id, day).filter((l) => l.kind === 'LATE' || l.kind === 'EARLY') };
  }), [staffList, roster, day]);
  const byBranch = useMemo(() => { const m = new Map<string, Person[]>(); allPeople.forEach((p) => { const b = roster.branchOn(p.s, day); m.set(b, [...(m.get(b) || []), p]); }); return m; }, [allPeople, roster, day]);
  const boards = roster.branches;
  const office = page.branches.find((b) => b.id === HEAD_OFFICE && byBranch.has(b.id));
  const allCards = useMemo(() => [...boards, ...(office ? [office] : [])], [boards, office]);
  const selectedSet = useMemo(() => {
    const valid = new Set(allCards.map((b) => b.id));
    return new Set(selected.filter((id) => valid.has(id)));
  }, [selected, allCards]);
  const filtering = selectedSet.size > 0;
  const visibleCards = useMemo(() => (filtering ? allCards.filter((b) => selectedSet.has(b.id)) : allCards), [allCards, filtering, selectedSet]);
  const people = useMemo(() => (filtering ? allPeople.filter((p) => selectedSet.has(roster.branchOn(p.s, day))) : allPeople), [allPeople, filtering, selectedSet, roster, day]);
  const count = (id: Place) => people.filter((p) => p.place === id).length;
  const away = people.filter((p) => p.place !== 'branch');
  const allShort = roster.branches.filter((b) => roster.cover(b.id, day).short);
  const short = filtering ? allShort.filter((b) => selectedSet.has(b.id)) : allShort;
  const toggleBranch = (id: string) => setSelected(selectedSet.has(id) ? [...selectedSet].filter((x) => x !== id) : [...selectedSet, id]);
  const zoneLeads = useMemo(() => {
    const valid = new Set(allCards.map((b) => b.id));
    return (page.zone_leads || []).map((z) => ({ ...z, branch_ids: z.branch_ids.filter((id) => valid.has(id)) })).filter((z) => z.branch_ids.length > 0);
  }, [page.zone_leads, allCards]);
  const activeZones = useMemo(() => zoneLeads.filter((z) => z.branch_ids.every((id) => selectedSet.has(id))), [zoneLeads, selectedSet]);
  const toggleZone = (branchIds: string[]) => {
    const allOn = branchIds.every((id) => selectedSet.has(id));
    const next = new Set(selectedSet);
    branchIds.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
    setSelected([...next]);
  };
  const pickerList = useMemo(() => {
    const q = pickQ.trim().toLowerCase();
    return q ? allCards.filter((b) => `${b.name} ${branchCode(b.id)}`.toLowerCase().includes(q)) : allCards;
  }, [allCards, pickQ]);
  const step = 'w-9 h-9 grid place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer';
  const total = people.length || 1, opened = open ? byBranch.get(open) || [] : [];

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} !rounded-3xl p-5 sm:p-7 flex flex-col gap-6`} aria-label="Staff on this day">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">{day === page.today ? 'Today' : DAY.format(new Date(`${day}T00:00:00Z`))}</h2>
            <p className={`text-sm ${muted}`}>{day === page.today ? `${DAY.format(new Date(`${day}T00:00:00Z`))}, ` : ''}{dayLong(day)}{rest && rest !== 'Weekend' ? `, ${rest}` : ''}</p>
          </div>
          <div className="flex items-center gap-2">
            {day !== page.today && <button type="button" className={btnLight} onClick={() => setDay(page.today)}>Today</button>}
            <button type="button" className={step} aria-label="Day before" disabled={day <= page.from} onClick={() => setDay(addDaysYmd(day, -1))}><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" className={step} aria-label="Next day" disabled={day >= page.to} onClick={() => setDay(addDaysYmd(day, 1))}><ChevronRight className="w-4 h-4" /></button>
            {page.can_edit && <button type="button" className={btnPrimary} onClick={() => onRecord({ day })}><Plus className="w-4 h-4" aria-hidden />Add record</button>}
          </div>
        </div>
        {rest ? <p className="text-sm text-slate-600 rounded-2xl bg-slate-50 px-4 py-3">{rest === 'Weekend' ? 'Weekend' : 'Public holiday'}: branch staff are not counted. Booth, market, other duties and leave are still shown.</p> : (
          <div className="flex flex-col gap-4">
            <p className="flex items-baseline gap-2.5"><span className="font-figure text-5xl sm:text-6xl font-semibold tracking-tight leading-none">{count('branch')}</span><span className="text-base text-slate-500">of {people.length} staff available for daily operations</span></p>
            <div className="flex h-3.5 gap-[3px]" role="img" aria-label={PLACES.map((x) => `${x.label} ${count(x.id)}`).join(', ')}>
              {PLACES.map((x) => (count(x.id) ? <i key={x.id} className="h-full rounded-full transition-[width] duration-300" style={{ width: `${(count(x.id) / total) * 100}%`, minWidth: 14, background: TONE[x.id] }} /> : null))}
            </div>
          </div>
        )}
        <div className={`grid grid-cols-2 sm:grid-cols-4 ${rest ? 'xl:grid-cols-6' : 'xl:grid-cols-7'} gap-x-6 gap-y-4`}>
          {PLACES.filter((x) => !rest || x.id !== 'branch').map((x) => (
            <div key={x.id} className="flex flex-col gap-1"><span className="flex items-center gap-2 text-xs text-slate-500"><i className="w-2 h-2 rounded-full" style={{ background: TONE[x.id] }} aria-hidden />{x.label}</span><span className="font-figure text-2xl font-semibold">{count(x.id)}</span></div>
          ))}
        </div>
      </section>

      <div className="grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-4 lg:items-stretch">
        <section className={`${card} !rounded-2xl p-5 ${away.length > 0 ? 'lg:min-h-[300px]' : ''}`} aria-label="Branches">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex flex-wrap items-center gap-2.5" ref={filterRef}>
              <h3 className="text-base font-semibold">Branches</h3>
              <div className="relative">
                <button type="button" aria-expanded={menu === 'branch'} onClick={() => setMenu((m) => (m === 'branch' ? null : 'branch'))}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold border transition cursor-pointer ${filtering ? 'bg-[#e8f2f9] text-[#23618b] border-[#2f7fb5]/40' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                  <Filter className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  {filtering ? `${selectedSet.size} ${selectedSet.size === 1 ? 'branch' : 'branches'}` : 'Filter branches'}
                </button>
                {menu === 'branch' && (
                  <div className="absolute left-0 mt-2 w-72 sm:w-80 rounded-2xl border border-slate-200 bg-white shadow-xl p-3 z-30 flex flex-col gap-2.5">
                    <SearchBox value={pickQ} set={setPickQ} hint="Search branch or code" />
                    <div className="flex items-center justify-between gap-2 text-xs px-0.5">
                      <span className="text-slate-500">{filtering ? `${selectedSet.size} of ${allCards.length} selected` : `All ${allCards.length} shown`}</span>
                      <span className="flex items-center gap-2.5">
                        {!rest && allShort.length > 0 && <button type="button" className="font-semibold text-[#8a5c0c] hover:underline cursor-pointer" onClick={() => setSelected(allShort.map((b) => b.id))}>Short ({allShort.length})</button>}
                        {filtering && <button type="button" className="font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => setSelected([])}>Clear</button>}
                      </span>
                    </div>
                    <div className="max-h-[min(480px,65vh)] overflow-y-auto custom-scrollbar divide-y divide-slate-100 -mx-1 px-1">
                      {pickerList.map((b) => {
                        const on = selectedSet.has(b.id), cnt = (byBranch.get(b.id) || []).length;
                        return (
                          <button key={b.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggleBranch(b.id)}
                            className="w-full py-2 px-2 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-slate-50 cursor-pointer">
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className={`w-4 h-4 rounded-[5px] grid place-items-center border shrink-0 transition ${on ? 'bg-[#2f7fb5] border-[#2f7fb5] text-white' : 'border-slate-300 bg-white'}`}>
                                {on && <Check className="w-3 h-3" aria-hidden />}
                              </span>
                              <span className="text-sm text-slate-800 truncate">{branchShort(b.name)}{branchCode(b.id) ? <span className="text-slate-400"> ({branchCode(b.id)})</span> : null}</span>
                            </span>
                            <span className="text-xs font-figure text-slate-400 shrink-0">{cnt}</span>
                          </button>
                        );
                      })}
                      {!pickerList.length && <p className="py-4 text-center text-xs text-slate-400">No branch found</p>}
                    </div>
                  </div>
                )}
              </div>
              {zoneLeads.length > 0 && (
                <div className="relative">
                  <button type="button" aria-expanded={menu === 'zone'} onClick={() => setMenu((m) => (m === 'zone' ? null : 'zone'))}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold border transition cursor-pointer ${activeZones.length ? 'bg-[#e8f2f9] text-[#23618b] border-[#2f7fb5]/40' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                    <Users className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    {activeZones.length === 1 ? activeZones[0].name : activeZones.length > 1 ? `${activeZones.length} Zone-Leads` : 'Zone-Lead'}
                  </button>
                  {menu === 'zone' && (
                    <div className="absolute left-0 mt-2 w-72 sm:w-80 rounded-2xl border border-slate-200 bg-white shadow-xl p-3 z-30 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-xs px-1">
                        <span className="font-semibold text-slate-600">Filter by Zone-Lead</span>
                        {filtering && <button type="button" className="font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => setSelected([])}>Clear</button>}
                      </div>
                      <div className="max-h-[min(480px,65vh)] overflow-y-auto custom-scrollbar divide-y divide-slate-100 -mx-1 px-1">
                        {zoneLeads.map((z) => {
                          const allOn = z.branch_ids.every((id) => selectedSet.has(id));
                          const someOn = !allOn && z.branch_ids.some((id) => selectedSet.has(id));
                          return (
                            <button key={z.id} type="button" role="checkbox" aria-checked={allOn ? true : someOn ? 'mixed' : false} onClick={() => toggleZone(z.branch_ids)}
                              className="w-full py-2 px-2 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-slate-50 cursor-pointer">
                              <span className="flex items-center gap-2.5 min-w-0">
                                <span className={`w-4 h-4 rounded-[5px] grid place-items-center border shrink-0 transition ${allOn ? 'bg-[#2f7fb5] border-[#2f7fb5] text-white' : someOn ? 'bg-[#e8f2f9] border-[#2f7fb5]' : 'border-slate-300 bg-white'}`}>
                                  {allOn ? <Check className="w-3 h-3" aria-hidden /> : someOn ? <span className="w-2 h-0.5 rounded-full bg-[#2f7fb5]" aria-hidden /> : null}
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-sm text-slate-800 truncate">{z.name}</span>
                                  <span className="block text-[11px] text-slate-400 truncate">{z.branch_ids.map((id) => branchCode(id)).join(', ')}</span>
                                </span>
                              </span>
                              <span className="text-xs font-figure text-slate-400 shrink-0">{z.branch_ids.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {hoMgmtExtra.length > 0 && (
                <button type="button" aria-pressed={includeHoMgmt} onClick={() => setIncludeHoMgmt((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${includeHoMgmt ? 'bg-[#e8f2f9] text-[#23618b] border-[#2f7fb5]/40' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                  title="Click to include or exclude HO Support and Management Level">
                  {includeHoMgmt ? <Check className="w-3.5 h-3.5 shrink-0" aria-hidden /> : <span className="w-2 h-2 rounded-full bg-slate-300 shrink-0" aria-hidden />}
                  HO Support &amp; Mgmt{includeHoMgmt ? ` (+${hoMgmtExtra.length})` : ''}
                </button>
              )}
              {filtering && (
                <button type="button" onClick={() => setSelected([])} className="text-xs font-medium text-slate-500 hover:text-[#002f49] hover:underline cursor-pointer">Clear</button>
              )}
            </div>
            <p className={`text-sm ${short.length ? 'text-[#8a5c0c]' : muted}`}>{rest ? 'Not checked on this day' : short.length ? `${short.length} with fewer than ${page.limits.min_staff} staff` : `Every branch has enough staff`}</p>
          </div>
          {filtering && (
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              {visibleCards.map((b) => (
                <span key={b.id} className="inline-flex items-center gap-1 rounded-full bg-[#e8f2f9] text-[#23618b] text-xs font-medium pl-2.5 pr-1 py-0.5">
                  {branchLabel(b.name, b.id)}
                  <button type="button" onClick={() => toggleBranch(b.id)} aria-label={`Remove ${branchShort(b.name)}`} className="w-4 h-4 grid place-items-center rounded-full hover:bg-white cursor-pointer"><X className="w-3 h-3" /></button>
                </span>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {visibleCards.map((b) => {
              const team = byBranch.get(b.id) || [], here = team.filter((p) => p.place === 'branch').length, teamTotal = team.length, low = roster.cover(b.id, day).short && b.id !== HEAD_OFFICE;
              return (
                <button key={b.id} type="button" onClick={() => setOpen(b.id)} className={`text-left rounded-2xl border p-3 flex flex-col gap-2 cursor-pointer active:scale-[0.98] transition hover:shadow-sm ${low ? 'bg-[#fdf8ed] border-[#ecd6a6]' : 'bg-white border-slate-200 hover:border-slate-300'}`}>
                  <span className="text-[13px] font-medium leading-snug line-clamp-1" title={branchLabel(b.name, b.id)}>
                    {branchShort(b.name)}{branchCode(b.id) ? <span className="font-normal text-slate-500"> ({branchCode(b.id)})</span> : null}
                  </span>
                  <span className="flex flex-wrap gap-1 min-h-3" aria-hidden>{team.slice(0, 14).map((p) => <i key={p.s.id} title={`${p.s.name}: ${why(p)}`} className="w-3 h-3 rounded-full" style={{ background: rest && p.place === 'branch' ? '#e2e8f0' : TONE[p.place] }} />)}{team.length > 14 && <span className="text-[11px] leading-3 text-slate-500">+{team.length - 14}</span>}</span>
                  <span className={`text-xs ${low ? 'text-[#8a5c0c]' : 'text-slate-500'}`}>{rest ? `${teamTotal} staff` : `${here} of ${teamTotal} ${b.id === HEAD_OFFICE ? 'in office' : 'at branch'}`}</span>
                </button>
              );
            })}
          </div>
        </section>
        <div className="max-lg:order-first lg:relative">
          <section className={`${card} !rounded-2xl p-5 flex flex-col lg:absolute lg:inset-0`} aria-label="Away from branch">
            <div className="flex items-baseline justify-between gap-2 mb-3 shrink-0">
              <h3 className="text-base font-semibold">Away from branch</h3>
              {away.length > 0 && <span className={`text-sm font-figure ${muted}`}>{away.length} staff</span>}
            </div>
            {!away.length ? <div className="flex-1 grid place-items-center"><Empty title="No one" text="Everyone is available for daily operations." /></div> : (
              <ul className="divide-y divide-slate-100 -my-2 flex-1 min-h-0 max-lg:max-h-[560px] overflow-y-auto custom-scrollbar">
                {away.map((p, i) => (
                  <li key={p.s.id} className="py-2.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)] items-center gap-3 pr-1">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-right font-figure text-xs text-slate-400 shrink-0">{i + 1}</span>
                      <span className="min-w-0"><span className="block text-sm truncate">{p.s.name}</span><span className="block text-xs text-slate-500 truncate">{branchShort(roster.branchById.get(p.s.branch_id || '')?.name || 'No branch')}</span></span>
                    </span>
                    <span className="justify-self-center"><Tag tone={p.place as Tone}>{PLACE_LABEL[p.place as Exclude<Place, 'branch'>]}</Tag></span>
                    <span className="text-right text-xs font-medium text-slate-700 leading-snug whitespace-normal break-words">{why(p)}{detail(p) && <span className="block font-normal text-slate-500">{detail(p)}</span>}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <MaterialDialog open={!!open} title={open ? branchLabel(roster.branchById.get(open)?.name || '', open) : ''} sub={dayLong(day)} onClose={() => setOpen(null)}>
        <ul className="divide-y divide-slate-100 rounded-2xl bg-white border border-slate-200 px-4">
          {opened.map((p) => (
            <li key={p.s.id} className="py-3 flex items-center justify-between gap-3">
              <span className="min-w-0"><span className="block text-sm text-slate-800 truncate">{p.s.name}</span><span className="block text-xs text-slate-500">{p.s.id}{p.s.group ? ` · ${p.s.group}` : ''}{p.s.no_user ? ', no user' : ''}{roster.moveOf(p.s.id, day) ? `, helps from ${branchShort(roster.branchById.get(p.s.branch_id || '')?.name || 'another branch')}` : ''}</span></span>
              <span className="flex items-center gap-2 flex-wrap justify-end"><Tag tone={p.place}>{rest && p.place === 'branch' ? 'No plan' : why(p)}</Tag>{p.other.map((l) => <Tag key={l.id} tone="late">{timed(l)}</Tag>)}
                {page.can_edit && <button type="button" className="text-xs font-semibold text-[#23618b] hover:underline cursor-pointer py-1" onClick={() => { const row = p.leave || p.other[0]; setOpen(null); onRecord(row ? { row } : { staff_ids: [p.s.id], day }); }}>{p.leave || p.other[0] ? 'Edit' : 'Add record'}</button>}</span>
            </li>
          ))}
        </ul>
      </MaterialDialog>
    </div>
  );
};
