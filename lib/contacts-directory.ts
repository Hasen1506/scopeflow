import type { EventCollection, VendorCategory } from './event-collections';

export const CONTACTS_DIRECTORY_KEY = 'contractlock:contacts-directory:v1';

export type SavedContact = {
  id: string;
  name: string;
  contactPerson: string;
  category: VendorCategory | 'client' | 'landlord' | 'contractor' | 'other';
  phone: string;
  email: string;
  city: string;
  defaultTerms: string;
  usageCount: number;
  updatedAt: string;
};

export type SavedContactInput = {
  name: string;
  contactPerson?: string;
  category?: SavedContact['category'];
  phone?: string;
  email?: string;
  city?: string;
  defaultTerms?: string;
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem'> | null | undefined;

function norm(s: string | undefined): string {
  return (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normPhone(s: string | undefined): string {
  return (s ?? '').replace(/[^\d]/g, '').slice(-10);
}

function makeContactId(): string {
  return `dir_${Math.random().toString(36).slice(2, 10)}`;
}

export function readContactsDirectory(storage: StorageLike): SavedContact[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(CONTACTS_DIRECTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is SavedContact => Boolean(c && typeof c.id === 'string' && typeof c.name === 'string' && c.name.trim()))
      .slice(0, 200);
  } catch {
    return [];
  }
}

export function writeContactsDirectory(storage: StorageLike, contacts: SavedContact[]): void {
  if (!storage) return;
  try {
    storage.setItem(CONTACTS_DIRECTORY_KEY, JSON.stringify(contacts.slice(0, 200)));
  } catch {
    /* ignore storage quota errors */
  }
}

/** Inserts or updates a contact in the directory, deduplicating by normalized name + phone (or email). Pure. */
export function upsertDirectoryContact(
  list: readonly SavedContact[],
  input: SavedContactInput,
  now = new Date().toISOString(),
): SavedContact[] {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) return [...list];

  const keyName = norm(cleanName);
  const keyPhone = normPhone(input.phone);
  const keyEmail = norm(input.email);

  const matchIdx = list.findIndex((c) => {
    const sameName = norm(c.name) === keyName;
    if (!sameName) return false;
    const cPhone = normPhone(c.phone);
    const cEmail = norm(c.email);
    if (keyPhone && cPhone && keyPhone !== cPhone) return false;
    if (keyEmail && cEmail && keyEmail !== cEmail) return false;
    return true;
  });

  if (matchIdx >= 0) {
    const existing = list[matchIdx];
    const updated: SavedContact = {
      ...existing,
      name: cleanName,
      contactPerson: input.contactPerson?.trim() || existing.contactPerson,
      category: input.category ?? existing.category,
      phone: input.phone?.trim() || existing.phone,
      email: input.email?.trim() || existing.email,
      city: input.city?.trim() || existing.city,
      defaultTerms: input.defaultTerms?.trim() || existing.defaultTerms,
      usageCount: existing.usageCount + 1,
      updatedAt: now,
    };
    const next = [...list];
    next.splice(matchIdx, 1);
    return [updated, ...next];
  }

  const created: SavedContact = {
    id: makeContactId(),
    name: cleanName,
    contactPerson: input.contactPerson?.trim() || '',
    category: input.category ?? 'other',
    phone: input.phone?.trim() || '',
    email: input.email?.trim() || '',
    city: input.city?.trim() || '',
    defaultTerms: input.defaultTerms?.trim() || '',
    usageCount: 1,
    updatedAt: now,
  };
  return [created, ...list].slice(0, 200);
}

export function removeDirectoryContact(list: readonly SavedContact[], id: string): SavedContact[] {
  return list.filter((c) => c.id !== id);
}

export function searchDirectoryContacts(list: readonly SavedContact[], query: string): SavedContact[] {
  const q = norm(query);
  if (!q) return [...list];
  return list.filter((c) =>
    [c.name, c.contactPerson, c.category, c.phone, c.email, c.city, c.defaultTerms]
      .join(' ')
      .toLowerCase()
      .includes(q),
  );
}

/** Harvests vendors from Event Hub collections into the reusable directory without duplicating existing entries. Pure. */
export function harvestContactsFromCollections(
  existing: readonly SavedContact[],
  collections: readonly EventCollection[],
): SavedContact[] {
  let acc = [...existing];
  for (const col of collections) {
    for (const v of col.vendors) {
      // A role still to book is not a contact yet.
      if (!v.vendorName.trim() || !(v.contactPhone.trim() || v.contactEmail.trim() || v.contactPerson.trim())) continue;
      const already = acc.some(
        (c) =>
          norm(c.name) === norm(v.vendorName) &&
          (!normPhone(v.contactPhone) || !normPhone(c.phone) || normPhone(c.phone) === normPhone(v.contactPhone)),
      );
      if (already) continue;
      acc = upsertDirectoryContact(acc, {
        name: v.vendorName,
        contactPerson: v.contactPerson,
        category: v.category,
        phone: v.contactPhone,
        email: v.contactEmail,
        city: col.city,
        defaultTerms: v.clauseSummary,
      });
    }
  }
  return acc;
}
