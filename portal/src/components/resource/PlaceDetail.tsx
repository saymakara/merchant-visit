/** Resource Management, Map: the details of a market, from the KHQR Refreshment Plan page's data (read when its box is opened). */
import React, { useEffect, useState } from 'react';
import { fetchKrpPage, krpCoverage, type KrpPage } from '../../services/reportsService';
import { rangeLong } from '../../utils/reportPeriods';
import { shareRequest } from '../../utils/tabData';

const KEEP_MS = 10 * 60_000;
let kept: { at: number; page: KrpPage } | null = null;
/** The stored copy first; a new reading when that copy is older than 10 minutes, or does not know the place yet. */
const read = (quick: boolean) => shareRequest(`krp-map|${quick}`, async () => { const page = await fetchKrpPage('', '', quick); kept = { at: Date.now() - page.age * 1000, page }; return page; });
const fresh = () => !!kept && Date.now() - kept.at < KEEP_MS;

const num = (n: number) => n.toLocaleString('en-US'), pct = (x: number) => `${Math.round(x * 100)}%`;
type Fact = [label: string, value: string | null | undefined | false];

/** null = the market is not in this copy of the plan */
function factsOf(page: KrpPage, id: string, day: string): Fact[] | null {
  const m = page.data.markets.find((x) => String(x.id) === id); if (!m) return null;
  const r = page.report.markets.find((x) => String(x.id) === id), cover = r ? krpCoverage(r, m.estimate) : null;
  const plan = page.data.schedule.filter((s) => String(s.market_id) === id && s.end_date >= day).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const some = (label: string, n?: number): Fact => [label, !!n && num(n)];
  return [['Status', r?.status || 'Not Yet Scheduled'], ...plan.slice(0, 3).map((s): Fact => ['Schedule', `${rangeLong(s.start_date, s.end_date)}, ${s.staff_ids.length} staff`]),
      ['Khmer name', m.name_kh], ['Type', m.market_type], ['Khan', m.khan], ['Tag', m.tag], ['Merchants (estimate)', m.estimate ? num(m.estimate) : 'Not set'],
      ['Merchants visited', num(r?.visited || 0)], ['Coverage', cover != null && pct(cover)], some('KHQR replaced', r?.replaced), some('New KHQR', r?.new), some('Good KHQR', r?.good),
      some('Competitor', r?.competitor), some('KHQR issue', r?.issue), some('Declined', r?.declined)];
}

/** what the box shows at first; the rest comes with More details */
const MAIN = ['Status', 'Schedule', 'Merchants (estimate)', 'Merchants visited', 'Coverage'];

const rows = 'flex flex-col text-[13px] leading-5 divide-y divide-slate-900/[0.06]';
const Row: React.FC<{ k: string; v: string }> = ({ k, v }) => <div className="flex items-baseline justify-between gap-3 py-1"><dt className="shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 text-right text-slate-800 break-words">{v}</dd></div>;

export const PlaceDetail: React.FC<{ id: string; day: string; all: boolean }> = ({ id, day, all }) => {
  const [page, setPage] = useState(kept?.page || null), [error, setError] = useState(''), [busy, setBusy] = useState(true), [turn, setTurn] = useState(0);
  useEffect(() => {
    let on = true; setBusy(true); setError('');
    (async () => {
      try {
        if (!fresh()) { const p = await read(true); if (on) setPage(p); }
        if (!fresh() || !factsOf(kept!.page, id, day)) { const p = await read(false); if (on) setPage(p); }
      } catch (e: any) { if (on) setError(String(e?.message || e)); }
      if (on) setBusy(false);
    })();
    return () => { on = false; };
  }, [id, turn]);                                            // eslint-disable-line react-hooks/exhaustive-deps
  const got = page && factsOf(page, id, day);
  if (!got) {
    if (busy) return <p className="text-[13px] text-slate-500" role="status">Loading details…</p>;
    return <p className="text-[13px] text-slate-500">{error || 'No details found for this market.'} <button type="button" className="font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => setTurn(turn + 1)}>Try again</button></p>;
  }
  return (
    <div data-place-detail className="flex flex-col gap-2.5 border-t border-slate-900/10 pt-2">
      <dl className={rows}>{got.map(([k, v], i) => (v && (all || MAIN.includes(k)) ? <Row key={`${k}${i}`} k={k} v={v} /> : null))}</dl>
    </div>
  );
};
