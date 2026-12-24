import { type FieldEvent } from './supabaseService';
import { clearFresh } from '../utils/freshness';
import { registerPortalCacheInvalidator } from '../utils/portalSync';
import { clearOnUserChange } from '../utils/userScopedCache';

/**
 * (29 Oct 2026; scoped per device type 20 Dec 2026 to cut Supabase egress)
 * Phone App Review (POS Terminal and Sound Box): keeps each device queue in memory
 * (this browser tab only, never on disk) for instant re-opening without fetching the
 * other device type's queue or reviewed rows until needed.
 */
type FieldCacheKey = 'POS Terminal' | 'Sound Box' | 'ALL';
interface FieldCacheBucket {
  events: FieldEvent[] | null;
  pendingComplete: boolean;
  reviewedComplete: boolean;
}

const buckets = new Map<FieldCacheKey, FieldCacheBucket>();
const keyOf = (dt?: 'POS Terminal' | 'Sound Box'): FieldCacheKey => dt || 'ALL';
const bucketOf = (dt?: 'POS Terminal' | 'Sound Box'): FieldCacheBucket => {
  const k = keyOf(dt);
  let b = buckets.get(k);
  if (!b) {
    b = { events: null, pendingComplete: false, reviewedComplete: false };
    buckets.set(k, b);
  }
  return b;
};

export const fieldFreshKey = (dt?: 'POS Terminal' | 'Sound Box') => `field:${keyOf(dt)}`;
const clearFieldCache = () => { buckets.clear(); };
registerPortalCacheInvalidator(['field'], () => {
  clearFresh('field');
  clearFresh('field:POS Terminal');
  clearFresh('field:Sound Box');
  clearFresh('field:ALL');
});

export const getCachedFieldEvents = (dt?: 'POS Terminal' | 'Sound Box') => bucketOf(dt).events;
export const isFieldCacheComplete = (dt?: 'POS Terminal' | 'Sound Box') => bucketOf(dt).pendingComplete;
export const isFieldReviewedReady = (dt?: 'POS Terminal' | 'Sound Box') => bucketOf(dt).reviewedComplete;
export const setCachedFieldEvents = (
  list: FieldEvent[],
  complete?: boolean,
  reviewed?: boolean,
  dt?: 'POS Terminal' | 'Sound Box'
) => {
  const b = bucketOf(dt);
  b.events = list;
  if (complete !== undefined) b.pendingComplete = complete;
  if (reviewed !== undefined) b.reviewedComplete = reviewed;
};

clearOnUserChange(clearFieldCache);
