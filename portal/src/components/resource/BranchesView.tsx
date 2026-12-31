/** (27 Dec 2026) Branches: which branch is too busy, which can help, and what to do. */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, FileSpreadsheet } from 'lucide-react';
import type { RmLimits } from '../../services/resourceService';
import { branchCode, branchLabel, branchShort, suggestLimits, type BranchLoad, type LoadStatus } from '../../utils/resourcePlan';
import { rangeLong } from '../../utils/reportPeriods';
import { SortTh, useSort } from '../../utils/sort';
import { downloadXlsx, type XRow } from '../../utils/xlsx';
import { BusyLabel, MaterialDialog, btnLight, btnPrimary } from '../MaterialsUi';
import { Empty, Figure, STATUS, SearchBox, Seg, StatusTag, Stepper, card, field, muted, td, th } from './rmUi';

export type WorkPeriod = 'last30' | 'month' | 'lastmonth' | 'custom';
const PERIODS: Array<{ id: WorkPeriod; label: string }> = [{ id: 'last30', label: 'Last 30 days' }, { id: 'month', label: 'This month' }, { id: 'lastmonth', label: 'Last month' }, { id: 'custom', label: 'Custom' }];
const num = (n: number) => Math.round(n).toLocaleString('en-US'), one = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(1));
const dec1 = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const avgPerStaff = (r: BranchLoad): number | null => {
  const workers = r.people.filter((p) => !p.noUser).length || r.staff;
  return workers > 0 && (r.atBranch > 0 || r.days > 0) ? Math.round((r.atBranch / workers) * 10) / 10 : null;
};

