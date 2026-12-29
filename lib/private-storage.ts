import {forgetDrafts} from './editor';
import {CONTACTS_DIRECTORY_KEY} from './contacts-directory';
import {LOCAL_EVENTS_STORAGE_KEY} from './event-collections';
import {VAULT_STORAGE_KEY} from './evidence-vault';
import {CHECK_FORM_KEY, DEAL_DRAFT_KEY, EDITOR_FROM_KEY} from './deal-draft';
import {EVENT_LINK_KEY, PLAN_ASK_KEY} from './event-link';
import {GUIDED_STASH_KEY} from './protection-packs';
import {removeMediaBlobs} from './media-store';
import {parkedDraftsKey} from './parked-drafts';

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
/**
 * What this account has only in this browser: drafts set aside on the Projects page, and private notes.
 * Sign-out says so and lets the person choose, because clearing them silently would lose work and
 * keeping them silently would leave client names and photos on a shared computer.
 */
export function onlyInThisBrowser(storage: Pick<Storage, 'getItem'>, account: string | null) {
  const count = (key: string) => { try { const v = JSON.parse(storage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.length : 0; } catch { return 0; } };
  return account ? {drafts: count(parkedDraftsKey(account)), notes: count(privateKey(VAULT_STORAGE_KEY, account))} : {drafts: 0, notes: 0};
}
/** Removes both, and returns the files (by fingerprint) that no other account's notes in this browser still use. */
export function removeOnlyInThisBrowser(storage: Pick<Storage, 'getItem' | 'removeItem' | 'key' | 'length'>, account: string | null): string[] {
  if (!account) return [];
  const files = (key: string) => { const found = (storage.getItem(key) ?? '').matchAll(/"sha256":"([0-9a-f]{64})"/g); return new Set(Array.from(found, m => m[1])); };
  const mine = privateKey(VAULT_STORAGE_KEY, account), gone = files(mine);
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k !== mine && k.startsWith(VAULT_STORAGE_KEY)) for (const f of files(k)) gone.delete(f); }
  storage.removeItem(parkedDraftsKey(account));
  storage.removeItem(mine);
  return [...gone];
}
/** Browser only: the choice made in the sign-out dialog, and account deletion. */
export async function clearOnlyInThisBrowser(account: string | null) {
  try { await removeMediaBlobs(removeOnlyInThisBrowser(localStorage, account)); } catch { /* storage unavailable */ }
}
/** Browser only. */
export function forgetOnSignOut(account: string | null) {
  forgetDrafts();
  try { for (const key of [GUIDED_STASH_KEY, DEAL_DRAFT_KEY, EDITOR_FROM_KEY, CHECK_FORM_KEY, PLAN_ASK_KEY]) sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
  try { localStorage.removeItem(EVENT_LINK_KEY); forgetAccountData(localStorage, account); } catch { /* storage unavailable */ }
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
