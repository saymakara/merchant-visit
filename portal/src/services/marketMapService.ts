/**
 * (25 Dec 2026, SQL 56) Market Map: areas drawn by an Admin, and the work whose pin falls inside. Checked database functions
 * only. Separate from the KHQR Refreshment Plan (Tag + schedule) and from the KPI points.
 */
import { supabase } from '../lib/supabase';

export type LatLng = [number, number];
export type PinKind = 'KHQR' | 'POS' | 'SB' | 'VISIT';
export type PinSrc = 'qr' | 'fe' | 'mv';
export type PinState = 'in' | 'near' | 'tag' | 'out' | 'chk';
export const PIN_KINDS: Array<{ id: PinKind; label: string; color: string; key: 'khqr' | 'pos' | 'sb' | 'visit' }> = [
  { id: 'KHQR', label: 'KHQR', color: '#17558a', key: 'khqr' },
  { id: 'POS', label: 'POS Terminal', color: '#0b8f7a', key: 'pos' },
  { id: 'SB', label: 'Sound Box', color: '#7a4fb5', key: 'sb' },
  { id: 'VISIT', label: 'Merchant Visit', color: '#475569', key: 'visit' },
];
export interface MapFilter { from?: string; to?: string; branch?: string; kinds?: PinKind[] }
interface Counts { merchants: number; tasks: number; khqr: number; pos: number; sb: number; visit: number; near: number; check: number; same: number }
export interface MapMarket extends Counts {
  id: number; name: string; name_kh: string | null; tag: string; type: string; khan: string | null; branch: string | null; map_link: string | null;
  estimate: number | null; lat: number | null; lng: number | null; ring: LatLng[] | null; area_m2: number | null; updated_by: string | null; updated_at: string | null;
}
export interface MarketMap { pins: number; outside: number; branches: Array<{ id: string; name: string }>; markets: MapMarket[] }
export type PinRow = [PinSrc, number, PinKind, number, number, PinState, number | null];
export interface MapPins { total: number; pins?: PinRow[]; groups?: Array<[number, number, number]> | null }
export interface MapEntry {
  src: PinSrc; id: number; state: PinState; market_id: number; tag_market: number | null; record_id: string | null; at: string; kind: PinKind; work: string;
  merchant: string | null; mid: string | null; tag: string | null; staff: string | null; staff_id: string | null; branch: string | null; lat: number; lng: number;
}
export type EntryList = 'in' | 'near' | 'check';
export interface AreaPreview extends Counts { area_m2: number; overlaps: string[] }

async function call<T>(fn: string, p: unknown): Promise<T> {
  if (!supabase) throw new Error('The portal is not connected to the database.');
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) {
    const msg = String(error.message || error);
    if (error.code === 'PGRST202' || /could not find the function/i.test(msg)) throw new Error('The database part of the Market Map is not installed yet (SQL 56).');
    throw new Error(msg.replace(/^INPUT:\s*/, ''));
  }
  return data as T;
}
export const fetchMarketMap = (f: MapFilter) => call<MarketMap>('market_map', f);
export const fetchMapPins = (f: MapFilter, view: [number, number, number, number]) => call<MapPins>('market_map_pins', { ...f, view });
export const fetchMapEntries = (f: MapFilter & { list: EntryList; market_id?: number; limit?: number; offset?: number }) =>
  call<{ total: number; rows: MapEntry[] }>('market_map_entries', f);
export const fetchMapEntry = (src: PinSrc, id: number) => call<MapEntry>('market_map_entries', { src, id });
export const previewArea = (market_id: number, ring: LatLng[]) => call<AreaPreview>('market_area_preview', { market_id, ring });
export const saveArea = (market_id: number, ring: LatLng[] | null, was: string | null) => call<{ market_id: number }>('market_area_save', { market_id, ring, was: was || '' });
export const decidePins = (items: Array<{ src: PinSrc; id: number }>, action: 'count' | 'leave' | 'undo', market_id?: number) =>
  call<{ changed: number }>('market_pin_decide', { items, action, market_id });

/** Corners pasted as "lat, lng" lines, or copied from a KML / GeoJSON file ("lng,lat[,0]"). The repeated last corner is left out. */
export function parseCorners(text: string): LatLng[] {
  const out: LatLng[] = [];
  const re = /(-?\d{1,3}(?:\.\d+)?)\s*(?:,|\s)\s*(-?\d{1,3}(?:\.\d+)?)(?:\s*,\s*-?\d+(?:\.\d+)?(?=[\s\]]|$))?/g;
  for (const m of String(text || '').matchAll(re)) {
    const a = Number(m[1]), b = Number(m[2]);
    out.push(Math.abs(a) > 90 ? [b, a] : [a, b]);
  }
  const f = out[0], l = out[out.length - 1];
  if (out.length > 3 && f[0] === l[0] && f[1] === l[1]) out.pop();
  return out;
}
