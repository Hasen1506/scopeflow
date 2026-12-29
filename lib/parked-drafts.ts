import { normalizeDraft } from './editor';
import { sameContent } from './same-content';
import type { Scope } from './scope';

export type ParkedDraft = {
  id: string;
  savedAt: string;
  draft: Scope;
  clientEmail: string;
};

export const MAX_PARKED_DRAFTS = 12;
export const PARKING_FULL = '12 drafts are already set aside. Finish or discard one of them under Projects first; this one stays here.';
export const PARKING_REFUSED = 'This browser could not set the draft aside, so it stays here. Save it as a scope, or free some space and try again.';

export function parkedDraftsKey(account: string | null | undefined): string {
  return `termslock:parked-drafts:v1:${account || 'guest'}`;
}

/** UX-12: the same draft means every field the same (tax, dates, milestones… too), or a changed one would replace the other. */
function same(a: { draft: Scope; clientEmail: string }, b: { draft: Scope; clientEmail: string }): boolean {
  const plain = ({ draft: d, clientEmail }: typeof a) => ({
    ...d,
    title: d.title.trim(),
    client: d.client.trim(),
    fee: Number.isFinite(d.fee) ? d.fee : 0,
    deliverables: d.deliverables.trim(),
    items: d.items ?? [],
    exclusions: d.exclusions.trim(),
    notes: d.notes.trim(),
    clientEmail: clientEmail.trim().toLowerCase(),
  });
  return sameContent(plain(a), plain(b));
}

export function readParkedDrafts(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  account: string | null | undefined,
): ParkedDraft[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(parkedDraftsKey(account));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: ParkedDraft[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && item.id ? item.id : null;
      const savedAt = typeof item.savedAt === 'string' && item.savedAt ? item.savedAt : new Date().toISOString();
      const draft = normalizeDraft(item.draft);
      const clientEmail = typeof item.clientEmail === 'string' ? item.clientEmail : '';
      if (id && draft) out.push({ id, savedAt, draft, clientEmail });
    }
    return out.slice(0, MAX_PARKED_DRAFTS);
  } catch {
    return [];
  }
}

/** False when the browser refused (storage full or blocked), so the caller keeps the draft on screen instead of losing it. */
export function writeParkedDrafts(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  account: string | null | undefined,
  list: readonly ParkedDraft[],
): boolean {
  if (!storage) return false;
  try {
    const key = parkedDraftsKey(account);
    if (list.length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(list.slice(0, MAX_PARKED_DRAFTS)));
    }
    return true;
  } catch {
    return false;
  }
}

export function upsertParkedDraft(
  list: readonly ParkedDraft[],
  draft: Scope,
  clientEmail: string,
  opts?: { id?: string; now?: string },
): ParkedDraft[] {
  const mine = { draft, clientEmail };
  const existing = list.find((d) => same(d, mine));
  const id =
    opts?.id ??
    existing?.id ??
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `drf_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`
      : `drf_${Math.random().toString(36).slice(2, 12)}`);
  const entry: ParkedDraft = {
    id,
    savedAt: opts?.now ?? new Date().toISOString(),
    draft: { ...draft },
    clientEmail: clientEmail.trim(),
  };
  return [entry, ...list.filter((d) => d.id !== id && !same(d, mine))].slice(
    0,
    MAX_PARKED_DRAFTS,
  );
}

export function removeParkedDraft(list: readonly ParkedDraft[], id: string): ParkedDraft[] {
  return list.filter((d) => d.id !== id);
}

/** UX-12: whether setting this draft aside would push the oldest one out of the list. */
export function parkingIsFull(list: readonly ParkedDraft[], draft: Scope, clientEmail: string): boolean {
  return list.length >= MAX_PARKED_DRAFTS && !list.some((d) => same(d, { draft, clientEmail }));
}
