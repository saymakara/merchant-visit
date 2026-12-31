/** Resource Management, Map: the details of a booth or a market, from the KHQR Refreshment Plan page's data (read when its box is opened). */
import React, { useEffect, useState } from 'react';
import { boothOwnerLabel, boothPlace, fetchKrpPage, krpCoverage, type KrpPage } from '../../services/reportsService';
import { rangeLong } from '../../utils/reportPeriods';
import { shareRequest } from '../../utils/tabData';

const KEEP_MS = 10 * 60_000;
let kept: { at: number; page: KrpPage } | null = null;
/** The stored copy first; a new reading when that copy is older than 10 minutes, or does not know the place yet. */
const read = (quick: boolean) => shareRequest(`krp-map|${quick}`, async () => { const page = await fetchKrpPage('', '', quick); kept = { at: Date.now() - page.age * 1000, page }; return page; });
const fresh = () => !!kept && Date.now() - kept.at < KEEP_MS;

const num = (n: number) => n.toLocaleString('en-US'), pct = (x: number) => `${Math.round(x * 100)}%`;
type Fact = [label: string, value: string | null | undefined | false];

/** null = the place is not in this copy of the plan */
function factsOf(page: KrpPage, kind: 'booth' | 'market', id: string, day: string): { facts: Fact[]; staff: Array<[string, string]> } | null {
  if (kind === 'booth') {
    const b = page.booths?.booths.find((x) => String(x.id) === id); if (!b) return null;
    const n = b.qr_new + b.qr_rep, goal = b.target_khqr || 0;
    return {
      facts: [['Status', b.status], ['Booth code', b.tag], ['Owner', boothOwnerLabel(b)], ['Place', boothPlace(b)],
        ['KHQR', goal > 0 ? `${num(n)} of ${num(goal)} (${pct(n / goal)})` : num(n)], ['New / replaced', n > 0 && `${num(b.qr_new)} / ${num(b.qr_rep)}`], ['Merchants visited', num(b.visits)], ['Note', b.note]],
      staff: n > 0 ? b.members.map((m): [string, string] => [m.name, num(m.qr_new + m.qr_rep)]) : [],
    };
  }
  const m = page.data.markets.find((x) => String(x.id) === id); if (!m) return null;
  const r = page.report.markets.find((x) => String(x.id) === id), cover = r ? krpCoverage(r, m.estimate) : null;
  const plan = page.data.schedule.filter((s) => String(s.market_id) === id && s.end_date >= day).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const some = (label: string, n?: number): Fact => [label, !!n && num(n)];
  return {
    facts: [['Status', r?.status || 'Not Yet Scheduled'], ...plan.slice(0, 3).map((s): Fact => ['Schedule', `${rangeLong(s.start_date, s.end_date)}, ${s.staff_ids.length} staff`]),
      ['Khmer name', m.name_kh], ['Type', m.market_type], ['Khan', m.khan], ['Tag', m.tag], ['Merchants (estimate)', m.estimate ? num(m.estimate) : 'Not set'],
      ['Merchants visited', num(r?.visited || 0)], ['Coverage', cover != null && pct(cover)], some('KHQR replaced', r?.replaced), some('New KHQR', r?.new), some('Good KHQR', r?.good),
      some('Competitor', r?.competitor), some('KHQR issue', r?.issue), some('Declined', r?.declined)],
    staff: [],
  };
}

/** what the box shows at first; the rest comes with More details */
const MAIN = ['Status', 'Schedule', 'Place', 'KHQR', 'Merchants (estimate)', 'Merchants visited', 'Coverage'];

const rows = 'flex flex-col text-[13px] leading-5 divide-y divide-slate-900/[0.06]';
const Row: React.FC<{ k: string; v: string }> = ({ k, v }) => <div className="flex items-baseline justify-between gap-3 py-1"><dt className="shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 text-right text-slate-800 break-words">{v}</dd></div>;

export const PlaceDetail: React.FC<{ kind: 'booth' | 'market'; id: string; day: string; all: boolean }> = ({ kind, id, day, all }) => {
  const [page, setPage] = useState(kept?.page || null), [error, setError] = useState(''), [busy, setBusy] = useState(true), [turn, setTurn] = useState(0);
  useEffect(() => {
    let on = true; setBusy(true); setError('');
    (async () => {
      try {
        if (!fresh()) { const p = await read(true); if (on) setPage(p); }
        if (!fresh() || !factsOf(kept!.page, kind, id, day)) { const p = await read(false); if (on) setPage(p); }
      } catch (e: any) { if (on) setError(String(e?.message || e)); }
      if (on) setBusy(false);
    })();
    return () => { on = false; };
  }, [kind, id, turn]);                                            // eslint-disable-line react-hooks/exhaustive-deps
  const got = page && factsOf(page, kind, id, day);
  if (!got) {
    if (busy) return <p className="text-[13px] text-slate-500" role="status">Loading details…</p>;
    return <p className="text-[13px] text-slate-500">{error || (kind === 'booth' && page?.booth_error) || 'No details found for this place.'} <button type="button" className="font-semibold text-[#23618b] hover:underline cursor-pointer" onClick={() => setTurn(turn + 1)}>Try again</button></p>;
  }
  return (
    <div data-place-detail className="flex flex-col gap-2.5 border-t border-slate-900/10 pt-2">
      <dl className={rows}>{got.facts.map(([k, v], i) => (v && (all || MAIN.includes(k)) ? <Row key={`${k}${i}`} k={k} v={v} /> : null))}</dl>
      {all && got.staff.length > 0 && <div><p className="text-xs font-semibold text-slate-600">KHQR by staff</p><dl className={rows}>{got.staff.map(([k, v], i) => <Row key={`${k}${i}`} k={k} v={v} />)}</dl></div>}
    </div>
  );
};
