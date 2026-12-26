/**
 * Small display helpers shared by the data tables (22 Oct 2026).
 */

/** True when the text contains Khmer letters (U+1780–U+17FF, U+19E0–U+19FF). */
export const hasKhmer = (s: string | null | undefined): boolean => /[ក-៿᧠-᧿]/.test(String(s || ''));

/** A merchant ID is 15 digits. Anything else (for example "1.00001E+14" from Excel) needs checking. */
export const isValidMid = (mid: string | null | undefined): boolean => /^\d{15}$/.test(String(mid || '').trim());

export const DEFAULT_MID_PREFIX = { pos: '2', soundBox: '6' } as const;
const cleanPrefix = (v: unknown, fallback: string) => String(v ?? '').replace(/\D/g, '').slice(0, 9) || fallback;
let midPrefix: { pos: string; soundBox: string } = { ...DEFAULT_MID_PREFIX };

/** (26 Dec 2026) Outlet MID: one or more allowed first digits, separated by commas in System Settings ("1" or "1, 6"). Same rule on the server (SQL 66). */
export const DEFAULT_OUTLET_MID_PREFIX = '1';
export const outletPrefixList = (v: unknown): string[] => {
  const list = [...new Set(String(v ?? '').split(',').map((x) => x.replace(/\D/g, '').slice(0, 9)).filter(Boolean))];
  return list.length ? list : [DEFAULT_OUTLET_MID_PREFIX];
};
let outletPrefix = { pos: [DEFAULT_OUTLET_MID_PREFIX], soundBox: [DEFAULT_OUTLET_MID_PREFIX] };
export const outletMidPrefixes = (type?: string): string[] => (type === 'Sound Box' ? outletPrefix.soundBox : outletPrefix.pos);
/** (26 Dec 2026) The Outlet MID cell of an import file: blank, "-", "N/A" or "None" = no Outlet MID. */
export const outletMidCell = (v: string | null | undefined): string => {
  const s = String(v || '').replace(/\s+/g, '');
  return /^([-–—]+|n\/?a|none|nil|null)$/i.test(s) ? '' : s;
};
/** What is wrong with an Outlet MID ('' = fine). It is optional, so an empty one is fine. */
export const outletMidError = (outletMid: string | null | undefined, type?: string): string => {
  const s = String(outletMid || '').trim();
  if (!s) return '';
  if (!/^\d{15}$/.test(s)) return `Outlet MID must be exactly 15 digits (currently ${s.length})`;
  const list = outletMidPrefixes(type);
  return list.some((p) => s.startsWith(p)) ? '' : `${type || 'Device'} Outlet MID must start with ${list.join(' or ')}`;
};

/** The MID prefixes from System Settings (MID, Battery & Serial Standards). An empty one keeps the standard: 2 for POS Terminal, 6 for Sound Box. */
export const setMidPrefixes = (s: { posMidPrefix?: string; soundBoxMidPrefix?: string; posOutletMidPrefix?: string; soundBoxOutletMidPrefix?: string } | null | undefined): void => {
  outletPrefix = { pos: outletPrefixList(s?.posOutletMidPrefix), soundBox: outletPrefixList(s?.soundBoxOutletMidPrefix) };
  midPrefix = { pos: cleanPrefix(s?.posMidPrefix, DEFAULT_MID_PREFIX.pos), soundBox: cleanPrefix(s?.soundBoxMidPrefix, DEFAULT_MID_PREFIX.soundBox) };
};

/** A 15-digit example of a prefix: 2 -> 2XXXXXXXXXXXXXX */
export const midExample = (prefix: string): string => prefix.padEnd(15, 'X');

/**
 * Policy #17: a POS Terminal MID starts with the POS prefix (2) and a Sound Box MID with the Sound Box prefix (6), 15 digits.
 */
export const isValidMidForType = (
  mid: string | null | undefined,
  type?: 'POS Terminal' | 'Sound Box' | string
): boolean => {
  const s = String(mid || '').trim();
  if (!/^\d{15}$/.test(s)) return false;
  if (type === 'POS Terminal') return s.startsWith(midPrefix.pos);
  if (type === 'Sound Box') return s.startsWith(midPrefix.soundBox);
  return s.startsWith(midPrefix.pos) || s.startsWith(midPrefix.soundBox);
};

