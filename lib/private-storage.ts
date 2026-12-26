import {forgetDrafts} from './editor';
import {CONTACTS_DIRECTORY_KEY} from './contacts-directory';
import {LOCAL_EVENTS_STORAGE_KEY} from './event-collections';
import {VAULT_STORAGE_KEY} from './evidence-vault';
import {GUIDED_STASH_KEY} from './protection-packs';

// Names, phone numbers and deals kept in this browser belong to one account (SEC): each key carries
// the account, so signing in as someone else on the same device never shows the previous person's.
export const PRIVATE_KEYS = [LOCAL_EVENTS_STORAGE_KEY, VAULT_STORAGE_KEY, CONTACTS_DIRECTORY_KEY] as const;
export const privateKey = (base: string, account: string | null | undefined) => `${base}:${account || 'guest'}`;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/**
 * The first visit after this change: data written under the old shared key becomes the signed-out
 * visitor's, never whichever account happens to be signed in now.
 */
export function migrateSharedKeys(storage: Store) {
  for (const base of PRIVATE_KEYS) {
    const old = storage.getItem(base);
    if (old === null) continue;
    if (storage.getItem(privateKey(base, null)) === null) storage.setItem(privateKey(base, null), old);
    storage.removeItem(base);
  }
  storage.removeItem(LOCAL_EVENTS_STORAGE_KEY + ':cloud');
}
/** Sign-out and account deletion: copies of what the account holds on the server, and unsaved drafts, leave this browser. */
export function forgetAccountData(storage: Store, account: string | null) {
  if (account) for (const base of [LOCAL_EVENTS_STORAGE_KEY, CONTACTS_DIRECTORY_KEY]) storage.removeItem(privateKey(base, account));
}
/** Browser only. */
export function forgetOnSignOut(account: string | null) {
  forgetDrafts();
  try { sessionStorage.removeItem(GUIDED_STASH_KEY); } catch { /* storage unavailable */ }
  try { forgetAccountData(localStorage, account); } catch { /* storage unavailable */ }
}
/** This browser's copy of `base` for `account` (null: the signed-out visitor), or null when there is none or it is unreadable. */
export function readPrivate<T>(base: string, account: string | null | undefined): T[] | null {
  try {
    migrateSharedKeys(localStorage);
    const value = JSON.parse(localStorage.getItem(privateKey(base, account)) ?? 'null');
    return Array.isArray(value) ? value as T[] : null;
  } catch { return null; }
}
/** False when the browser refused (storage full or blocked), so the caller can say so instead of claiming it saved. */
export function writePrivate(base: string, account: string | null | undefined, value: unknown[]): boolean {
  try { localStorage.setItem(privateKey(base, account), JSON.stringify(value)); return true; } catch { return false; }
}
/** A Storage-like view of one account's keys, for modules that take a store. */
export const privateStore = (account: string | null | undefined) => ({
  getItem: (key: string) => { try { migrateSharedKeys(localStorage); return localStorage.getItem(privateKey(key, account)); } catch { return null; } },
  setItem: (key: string, value: string) => localStorage.setItem(privateKey(key, account), value),
});
