'use client';
import {useSyncExternalStore} from 'react';
import {placeFromBrowser, placeOf, type Place} from '@/lib/places';

// Where the owner works, for wording and for hiding tools that only exist in one country (UPI, GST, TDS and
// MSME in India). The account's own country wins; until one is set, the device's time zone says it.
const KEY = 'scopeflow:country';
const listeners = new Set<() => void>();
const here = () => placeFromBrowser(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone);
const read = () => { try { const kept = localStorage.getItem(KEY); if (kept) return placeOf(kept).code; } catch { /* storage blocked */ } return here(); };
/** Remembers the signed-in account's country on this device (null: not set, or signed out). */
export function rememberPlace(code: string | null | undefined) {
  try { if (code) localStorage.setItem(KEY, code); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function usePlace(): Place & {india: boolean} {
  const code = useSyncExternalStore(subscribe, read, () => 'OTHER');
  return {...placeOf(code), india: code === 'IN'};
}
