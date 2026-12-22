/** (SQL 34) Google Maps helpers for branch and market map links. */

const GOOGLE_HOST = /^https:\/\/((www\.|maps\.)?google\.(com|com\.kh|com\.[a-z]{2}|co\.[a-z]{2}|[a-z]{2})|maps\.app\.goo\.gl|goo\.gl)(\/|\?|$)/i;

/** A link that is safe to open: https and a Google Maps host only. */
export function safeMapLink(link?: string | null): string {
  const s = String(link || '').trim();
  return s.length <= 600 && GOOGLE_HOST.test(s) ? s : '';
}

/** Valid coordinates (not 0,0). */
export function okLatLng(lat?: number | null, lng?: number | null): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

/** The link to open for a place: its own Google link, else its coordinates, else ''. */
export function mapUrlOf(p: { mapLink?: string | null; lat?: number | null; lng?: number | null }): string {
  const own = safeMapLink(p.mapLink);
  if (own) return own;
  return okLatLng(p.lat, p.lng) ? `https://www.google.com/maps?q=${(p.lat as number).toFixed(6)},${(p.lng as number).toFixed(6)}` : '';
}

/** Coordinates written in a full Google Maps link (…@11.55,104.92…, …!3d11.55!4d104.92…, …?q=11.55,104.92) or typed as "11.55, 104.92". */
export function latLngFromText(text?: string | null): { lat: number; lng: number } | null {
  const s = String(text || '');
  const m = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) ||
    s.match(/[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || s.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return okLatLng(lat, lng) ? { lat, lng } : null;
}
