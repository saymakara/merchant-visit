/**
 * (25 Dec 2026, SQL 56) Market areas: corner coordinates per market, and the work whose pin falls inside. Checked database
 * functions only. Separate from the Tag + schedule figures of the KHQR Refreshment Plan and from the KPI points.
 */
import { supabase } from '../lib/supabase';
import type { LatLng } from '../utils/marketArea';

export type PinKind = 'KHQR' | 'POS' | 'SB' | 'VISIT';
export type PinSrc = 'qr' | 'fe' | 'mv';
export const PIN_KINDS: Array<{ id: PinKind; label: string; key: 'khqr' | 'pos' | 'sb' | 'visit' }> = [
  { id: 'KHQR', label: 'KHQR', key: 'khqr' }, { id: 'POS', label: 'POS Terminal', key: 'pos' }, { id: 'SB', label: 'Sound Box', key: 'sb' }, { id: 'VISIT', label: 'Merchant Visit', key: 'visit' },
];
interface Counts { merchants: number; tasks: number; khqr: number; pos: number; sb: number; visit: number; near: number; check: number; same: number }
export interface AreaMarket extends Counts {
  id: number; name: string; name_kh: string | null; tag: string; branch: string | null; lat: number | null; lng: number | null;
  ring: LatLng[] | null; area_m2: number | null; updated_by: string | null; updated_at: string | null;
}
export interface AreaPreview extends Counts { area_m2: number; overlaps: string[] }
export interface AreaEntry {
  src: PinSrc; id: number; market_id: number; tag_market: number | null; record_id: string | null; at: string; kind: PinKind; work: string;
  merchant: string | null; mid: string | null; tag: string | null; staff: string | null; staff_id: string | null; branch: string | null; lat: number; lng: number;
}
export type EntryList = 'in' | 'near' | 'check';
type Period = { from: string; to: string };

async function call<T>(fn: string, p: unknown): Promise<T> {
  if (!supabase) throw new Error('The portal is not connected to the database.');
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) throw new Error(String(error.message || error).replace(/^INPUT:\s*(.)/, (_, c: string) => c.toUpperCase()));
  return data as T;
}
export const fetchMarketAreas = (r: Period) => call<{ markets: AreaMarket[] }>('market_map', r);
export const fetchAreaEntries = (f: Period & { list: EntryList; market_id?: number; limit?: number; offset?: number }) => call<{ total: number; rows: AreaEntry[] }>('market_map_entries', f);
export const previewArea = (market_id: number, ring: LatLng[]) => call<AreaPreview>('market_area_preview', { market_id, ring });
export const saveArea = (market_id: number, ring: LatLng[] | null, was: string | null) => call<{ market_id: number }>('market_area_save', { market_id, ring, was: was || '' });
export const decideEntries = (items: Array<{ src: PinSrc; id: number }>, action: 'count' | 'leave' | 'undo', market_id?: number) => call<{ changed: number }>('market_pin_decide', { items, action, market_id });
