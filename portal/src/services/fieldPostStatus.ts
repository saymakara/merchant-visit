/**
 * (22 Dec 2026, SQL 35) POS / Sound Box Telegram status, as KHQR Installation and Merchant Visit show it.
 * The Merchant Visit server saves it in public.field_post_status; the portal reads it ONLY for the records an admin opens
 * (the review list itself is unchanged). Records opened together are read in one call; a status found is kept for the
 * session, "no status yet" is asked again after a minute (the app confirms posts in batches).
 * Before SQL 35 is live (or on any error) the reply is null and the page shows nothing, exactly as before.
 */
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { clearOnUserChange } from '../utils/userScopedCache';

export interface FieldPostStatus {
  link: string;        // the Telegram post link, or 'tg:sent' (posted to a group that gives no message link)
  photoCount: number | null;
  appVersion: string;
}

const NONE_KEEP_MS = 60_000;
const found = new Map<string, FieldPostStatus>();
const none = new Map<string, number>();                 // record id -> when "no status" was read
let queue: Array<{ id: string; done: (v: FieldPostStatus | null | undefined) => void }> = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let offUntil = 0;                                       // SQL 35 not live yet: not asked again for 10 minutes
clearOnUserChange(() => { found.clear(); none.clear(); });

async function flush(): Promise<void> {
  timer = null;
  const ids = [...new Set(queue.map((x) => x.id))].slice(0, 200);
  const take = new Set(ids);
  const batch = queue.filter((x) => take.has(x.id));
  queue = queue.filter((x) => !take.has(x.id));                     // more than 200 records at once: the rest in the next call
  if (queue.length) timer = setTimeout(() => { void flush(); }, 30);
  let rows: any[] | null = null;
  try {
    const { data, error } = await supabase.rpc('field_post_status_get', { p: { ids } });
    if (!error && Array.isArray(data)) rows = data;
    else if (error && (error.code === 'PGRST202' || /field_post_status_get/.test(error.message || ''))) offUntil = Date.now() + 600_000;
  } catch { rows = null; }
  if (rows) {
    const now = Date.now();
    for (const r of rows) {
      if (!r || typeof r.record_id !== 'string') continue;
      found.set(r.record_id, {
        link: String(r.link || ''),
        photoCount: Number.isFinite(Number(r.photo_count)) && r.photo_count !== null ? Number(r.photo_count) : null,
        appVersion: String(r.app_version || ''),
      });
    }
    for (const id of ids) if (!found.has(id)) none.set(id, now);
  }
  // null: could not read (SQL 35 not live, offline) - the caller shows nothing; undefined: read, no status yet
  for (const x of batch) x.done(rows ? found.get(x.id) : null);
}

/** The record's Telegram status: a status, undefined (none yet), or null (could not be read - show nothing). */
export function getFieldPostStatus(recordId: string): Promise<FieldPostStatus | null | undefined> {
  const id = String(recordId || '').trim();
  if (!id || !isSupabaseConfigured || Date.now() < offUntil) return Promise.resolve(null);
  const hit = found.get(id);
  if (hit) return Promise.resolve(hit);
  const t = none.get(id);
  if (t && Date.now() - t < NONE_KEEP_MS) return Promise.resolve(undefined);
  return new Promise((done) => {
    queue.push({ id, done });
    if (!timer) timer = setTimeout(() => { void flush(); }, 30);
  });
}