export const LimitsCard: React.FC<{ limits: RmLimits; target: number | null; loads: BranchLoad[]; canEdit: boolean; onSave: (l: { busy: number; free: number; min_staff: number }) => Promise<boolean> }> = ({ limits, target, loads, canEdit, onSave }) => {
  const [v, setV] = useState({ busy: Number(limits.busy), free: Number(limits.free), min_staff: limits.min_staff }), [busy, setBusy] = useState(false);
  useEffect(() => setV({ busy: Number(limits.busy), free: Number(limits.free), min_staff: limits.min_staff }), [limits]);
  const tip = useMemo(() => suggestLimits(loads), [loads]);
  const changed = v.busy !== Number(limits.busy) || v.free !== Number(limits.free) || v.min_staff !== limits.min_staff;
  const row = 'flex items-center justify-between gap-3';
  return (
    <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4 h-full`} aria-label="Limits">
      <div><h3 className="text-base font-semibold">Limits</h3><p className={`text-sm ${muted}`}>KPI points per staff a day{target ? `. The target is ${Number(target)}.` : ''}</p></div>
      <div className={row}><span className="text-sm">Too busy, from</span><Stepper name="Too busy" value={v.busy} min={v.free + 0.5} max={200} step={0.5} disabled={!canEdit} set={(busyAt) => setV({ ...v, busy: busyAt })} /></div>
      <div className={row}><span className="text-sm">Has time to help, up to</span><Stepper name="Has time to help" value={v.free} min={0} max={v.busy - 0.5} step={0.5} disabled={!canEdit} set={(free) => setV({ ...v, free })} /></div>
      <div className={row}><span className="text-sm">Fewest staff at a branch</span><Stepper name="Fewest staff at a branch" value={v.min_staff} min={1} max={10} disabled={!canEdit} set={(min_staff) => setV({ ...v, min_staff })} /></div>
      {tip && (
        <div className="rounded-xl bg-slate-50 px-3.5 py-3 text-sm text-slate-600 flex items-center justify-between gap-3">
          <span>All branches average {tip.avg}. Suggested: {tip.busy} and {tip.free}.</span>
          {canEdit && (v.busy !== tip.busy || v.free !== tip.free) && <button type="button" className="font-semibold text-[#23618b] hover:underline cursor-pointer whitespace-nowrap" onClick={() => setV({ ...v, busy: tip.busy, free: tip.free })}>Use these</button>}
        </div>
      )}
      {changed && canEdit && (
        <div className="flex justify-end gap-2">
          <button type="button" className={btnLight} disabled={busy} onClick={() => setV({ busy: Number(limits.busy), free: Number(limits.free), min_staff: limits.min_staff })}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={busy} onClick={async () => { setBusy(true); await onSave(v); setBusy(false); }}><BusyLabel busy={busy}>Save limits</BusyLabel></button>
        </div>
      )}
      {!changed && limits.updated_by && <p className="text-xs text-slate-400">Set by {limits.updated_by}</p>}
    </section>
  );
};

/** The bar of points per staff a day, with the two limits as thin marks. */
const LoadBar: React.FC<{ x: BranchLoad; top: number; limits: RmLimits }> = ({ x, top, limits }) => (
  <span className="flex items-center gap-3 md:min-w-44">
    <span className="font-figure w-9 text-right font-semibold">{one(x.load)}</span>
    <span className="relative flex-1 h-2 rounded-full bg-slate-100" aria-hidden>
      {x.load != null && <i className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300" style={{ width: `${Math.min(100, (x.load / top) * 100)}%`, background: STATUS[x.status].bar }} />}
      {[limits.free, limits.busy].map((l) => <i key={l} className="absolute -inset-y-1 w-px bg-slate-400/70" style={{ left: `${Math.min(100, (Number(l) / top) * 100)}%` }} />)}
    </span>
  </span>
);

export const BranchesView: React.FC<{
  loads: BranchLoad[] | null; error: string; limits: RmLimits; target: number | null; canEdit: boolean; period: WorkPeriod; setPeriod: (p: WorkPeriod) => void; from: string; to: string; maxDate: string; setRange: (from: string, to: string, changed: 'from' | 'to') => void; stale: boolean;
  onSaveLimits: (l: { busy: number; free: number; min_staff: number }) => Promise<boolean>; triggerToast?: (m: string) => void;
}> = ({ loads, error, limits, target, canEdit, period, setPeriod, from, to, maxDate, setRange, stale, onSaveLimits, triggerToast }) => {
  const [q, setQ] = useState(''), [status, setStatus] = useState<LoadStatus | ''>(''), [open, setOpen] = useState<string | null>(null), [task, setTask] = useState('');
  const all = useMemo(() => loads || [], [loads]);
  const shown = useMemo(() => all.filter((x) => (!status || x.status === status) && (!q.trim() || `${x.name} ${branchCode(x.id)}`.toLowerCase().includes(q.trim().toLowerCase()))), [all, status, q]);
  const { sorted, sort, toggle } = useSort(shown, { name: (x) => x.name, code: (x) => branchCode(x.id), staff: (x) => x.staff, task: (x) => x.tasks[0]?.label || '', points: (x) => avgPerStaff(x), load: (x) => x.load, status: (x) => ['free', 'normal', 'busy'].indexOf(x.status), advice: (x) => x.advice.text }, { key: 'load', dir: 'desc' });
  const top = Math.max(Number(limits.busy) * 1.15, ...all.map((x) => x.load || 0));
  const n = (s: LoadStatus) => all.filter((x) => x.status === s).length;
  const tasks = useMemo(() => { const m = new Map<string, { k: string; label: string; p: number }>(); all.forEach((x) => x.tasks.forEach((t) => m.set(t.k, { k: t.k, label: t.label, p: (m.get(t.k)?.p || 0) + t.p }))); return [...m.values()].sort((a, b) => b.p - a.p); }, [all]);
  const chosen = task && tasks.some((t) => t.k === task) ? task : tasks[0]?.k || '';
  const best = useMemo(() => all.map((x) => ({ x, p: 0, n: 0, ...x.tasks.find((t) => t.k === chosen) })).filter((r) => r.p > 0).sort((a, b) => b.p - a.p || a.x.name.localeCompare(b.x.name)).slice(0, 5), [all, chosen]);
  const x = open ? all.find((r) => r.id === open) : undefined, partner = x?.advice.partner ? all.find((r) => r.id === x.advice.partner) : undefined;

  const excel = () => {
    const head = (t: string): XRow[] => [{ s: 1, c: [t] }, { s: 8, c: [`${rangeLong(from, to)}. Too busy from ${limits.busy}, has time to help up to ${limits.free} KPI points per staff a day.`] }, { c: [''] }];
    const rows: XRow[] = [...head('Branch Workload'), { s: 2, w: 10, c: ['No.', 'Branch Name', 'Branch Code', 'Staff', 'Task with Most Points', 'All Points', 'Avg Point Per Staff', 'Staff Days', 'Avg Point A Day', 'Status', 'Recommendation'] },
      ...sorted.map((r, i): XRow => {
        const avg = avgPerStaff(r);
        return { s: 12, c: [{ n: i + 1, s: 20 }, r.name, { t: branchCode(r.id), s: 20 }, { n: r.staff, s: 20 }, r.tasks[0]?.label || '-', { n: r.atBranch, s: 20 }, avg == null ? '-' : { n: avg, s: 20 }, { n: r.days, s: 20 }, r.load == null ? '-' : { n: r.load, s: 20 }, STATUS[r.status].label, r.advice.text] };
      })];
    const list: XRow[] = [...head('Points by Task'), { s: 2, c: ['No.', 'Branch Name', 'Branch Code', 'Task', 'Points', 'Times'] }];
    let i = 0; sorted.forEach((r) => r.tasks.forEach((t) => list.push({ s: 12, c: [{ n: ++i, s: 20 }, r.name, { t: branchCode(r.id), s: 20 }, t.label, { n: t.p, s: 20 }, { n: t.n, s: 20 }] })));
    downloadXlsx(`Resource_Branches_${to}.xlsx`, [{ name: 'Branch Workload', rows, widths: [6, 26, 13, 8, 34, 12, 19, 11, 17, 18, 34], freeze: 4, filter: true, filterRow: 4 }, { name: 'Points by Task', rows: list, widths: [6, 26, 13, 40, 10, 9], freeze: 4, filter: true, filterRow: 4 }]);
    triggerToast?.('Excel downloaded');
  };

  if (!loads) return <section className={`${card} !rounded-2xl`}>{error ? <Empty title="The workload could not be read" text={error} /> : <div className="p-5 flex flex-col gap-3" aria-label="Loading">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-9 rounded-xl" />)}</div>}</section>;
  return (
    <div className={`flex flex-col gap-4 transition-opacity ${stale ? 'opacity-60' : ''}`}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {([['busy', `${limits.busy} or more points per staff a day`], ['normal', `Between ${limits.free} and ${limits.busy}`], ['free', `${limits.free} or fewer`]] as Array<[LoadStatus, string]>).map(([s, sub]) => (
          <Figure key={s} text={STATUS[s].label} sub={sub} tone={STATUS[s].bar} value={<>{n(s)} <span className="text-sm font-medium text-slate-500">{n(s) === 1 ? 'branch' : 'branches'}</span></>} on={status === s} onClick={() => setStatus(status === s ? '' : s)} />
        ))}
      </div>
      <section className={`${card} !rounded-2xl overflow-hidden`} aria-label="Branch workload">
        <div className="p-4 flex flex-wrap items-center gap-3">
          <SearchBox value={q} set={setQ} hint="Search branch" className="w-full sm:w-56" />
          <select className={`${field} !w-full sm:!w-auto`} value={status} onChange={(e) => setStatus(e.target.value as LoadStatus | '')} aria-label="Status">
            <option value="">All status ({all.length})</option>
            {(['busy', 'normal', 'free', 'none'] as LoadStatus[]).filter((s) => s !== 'none' || n(s) > 0 || status === s).map((s) => <option key={s} value={s}>{STATUS[s].label} ({n(s)})</option>)}
          </select>
          <Seg id="period" name="Period" items={PERIODS} value={period} onChange={setPeriod} />
          {period === 'custom' ? (
            <span className="flex flex-wrap items-center gap-2">
              <input type="date" aria-label="From" className={`${field} !w-auto !py-1.5 text-xs`} value={from} max={to} onChange={(e) => e.target.value && setRange(e.target.value, to, 'from')} />
              <span className={`text-xs ${muted}`}>to</span>
              <input type="date" aria-label="To" className={`${field} !w-auto !py-1.5 text-xs`} value={to} min={from} max={maxDate} onChange={(e) => e.target.value && setRange(from, e.target.value, 'to')} />
            </span>
          ) : (
            <span className={`text-xs ${muted}`}>{rangeLong(from, to)}</span>
          )}
          <button type="button" className={`${btnLight} sm:ml-auto`} disabled={!sorted.length} onClick={excel}><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden />Export Excel</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead><tr>
              <th className={`${th} w-12 text-center`}>No.</th>
              <SortTh k="name" sort={sort} onSort={toggle} className={th}>Branch Name</SortTh>
              <SortTh k="code" sort={sort} onSort={toggle} className={th} align="center">Branch Code</SortTh>
              <SortTh k="staff" sort={sort} onSort={toggle} className={th} align="center">Staff</SortTh>
              <SortTh k="task" sort={sort} onSort={toggle} className={th}>Task with most points</SortTh>
              <SortTh k="points" sort={sort} onSort={toggle} className={th} align="center">Avg Point Per Staff</SortTh>
              <SortTh k="load" sort={sort} onSort={toggle} className={th}>Avg Point A Day</SortTh>
              <SortTh k="status" sort={sort} onSort={toggle} className={th}>Status</SortTh>
              <SortTh k="advice" sort={sort} onSort={toggle} className={th}>Recommendation</SortTh>
            </tr></thead>
            <tbody>
              {sorted.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => setOpen(r.id)}>
                  <td className={`${td} text-center font-figure ${muted}`}>{i + 1}</td>
                  <td className={td}><button type="button" className="text-left hover:underline cursor-pointer" onClick={(e) => { e.stopPropagation(); setOpen(r.id); }}>{branchShort(r.name)}</button></td>
                  <td className={`${td} text-center font-figure text-slate-600`}>{branchCode(r.id) || '—'}</td>
                  <td className={`${td} text-center font-figure`}>{r.staff}</td>
                  <td className={td}>{r.tasks[0]?.label || '—'}</td>
                  <td className={`${td} text-center font-figure`}>{dec1(avgPerStaff(r))}</td>
                  <td className={td}><LoadBar x={r} top={top} limits={limits} /></td>
                  <td className={td}><StatusTag s={r.status} /></td>
                  <td className={`${td} ${r.advice.act ? 'font-medium text-[#002f49]' : 'text-slate-400'}`}>{r.advice.text}{r.status === 'busy' && !r.advice.partner && <span className="font-normal text-slate-500"> (no free branch nearby)</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!sorted.length && <Empty title="No branch found" text={status || q ? 'Change the search or the status.' : 'No branch has staff yet.'} />}
        </div>
      </section>
      <div className="grid lg:grid-cols-2 gap-4 items-stretch">
        <section className={`${card} !rounded-2xl p-5 flex flex-col gap-4 h-full`} aria-label="Which branch earns most from this task">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold">Which branch earns most from this task?</h3>
            <select className={`${field} !w-auto max-w-full`} value={chosen} onChange={(e) => setTask(e.target.value)} aria-label="Task">{tasks.map((t) => <option key={t.k} value={t.k}>{t.label}</option>)}</select>
          </div>
          {!best.length ? <Empty title="No points in this period" /> : best.map((r) => (
            <div key={r.x.id} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
              <span className="truncate" title={r.x.name}>{branchShort(r.x.name)}</span>
              <span className="h-2 rounded-full bg-slate-100"><i className="block h-full rounded-full bg-[#2f7fb5]" style={{ width: `${(r.p / best[0].p) * 100}%` }} /></span>
              <span className="text-right whitespace-nowrap"><b className="font-figure font-semibold">{num(r.p)}</b> <span className="text-xs text-slate-500">points, {num(r.n)} times</span></span>
            </div>
          ))}
        </section>
        <LimitsCard limits={limits} target={target} loads={all} canEdit={canEdit} onSave={onSaveLimits} />
      </div>

      <MaterialDialog open={!!x} title={x ? branchLabel(x.name, x.id) : ''} sub={rangeLong(from, to)} onClose={() => setOpen(null)}>
        {x && (
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3"><span className="flex items-baseline gap-2"><span className="font-figure text-3xl font-semibold text-[#002f49]">{one(x.load)}</span><span className="text-sm text-slate-500">points per staff a day</span></span><StatusTag s={x.status} /></div>
              <p className="text-sm text-slate-700">{x.advice.text}{x.advice.km != null ? `, ${x.advice.km.toFixed(1)} km away` : ''}{x.status === 'busy' && !x.advice.partner ? '. No nearby branch has time and enough staff.' : '.'}</p>
              {x.advice.after != null && x.load != null && (
                <div className="flex flex-col gap-1.5 text-sm text-slate-600 border-t border-slate-100 pt-3">
                  <span className="flex items-center gap-2"><span className="flex-1 truncate">{branchShort(x.name)}</span><b className="font-figure">{one(x.load)}</b><ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-label="to" /><b className="font-figure text-[#14705a]">{one(x.advice.after)}</b></span>
                  {partner?.advice.after != null && <span className="flex items-center gap-2"><span className="flex-1 truncate">{branchShort(partner.name)}</span><b className="font-figure">{one(partner.load)}</b><ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-label="to" /><b className="font-figure text-[#14705a]">{one(partner.advice.after)}</b></span>}
                </div>
              )}
              <p className="text-xs text-slate-500">{num(x.atBranch)} points in {num(x.days)} staff days. Includes branch, booth and market work. Leave days are left out.</p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-800 mb-1">Staff</h3>
              <ul className="divide-y divide-slate-100">{x.people.map((p) => (
                <li key={p.id} className="py-2 flex items-center justify-between gap-3 text-sm"><span className="truncate text-slate-700">{p.name}</span><span className="text-slate-500 whitespace-nowrap">{p.noUser ? 'No user' : <>{num(p.points)} points, <b className="font-figure text-slate-800">{one(p.load)}</b> a day</>}</span></li>
              ))}</ul>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col gap-2.5">
              <h3 className="text-sm font-semibold text-slate-800">Points by task</h3>
              {x.tasks.map((t) => (
                <div key={t.k} className="text-sm"><div className="flex justify-between gap-3 text-slate-700"><span className="truncate">{t.label}</span><span className="whitespace-nowrap"><b className="font-figure font-semibold">{num(t.p)}</b> <span className="text-xs text-slate-500">points, {num(t.n)} times</span></span></div><span className="mt-1 block h-1.5 rounded-full bg-slate-100"><i className="block h-full rounded-full bg-[#2f7fb5]" style={{ width: `${(t.p / x.tasks[0].p) * 100}%` }} /></span></div>
              ))}
              {!x.tasks.length && <p className="text-sm text-slate-500">No points in this period.</p>}
            </div>
          </div>
        )}
      </MaterialDialog>
    </div>
  );
};
