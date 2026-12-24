import { registerPortalCacheInvalidator } from '../utils/portalSync';
import { type ServerAuditEntry } from './supabaseService';
import { clearOnUserChange, rememberRecent } from '../utils/userScopedCache';

/**
 * (29 Oct 2026) Audit Trail: instant opening.
 * The last pages are kept in memory (this browser tab only, never on disk) and shown at once; the fresh page replaces
 * them quietly. Emptied whenever the signed-in user changes.
 */
const pages = new Map<string, ServerAuditEntry[]>();
const MAX_KEYS = 12;
const key = (limit: number, offset: number) => `${limit}:${offset}`;

const clearAuditCache = () => { pages.clear(); };

registerPortalCacheInvalidator(['audit'], clearAuditCache);
export const getCachedAudit = (limit: number, offset: number) => pages.get(key(limit, offset));
export function setCachedAudit(limit: number, offset: number, rows: ServerAuditEntry[]): void {
  rememberRecent(pages, key(limit, offset), rows, MAX_KEYS);
}

clearOnUserChange(clearAuditCache);
