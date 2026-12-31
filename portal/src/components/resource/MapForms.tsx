/** (30 Dec 2026) The form of the Map tab for a new market or booth. A new place goes into the lists of KHQR Refreshment Plan and Booth Events. */
import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { linkPoint, saveSpot, type RmMapBooth, type RmMapMarket } from '../../services/resourceService';
import { saveBoothSchedule, saveKrpMarket } from '../../services/reportsService';
import { branchLabel, branchShort, kmBetween, type Roster } from '../../utils/resourcePlan';
import { toLatLng, toUnits } from '../../utils/streetMap';
import { areaAt, type Area } from '../../utils/zoneShapes';
import { BusyLabel, btnLight, btnPrimary } from '../MaterialsUi';
import { Seg, StaffPicker, field, label } from './rmUi';

const warnCls = 'rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm';

export type PlaceKind = 'market' | 'booth';
/** fix: an existing market or booth that has no position yet, or a wrong one */
export interface PlaceDraft { fix?: { kind: PlaceKind; row: RmMapMarket | RmMapBooth }; at: [number, number] | null }
const OWNERS = ['Merchant Acquisition', 'MB Team', 'Branch', 'Others'] as const;
export const PlacePanel: React.FC<{
  roster: Roster; areas: Area[]; draft: PlaceDraft; day: string; setAt: (at: [number, number], show?: boolean) => void; onClose: () => void; onSaved: (text: string) => void; onKind: (k: PlaceKind) => void;
}> = ({ roster, areas, draft, day, setAt, onClose, onSaved, onKind }) => {
  const { fix, at } = draft;
  const [kind, setKindRaw] = useState<PlaceKind>(fix?.kind || 'market'), [name, setName] = useState(fix?.row.name || ''), [tag, setTag] = useState(''), [link, setLink] = useState('');
  const [owner, setOwner] = useState<(typeof OWNERS)[number]>('Merchant Acquisition'), [other, setOther] = useState(''), [start, setStart] = useState(day), [end, setEnd] = useState(day), [from, setFrom] = useState('08:00'), [until, setUntil] = useState('17:00'), [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const setKind = (k: PlaceKind) => { setKindRaw(k); onKind(k); };
  const p = at ? toLatLng(at[0], at[1]) : null;
  const found = useMemo(() => {
    if (!at) return null; const g = toLatLng(at[0], at[1]), area = areaAt(areas, at[0], at[1]), b = area && roster.branchById.get(area.branch_id);
    const near = roster.branches.filter((x) => x.id !== 'OP_HALL').map((x) => ({ x, km: kmBetween({ id: '', name: '', ...g }, x) })).filter((n): n is { x: typeof n.x; km: number } => n.km != null).sort((a, c) => a.km - c.km).slice(0, 3);
    return { area, b, near, lead: area && (roster.page.zone_leads || []).find((z) => z.branch_ids.includes(area.branch_id)) };
  }, [at, areas, roster]);
  const readLink = async () => {
    setBusy('link'); setError('');
    try { const g = await linkPoint(link.trim()), [x, y] = toUnits(g.lat, g.lng); setAt([Math.round(x), Math.round(y)], true); } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };
  const autoTag = `IS_${name.replace(/\bmarket\b/i, '').replace(/[^A-Za-z0-9]/g, '')}`.slice(0, 60);
  const ready = !!p && (!!fix || (name.trim() && (kind === 'market' ? (tag || autoTag).length > 4 : tag.trim() && ids.length && start && end >= start && from < until && (owner !== 'Others' || other.trim()))));
  const save = async () => {
    if (!p) return; setBusy('save'); setError('');
    const url = /^https:\/\//.test(link.trim()) ? link.trim() : `https://www.google.com/maps?q=${p.lat},${p.lng}`;
    try {
      let id = fix?.row.id;
      if (!fix && kind === 'market') id = (await saveKrpMarket({ name: name.trim(), tag: tag.trim() || autoTag, market_type: 'Local', branch_code: found?.b?.id || null, branch_name: found?.b?.name || null, map_link: url, active: true })).id;
      if (!fix && kind === 'booth') id = (await saveBoothSchedule({ name: name.trim(), tag: tag.trim(), tag_auto: true, owner, owner_other: other.trim(), start_date: start, end_date: end, hours: `${from}–${until}`, location: 'Phnom Penh', map_link: url, khan: '', staff_ids: ids, target_khqr: '', note: '' } as unknown as Parameters<typeof saveBoothSchedule>[0])).id;
      await saveSpot({ kind: fix?.kind || kind, id: id!, ...p });
      onSaved(fix ? `Location of ${fix.row.name} saved` : `${name.trim()} added`);
    } catch (e: any) { setError(String(e?.message || e)); setBusy(''); }
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div><h3 className="text-base font-semibold">{fix ? `Location of ${fix.row.name}` : 'Add a place'}</h3><p className="text-sm text-slate-500">Click the map, or paste a Google Map link.</p></div>
        <button type="button" className="w-9 h-9 -mr-1.5 grid place-items-center rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer" aria-label="Close" onClick={onClose}><X className="w-4 h-4" /></button>
      </div>
      {!fix && <Seg id="place" name="Type" fill value={kind} onChange={setKind} items={[{ id: 'market', label: 'Market' }, { id: 'booth', label: 'Booth' }]} />}
      {!fix && <label className={label}>Name<input className={field} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={kind === 'market' ? 'Market name' : 'Booth name'} /></label>}
      {!fix && <label className={label}>{kind === 'market' ? 'Tag' : 'Booth code (the date is added)'}<input className={field} value={tag} maxLength={60} onChange={(e) => setTag(e.target.value)} placeholder={kind === 'market' ? (name ? autoTag : 'IS_MarketName') : 'CCM'} /></label>}
      <div className={label}><span>Google Map link or coordinates</span>
        <div className="flex gap-2"><input className={field} value={link} onChange={(e) => setLink(e.target.value)} aria-label="Google Map link or coordinates" placeholder={p ? `${p.lat}, ${p.lng}` : 'https://maps.app.goo.gl/…'} />
          <button type="button" className={btnLight} disabled={!!busy || !link.trim()} onClick={() => void readLink()}><BusyLabel busy={busy === 'link'}>Find</BusyLabel></button></div>
      </div>
      <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-3 text-sm text-slate-700" role="status">
        {!p || !found ? 'No location yet.' : (
          <>
            <p className="font-medium">{found.b ? branchLabel(found.b.name, found.b.id) : 'Outside the zones'}{found.area?.name ? `, ${found.area.name}` : ''}</p>
            {found.lead && <p>Zone-Lead {found.lead.name}</p>}
            <p className="text-slate-500 mt-1">Nearest: {found.near.map((n) => `${branchShort(n.x.name)} ${n.km.toFixed(1)} km`).join(', ')}</p>
          </>
        )}
      </div>
      {!fix && kind === 'booth' && (
        <>
          <label className={label}>Owner<select className={field} value={owner} onChange={(e) => setOwner(e.target.value as typeof owner)}>{OWNERS.map((o) => <option key={o}>{o}</option>)}</select></label>
          {owner === 'Others' && <label className={label}>Who owns it<input className={field} value={other} onChange={(e) => setOther(e.target.value)} /></label>}
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>From<input type="date" className={field} value={start} onChange={(e) => { const v = e.target.value; setStart(v); if (v && end < v) setEnd(v); }} /></label>
            <label className={label}>To<input type="date" className={field} value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></label>
            <label className={label}>Opens<input type="time" className={field} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className={label}>Closes<input type="time" className={field} value={until} onChange={(e) => setUntil(e.target.value)} /></label>
          </div>
          <div className={label}><span>Staff</span><StaffPicker roster={roster} ids={ids} set={setIds} /></div>
        </>
      )}
      {error && <p role="alert" className={warnCls}>{error}</p>}
      {!fix && <p className="text-xs text-slate-500">{kind === 'market' ? 'Saved in the market list of KHQR Refreshment Plan.' : 'Saved in Booth Events.'}</p>}
      <div className="flex justify-end gap-2"><button type="button" className={btnLight} disabled={!!busy} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={!!busy || !ready} onClick={() => void save()}><BusyLabel busy={busy === 'save'}>{fix ? 'Save location' : 'Save place'}</BusyLabel></button></div>
    </div>
  );
};
