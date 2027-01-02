/** (31 Dec 2026) Reads the merchant list of a project (Excel or CSV) and says what is wrong before anything is sent. */
import type { MerchantRow } from '../services/projectService';

/** The kinds of work; the ids are those of app.pj_match (SQL 103), which knows the submitted jobs that complete each. */
export const WORKS: Array<{ id: string; label: string }> = [
  { id: 'POS_MAINT', label: 'POS Maintenance' }, { id: 'POS_INACTIVE', label: 'POS In-Active Maintenance' }, { id: 'POS_OFFLINE', label: 'POS Offline' }, { id: 'POS_INSTALL', label: 'POS Installation' },
  { id: 'POS_REPLACE', label: 'POS Replacement' }, { id: 'POS_BATTERY', label: 'POS Battery Replacement' }, { id: 'SB_MAINT', label: 'Sound Box Maintenance' }, { id: 'SB_INSTALL', label: 'Sound Box Installation' },
  { id: 'SB_REPLACE', label: 'Sound Box Replacement' }, { id: 'QR_REFRESH', label: 'QR Refreshment' }, { id: 'QR_API', label: 'QR API Inspection' }, { id: 'DUAL_CCY', label: 'Add Dual CCY' },
  { id: 'KEY_VISIT', label: 'Key Merchant Visit' }, { id: 'ANY', label: 'Any submitted work' },
];
export const workLabel = (id: string) => WORKS.find((w) => w.id === id)?.label || id;

export const FILE_COLUMNS = ['No.', 'Merchant Name', 'MID', 'Address', 'Location', 'Region', 'Contact Number', 'Google Map', 'Branch Code', 'Remark'] as const;
type Key = 'region' | 'lat' | 'lng' | 'no' | 'name' | 'mid' | 'phone' | 'branch' | 'place' | 'address' | 'map' | 'remark';
const NAMES: Record<Key, RegExp> = {
  no: /^(no|number|n|nº|#|item)$/, mid: /^(mid|merchantid|merchantidmid|merchantno|merchantnumber)$/, name: /^(merchantname|name|merchant|shopname|outletname|businessname)$/,
  phone: /^(contactnumber|contact|contactno|phone|phonenumber|phoneno|tel|telephone|mobile)$/, branch: /^(branchcode|branch|branchname|branchid)$/, place: /^(location|area|city|province)$/, region: /^(region|khan|district|khandistrict)$/, lat: /^(lat|latitude)$/, lng: /^(lng|long|lon|longitude)$/, address: /^(address|fulladdress|merchantaddress)$/,
  map: /^(googlemap|googlemaps|map|maplink|googlemaplink|coordinates?|gps|latlong|latlng)$/, remark: /^(remarks?|note|notes|comment)$/,
};
const plain = (s: string) => s.toLowerCase().replace(/[^a-z#º]/g, '');

export interface BadRow { row: number; mid: string; name: string; problem: string }
export interface MerchantFile { rows: MerchantRow[]; bad: BadRow[]; extras: string[]; /** rows with a branch, a position, or only a short map link */ withBranch: number; withPoint: number; shortLinks: number }

/** Excel keeps a long number as 1.00000000012345E+14: written out again when no digit is lost. */
function midOf(raw: string): { mid: string; problem?: string } {
  let s = raw.replace(/[\s'’-]/g, '');
  if (/^\d(\.\d+)?E\+?\d+$/i.test(s)) {
    const n = Number(s), out = Number.isSafeInteger(n) ? String(n) : '';
    if ((s.split(/E/i)[0].length - 1 || 1) < 9) return { mid: s, problem: 'The MID was shortened by Excel. Format the column as Text and enter it again' };
    s = out;
  }
  s = s.replace(/\.0+$/, '');
  if (!s) return { mid: '', problem: 'MID is empty' };
  if (!/^\d+$/.test(s)) return { mid: s, problem: 'MID has letters or signs' };
  if (s.length !== 15 && s.length !== 9) return { mid: s, problem: `MID has ${s.length} digits instead of 15 or 9` };
  return { mid: s };
}
/** Excel drops the first 0 of a phone number. */
const phoneOf = (s: string) => (/^[1-9]\d{7,8}$/.test(s.replace(/\s/g, '')) ? `0${s.replace(/\s/g, '')}` : s);

export function readMerchantRows(table: string[][]): MerchantFile {
  // a title above the headers is fine: the header line is the first one with a MID column
  const h = table.slice(0, 15).findIndex((r) => r.some((c) => NAMES.mid.test(plain(c))));
  if (h < 0) throw new Error('No "MID" column was found. Please use the template.');
  const at: Partial<Record<Key, number>> = {}, extra: Array<[number, string]> = [];
  table[h].forEach((c, i) => {
    const key = (Object.keys(NAMES) as Key[]).find((k) => at[k] === undefined && NAMES[k].test(plain(c)));
    if (key) at[key] = i; else if (c.trim()) extra.push([i, c.trim().slice(0, 40)]);
  });
  if (at.name === undefined) throw new Error('No "Merchant Name" column was found. Please use the template.');
  const extras = extra.slice(0, 12);
  const out: MerchantFile = { rows: [], bad: [], extras: extras.map((x) => x[1]), withBranch: 0, withPoint: 0, shortLinks: 0 }, seen = new Map<string, number>();
  table.slice(h + 1).forEach((r, i) => {
    const get = (k: Key) => (at[k] === undefined ? '' : (r[at[k]!] || '').trim()), row = h + i + 2, name = get('name');
    if (!r.some((c, j) => c.trim() && j !== at.no)) return;
    const m = midOf(get('mid')), problem = m.problem || (seen.has(m.mid) ? `Same MID as row ${seen.get(m.mid)}` : '');
    if (problem) { out.bad.push({ row, mid: m.mid, name, problem }); return; }
    seen.set(m.mid, row);
    const map = get('map') || (get('lat') && get('lng') ? `${get('lat')}, ${get('lng')}` : ''), more: Record<string, string> = {};
    extras.forEach(([j, label]) => { const v = (r[j] || '').trim(); if (v) more[label] = v.slice(0, 200); });
    out.rows.push({ row, mid: m.mid, name, phone: phoneOf(get('phone')), place: get('place'), region: get('region'), address: get('address'), map, remark: get('remark'), branch: get('branch'), extra: more });
    if (get('branch')) out.withBranch++;
    if (/-?\d{1,2}\.\d+\s*(,|%2C|!4d)\s*-?\d{1,3}\.\d+/i.test(map)) out.withPoint++; else if (/goo\.gl\//i.test(map)) out.shortLinks++;
  });
  return out;
}

/** What each person has after `count` more merchants, the person with the fewest first (ties by staff ID): the same rule as pj_share in the database. */
export function shareOut(staff: Array<{ id: string; load: number }>, count: number): Map<string, number> {
  const s = staff.map((x) => ({ ...x })).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (s.length) for (let i = 0; i < count; i++) s.reduce((m, x) => (x.load < m.load ? x : m)).load++;
  return new Map(s.map((x) => [x.id, x.load]));
}
