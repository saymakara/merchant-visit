/** (30 Dec 2026) The form of the Map tab for a new market, or the location of one. A new market goes into the list of KHQR Refreshment Plan. */
import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { linkPoint, saveSpot, type RmMapMarket } from '../../services/resourceService';
import { saveKrpMarket } from '../../services/reportsService';
import { branchLabel, branchShort, kmBetween, type Roster } from '../../utils/resourcePlan';
import { toLatLng, toUnits } from '../../utils/streetMap';
import { areaAt, type Area } from '../../utils/zoneShapes';
import { BusyLabel, btnLight, btnPrimary } from '../MaterialsUi';
import { field, label } from './rmUi';

const warnCls = 'rounded-xl bg-[#fbf2e0] text-[#7a520b] px-3.5 py-3 text-sm';

/** fix: an existing market that has no position yet, or a wrong one */
export interface PlaceDraft { fix?: RmMapMarket; at: [number, number] | null }
export const PlacePanel: React.FC<{
  roster: Roster; areas: Area[]; draft: PlaceDraft; setAt: (at: [number, number], show?: boolean) => void; onClose: () => void; onSaved: (text: string) => void;
}> = ({ roster, areas, draft, setAt, onClose, onSaved }) => {
  const { fix, at } = draft;
  const [name, setName] = useState(fix?.name || ''), [tag, setTag] = useState(''), [link, setLink] = useState('');
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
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
  const ready = !!p && (!!fix || (name.trim() && (tag || autoTag).length > 4));
  const save = async () => {
    if (!p) return; setBusy('save'); setError('');
    const url = /^https:\/\//.test(link.trim()) ? link.trim() : `https://www.google.com/maps?q=${p.lat},${p.lng}`;
    try {
      let id = fix?.id;
      if (!fix) id = (await saveKrpMarket({ name: name.trim(), tag: tag.trim() || autoTag, market_type: 'Local', branch_code: found?.b?.id || null, branch_name: found?.b?.name || null, map_link: url, active: true })).id;
      await saveSpot({ kind: 'market', id: id!, ...p });
      onSaved(fix ? `Location of ${fix.name} saved` : `${name.trim()} added`);
    } catch (e: any) { setError(String(e?.message || e)); setBusy(''); }
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div><h3 className="text-base font-semibold">{fix ? `Location of ${fix.name}` : 'Add a market'}</h3><p className="text-sm text-slate-500">Click the map, or paste a Google Map link.</p></div>
        <button type="button" className="w-9 h-9 -mr-1.5 grid place-items-center rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer" aria-label="Close" onClick={onClose}><X className="w-4 h-4" /></button>
      </div>
      {!fix && <label className={label}>Name<input className={field} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Market name" /></label>}
      {!fix && <label className={label}>Tag<input className={field} value={tag} maxLength={60} onChange={(e) => setTag(e.target.value)} placeholder={name ? autoTag : 'IS_MarketName'} /></label>}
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
      {error && <p role="alert" className={warnCls}>{error}</p>}
      {!fix && <p className="text-xs text-slate-500">Saved in the market list of KHQR Refreshment Plan.</p>}
      <div className="flex justify-end gap-2"><button type="button" className={btnLight} disabled={!!busy} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={!!busy || !ready} onClick={() => void save()}><BusyLabel busy={busy === 'save'}>{fix ? 'Save location' : 'Save market'}</BusyLabel></button></div>
    </div>
  );
};