export const midRuleError = (
  mid: string | null | undefined,
  type?: 'POS Terminal' | 'Sound Box' | string
): string => {
  const s = String(mid || '').trim();
  if (!s) return '15-digit MID is required';
  if (!/^\d{15}$/.test(s)) return `MID must be exactly 15 numeric digits (currently ${s.length} chars)`;
  if (type === 'POS Terminal' && !s.startsWith(midPrefix.pos)) {
    return `POS Terminal MID must start with number ${midPrefix.pos} (e.g. ${midExample(midPrefix.pos)})`;
  }
  if (type === 'Sound Box' && !s.startsWith(midPrefix.soundBox)) {
    return `Sound Box MID must start with number ${midPrefix.soundBox} (e.g. ${midExample(midPrefix.soundBox)})`;
  }
  if (!type && !s.startsWith(midPrefix.pos) && !s.startsWith(midPrefix.soundBox)) {
    return `MID must start with ${midPrefix.pos} (for POS Terminal) or ${midPrefix.soundBox} (for Sound Box)`;
  }
  return '';
};

const parse = (d?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
  return m ? { y: +m[1], mo: +m[2], d: +m[3] } : null;
};

/** How long a unit was in service, counted from the two dates in years, months and days (never a stored figure). */
export function serviceLength(from?: string, to?: string): string {
  const a = parse(from), b = parse(to);
  if (!a || !b) return '—';
  if (Date.UTC(b.y, b.mo - 1, b.d) < Date.UTC(a.y, a.mo - 1, a.d)) return '—';
  let y = b.y - a.y, m = b.mo - a.mo, d = b.d - a.d;
  if (d < 0) {
    m -= 1;
    d += new Date(Date.UTC(b.y, b.mo - 1, 0)).getUTCDate();   // days in the month before the end date
  }
  if (m < 0) { y -= 1; m += 12; }
  if (y === 0 && m === 0 && d === 0) return 'Same day';
  const parts: string[] = [];
  if (y) parts.push(`${y} ${y === 1 ? 'year' : 'years'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'month' : 'months'}`);
  if (d && !y) parts.push(`${d} ${d === 1 ? 'day' : 'days'}`);
  return parts.join(' ');
}

/** Title-case status text for chips (TERMINATED → Terminated). */
export const statusText = (s: string | null | undefined): string => {
  const t = String(s || '').toLowerCase();
  if (t === 'terminated') return 'Returned';
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '—';
};

/**
 * A merchant ID as its full digits (22 Oct 2026).
 * Excel often shows a long number as "6.26101900013633E+14". When all 15 digits are still there, they are restored
 * exactly ("626101900013633"); spaces, dashes and a trailing ".0" are removed. When Excel kept fewer digits
 * (for example "1.00001E+14") the real MID is lost: the text is returned unchanged so it is shown as needing a check,
 * never replaced by a guessed number.
 */
export function normalizeMid(v: string | number | null | undefined): string {
  let s = String(v ?? '').trim();
  if (!s) return '';
  s = s.replace(/[\s-]/g, '').replace(/\.0+$/, '');
  const m = /^(\d)(?:\.(\d+))?e\+?(\d+)$/i.exec(s);
  if (m) {
    const digits = m[1] + (m[2] || ''), exp = Number(m[3]);
    if (digits.length === exp + 1 || (digits.replace(/0+$/, '').length <= exp + 1 && digits.length >= 15)) {
      return (digits + '0'.repeat(Math.max(0, exp + 1 - digits.length))).slice(0, exp + 1);
    }
    return String(v).trim();                                           // digits lost: keep as is (shown as "check MID")
  }
  return s;
}

/** (22 Dec 2026, refactor) The value, or '—' when blank: was copied in 3 pages. */
export const dash = (v: string | null | undefined): string => (String(v || '').trim() ? String(v) : '—');
