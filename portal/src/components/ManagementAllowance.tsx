import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { fetchAllowances, saveAllowance, type AllowPage, type AllowWork } from '../services/kpiService';
import { usePager } from '../utils/usePager';
import { Pager } from './Pager';

const when = (t: string, year = false) => new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh', day: '2-digit', month: 'short', ...(year ? { year: 'numeric' } : { hour: '2-digit', minute: '2-digit', hour12: false }) });
const th = 'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap';
const td = 'px-3 py-2.5 text-sm align-middle';
const field = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1e5b88]/30 focus:border-[#1e5b88]';
const keyOf = (w: { rec: string; unit_no: number }) => `${w.rec}|${w.unit_no}`;

interface Props { from: string; to: string; staff: string; staffName: string; people: Array<{ id: string; name: string }>; onStaff: (id: string) => void; toast: (m: string) => void }

/** (1 Jan 2027) Performance Report › Management Allowance: extra KPI points for a hard POS Terminal / Sound Box job (SQL 109).
 *  Points only, the number of tasks does not change. The database decides who may give them. */
export function ManagementAllowance({ from, to, staff, staffName, people, onStaff, toast }: Props) {
  const [got, setGot] = useState<{ key: string; page: AllowPage } | null>(null), [err, setErr] = useState('');
  const [edit, setEdit] = useState(''), [pts, setPts] = useState(''), [why, setWhy] = useState(''), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  const seq = useRef(0), key = `${from}|${to}|${staff}`;
  const load = useCallback(async () => {
    const my = ++seq.current;
    try { const page = await fetchAllowances(from, to, staff); if (my === seq.current) { setGot({ key: `${from}|${to}|${staff}`, page }); setErr(''); } }
    catch (e) { if (my === seq.current) setErr(e instanceof Error ? e.message : String(e)); }
  }, [from, to, staff]);
  useEffect(() => { setEdit(''); void load(); return () => { seq.current++; }; }, [load]);
  const page = got?.key === key ? got.page : null, work = page?.work || [], given = page?.given || [];
  const workPg = usePager(work.length, [key]), givenPg = usePager(given.length, [key]);
  const own = !!page?.me && page.me === staff;

  const open = (w: AllowWork) => { setEdit(keyOf(w)); setPts(w.pts ? String(w.pts) : ''); setWhy(w.reason || ''); setBad(''); };
  const save = async (w: AllowWork, remove = false) => {
    const n = remove ? 0 : Number(pts), max = page?.max || 25;
    if (!remove && !(n >= 0.5 && n <= max && Number.isInteger(n * 2))) { setBad(`Enter 0.5 to ${max} points, in steps of 0.5.`); return; }
    if (!remove && why.trim().length < 5) { setBad('Write the reason, for example: printer fault, 3 hours on-site.'); return; }
    setBusy(true); setBad('');
    try {
      await saveAllowance(w.rec, w.unit_no, n, why);
      toast(remove ? 'Allowance removed.' : `${n} points given to ${staffName}.`);
      setEdit(''); await load();
    } catch (e) { setBad(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col">
      <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-slate-600 sm:w-80">Staff member
          <select value={staff} onChange={(e) => onStaff(e.target.value)} className={field}>
            <option value="">Choose a staff member</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
          </select>
        </label>
        <p className="text-xs text-slate-500 sm:pb-2">Extra KPI points for difficult POS Terminal or Sound Box work. The number of tasks stays the same.</p>
      </div>
      {err && <p role="alert" className="mx-4 mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{err} <button type="button" onClick={() => void load()} className="ml-1 font-semibold underline cursor-pointer">Try again</button></p>}
      {!page && !err && <p className="px-4 pb-6 text-sm text-slate-500" aria-live="polite">Loading…</p>}

      {page && staff && (
        <section aria-label="Submitted work">
          <h3 className="px-4 pb-2 text-sm font-semibold text-[#002F4A]">Submitted work</h3>
          {own && <p className="px-4 pb-2 text-xs text-amber-700">This is your own work. Another manager can give the points.</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr><th className={th}>Date</th><th className={th}>Task</th><th className={th}>Merchant</th><th className={`${th} text-center`}>Extra points</th><th className={`${th} text-right`}><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {work.slice(workPg.start, workPg.drawEnd).map((w) => {
                  const k = keyOf(w), may = page.can && w.open && !own;
                  return (
                    <React.Fragment key={k}>
                      <tr className="border-t border-slate-100">
                        <td className={`${td} whitespace-nowrap tabular-nums text-slate-600`}>{when(w.done_at)}</td>
                        <td className={td}>{w.task}<div className="text-[11px] text-slate-500">{w.device}</div></td>
                        <td className={td}>{w.merchant || '—'}{w.serial && <div className="text-[11px] text-slate-500 tabular-nums">{w.serial}</div>}</td>
                        <td className={`${td} text-center tabular-nums ${w.pts ? 'font-semibold text-[#1d5c55]' : 'text-slate-400'}`} title={w.reason || undefined}>{w.pts ? `+${w.pts}` : '—'}</td>
                        <td className={`${td} text-right`}>
                          {may && edit !== k && (
                            <button type="button" onClick={() => open(w)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1e5b88] hover:bg-slate-50 whitespace-nowrap cursor-pointer">
                              {w.pts ? <Pencil className="w-3.5 h-3.5" aria-hidden /> : <Plus className="w-3.5 h-3.5" aria-hidden />}{w.pts ? 'Change' : 'Add points'}
                            </button>
                          )}
                        </td>
                      </tr>
                      {edit === k && (
                        <tr className="bg-[#f3f8fb]">
                          <td colSpan={5} className="px-3 py-3">
                            <form noValidate className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void save(w); }}>
                              <label className="flex flex-col gap-1 text-xs text-slate-600">Points
                                <input autoFocus type="number" inputMode="decimal" min={0.5} max={page.max} step={0.5} value={pts} onChange={(e) => { setPts(e.target.value); setBad(''); }} className={`${field} w-24 text-center tabular-nums`} />
                              </label>
                              <label className="flex flex-col gap-1 text-xs text-slate-600 grow basis-64">Reason
                                <input type="text" maxLength={300} value={why} onChange={(e) => { setWhy(e.target.value); setBad(''); }} placeholder="Printer fault, 3 hours on-site" className={field} />
                              </label>
                              <div className="flex gap-2">
                                <button type="submit" disabled={busy} className="rounded-lg bg-[#1e5b88] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184a70] disabled:opacity-60 cursor-pointer">{busy ? 'Saving…' : 'Save'}</button>
                                <button type="button" disabled={busy} onClick={() => setEdit('')} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer">Cancel</button>
                                {!!w.pts && <button type="button" disabled={busy} onClick={() => void save(w, true)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 underline cursor-pointer">Remove</button>}
                              </div>
                              {bad && <p role="alert" className="basis-full text-xs text-amber-700">{bad}</p>}
                            </form>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {!work.length && <tr><td colSpan={5} className={`${td} py-8 text-center text-slate-500`}>No POS Terminal or Sound Box work in this period.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager pg={workPg} label="entries" />
        </section>
      )}

      {page && (
        <section aria-label="Points given" className={staff ? 'border-t border-slate-200 pt-4' : ''}>
          <h3 className="px-4 pb-2 text-sm font-semibold text-[#002F4A]">Points given</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr><th className={th}>Work date</th><th className={th}>Staff</th><th className={th}>Task</th><th className={`${th} text-center`}>Points</th><th className={th}>Reason</th><th className={th}>Given by</th></tr></thead>
              <tbody>
                {given.slice(givenPg.start, givenPg.drawEnd).map((g) => {
                  const off = !!g.ended_at || !g.counts;
                  return (
                    <tr key={g.id} className={`border-t border-slate-100 ${off ? 'text-slate-400' : ''}`}>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>{when(g.done_at)}</td>
                      <td className={td}><button type="button" onClick={() => onStaff(g.staff_id)} className="text-left hover:underline cursor-pointer">{g.staff_name}</button><div className="text-[11px] text-slate-500">{g.branch}</div></td>
                      <td className={td}>{g.task}<div className="text-[11px] text-slate-500">{g.merchant}</div></td>
                      <td className={`${td} text-center tabular-nums ${off ? 'line-through' : 'font-semibold text-[#1d5c55]'}`}>+{g.pts}</td>
                      <td className={`${td} min-w-48`}>{g.reason}</td>
                      <td className={`${td} whitespace-nowrap`}>{g.by_name}<div className="text-[11px] text-slate-500">{g.ended_at ? `Changed by ${g.ended_by}, ${when(g.ended_at, true)}` : g.counts ? when(g.at, true) : 'Entry no longer counts'}</div></td>
                    </tr>
                  );
                })}
                {!given.length && <tr><td colSpan={6} className={`${td} py-8 text-center text-slate-500`}>No extra points in this period.{staff ? '' : ' Choose a staff member to add points.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager pg={givenPg} label="records" />
        </section>
      )}
    </div>
  );
}
