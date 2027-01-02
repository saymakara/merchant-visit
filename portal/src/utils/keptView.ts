/**
 * (2 Jan 2027) A page comes back as it was left: what was open, chosen and typed, and how far it was scrolled.
 * Kept in memory only while the portal is open, and emptied as soon as another person signs in.
 */
import { useEffect, useLayoutEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { clearOnUserChange } from './userScopedCache';

const kept = new Map<string, { sig: string; value: unknown }>();
clearOnUserChange(() => kept.clear());

/** What was kept under `key`, or `other` when there is nothing or it belonged to other filters (`sig`). */
export const recall = <T,>(key: string, other: T, sig = ''): T => { const k = kept.get(key); return k && k.sig === sig ? (k.value as T) : other; };
export const keep = (key: string, value: unknown, sig = ''): void => { kept.set(key, { sig, value }); };
/** Forgets every key that starts with `start`. */
export const forget = (start: string): void => { for (const k of [...kept.keys()]) if (k.startsWith(start)) kept.delete(k); };

/** useState that is still there when the page is opened again. */
export function useKept<T>(key: string, first: T, sig = ''): [T, Dispatch<SetStateAction<T>>] {
  const [value, set] = useState<T>(() => recall(key, first, sig));
  // `sig` is left out on purpose: a value read for the filters before is not stored as the value of the new ones
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { keep(key, value, sig); }, [key, value]);
  return [value, set];
}

/** Scrolls to where `key` was left (the top the first time) and waits for the lists to fill when the page is still short. */
export function useKeptScroll(key: string): void {
  useLayoutEffect(() => {
    const want = recall(key, 0), hands = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const;
    let settled = false;
    const go = () => { if (!settled && Math.abs(window.scrollY - want) > 1) window.scrollTo({ top: want, behavior: 'instant' }); };
    const grow = new ResizeObserver(go);
    const settle = () => { if (settled) return; settled = true; grow.disconnect(); keep(key, window.scrollY); };
    const onScroll = () => { if (settled) keep(key, window.scrollY); };
    go(); grow.observe(document.body);
    const t = setTimeout(settle, 2500);                       // from then on, or from the first touch, the person decides
    hands.forEach((h) => window.addEventListener(h, settle, { passive: true }));
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { settled = true; clearTimeout(t); grow.disconnect(); hands.forEach((h) => window.removeEventListener(h, settle)); window.removeEventListener('scroll', onScroll); };
  }, [key]);
}
