'use client';

import {phoneExample} from '@/lib/places';
import {usePlace} from '@/app/use-place';
import { useMemo, useState } from 'react';
import { BookUser, Check, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  readContactsDirectory,
  removeDirectoryContact,
  searchDirectoryContacts,
  upsertDirectoryContact,
  writeContactsDirectory,
  type SavedContact,
} from '@/lib/contacts-directory';
import { useAuth } from '@/lib/auth/client';
import { privateStore } from '@/lib/private-storage';
import { VENDOR_CATEGORY_META, type VendorCategory } from '@/lib/event-collections';

const EXTRA_CATEGORIES: { value: SavedContact['category']; label: string }[] = [
  { value: 'client', label: 'Client' },
  { value: 'landlord', label: 'Landlord / Owner' },
  { value: 'contractor', label: 'Contractor' },
  ...(Object.entries(VENDOR_CATEGORY_META).map(([k, v]) => ({
    value: k as VendorCategory,
    label: v.label,
  }))),
];

export function categoryLabel(cat: SavedContact['category']): string {
  if (cat === 'client') return 'Client';
  if (cat === 'landlord') return 'Landlord';
  if (cat === 'contractor') return 'Contractor';
  return VENDOR_CATEGORY_META[cat as VendorCategory]?.label ?? 'Contact';
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (contact: SavedContact) => void;
  title?: string;
  description?: string;
  initialContacts?: SavedContact[];
  onDirectoryChange?: (next: SavedContact[]) => void;
};

export default function ContactDirectoryPicker({
  open,
  onOpenChange,
  onSelect,
  title = 'Saved Contacts & Vendors',
  description = 'Pick a saved vendor, client, landlord, or contractor to reuse their details across events and agreements.',
  initialContacts,
  onDirectoryChange,
}: Props) {
  const place = usePlace();
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [category, setCategory] = useState<SavedContact['category']>('catering');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [defaultTerms, setDefaultTerms] = useState('');

  const { user } = useAuth();
  const account = user?.uid ?? null;
  const store = useMemo(() => privateStore(account), [account]);
  const contacts = useMemo(() => {
    void revision;
    if (!open) return initialContacts ?? [];
    const loaded = readContactsDirectory(store);
    return loaded.length > 0 ? loaded : (initialContacts ?? []);
  }, [open, initialContacts, revision, store]);

  const filtered = useMemo(() => searchDirectoryContacts(contacts, query), [contacts, query]);

  const persist = (next: SavedContact[]) => {
    writeContactsDirectory(store, next);
    setRevision((r) => r + 1);
    onDirectoryChange?.(next);
  };

  const handleSaveNew = () => {
    if (name.trim().length < 2) {
      toast.error('Enter a vendor or contact name first.');
      return;
    }
    const next = upsertDirectoryContact(contacts, {
      name,
      contactPerson,
      category,
      phone,
      email,
      city,
      defaultTerms,
    });
    persist(next);
    const created = next[0];
    setName('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setCity('');
    setDefaultTerms('');
    setShowAdd(false);
    toast.success(`Saved “${created.name}” to your directory.`);
  };

  const handleRemove = (id: string, label: string) => {
    const next = removeDirectoryContact(contacts, id);
    persist(next);
    toast(`Removed “${label}” from saved directory.`);
  };

  const handlePick = (c: SavedContact) => {
    const bumped = upsertDirectoryContact(contacts, {
      name: c.name,
      contactPerson: c.contactPerson,
      category: c.category,
      phone: c.phone,
      email: c.email,
      city: c.city,
      defaultTerms: c.defaultTerms,
    });
    persist(bumped);
    onSelect(c);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="directory-dialog">
        <DialogTitle className="preview-modal-title">
          <BookUser size={18} aria-hidden="true" />
          {title}
        </DialogTitle>
        <DialogDescription>{description}</DialogDescription>

        <div className="directory-toolbar">
          <label className="directory-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by vendor, person, phone, email or city…"
              aria-label="Search saved contacts"
            />
          </label>
          <button
            type="button"
            className="secondary events-compact-btn"
            onClick={() => setShowAdd((v) => !v)}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{showAdd ? 'Hide form' : 'Save new contact'}</span>
          </button>
        </div>

        {showAdd && (
          <div className="events-inline-form">
            <div className="two-col">
              <label>
                Company / Full name *
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Saffron Kitchen Catering"
                />
              </label>
              <label>
                Role / Category
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SavedContact['category'])}
                >
                  {EXTRA_CATEGORIES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="two-col">
              <label>
                Contact person
                <input
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="e.g. Rajesh Nair"
                />
              </label>
              <label>
                Phone / WhatsApp
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={phoneExample(place.code)}
                />
              </label>
            </div>
            <div className="two-col">
              <label>
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vendor@example.com"
                />
              </label>
              <label>
                City
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Chennai"
                />
              </label>
            </div>
            <label>
              Default terms / notes (optional)
              <input
                value={defaultTerms}
                onChange={(e) => setDefaultTerms(e.target.value)}
                placeholder="e.g. +10% extra plate buffer at same rate; setup 45 mins prior"
              />
            </label>
            <div className="actions">
              <button type="button" className="primary events-compact-btn" onClick={handleSaveNew}>
                <Check size={14} aria-hidden="true" />
                <span>Save to directory</span>
              </button>
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="events-empty-box">
            <p className="fine flush">
              {contacts.length === 0
                ? 'No saved contacts yet. Vendors you add in Events Hub or save here will appear for 1-click reuse across future events and agreements.'
                : 'No contacts match your search.'}
            </p>
          </div>
        ) : (
          <ul className="directory-list">
            {filtered.map((c) => (
              <li key={c.id} className="directory-item">
                <div className="directory-item-main">
                  <div className="directory-item-head">
                    <strong>{c.name}</strong>
                    <span className="tag">{categoryLabel(c.category)}</span>
                    {c.city && <span className="fine flush">{c.city}</span>}
                  </div>
                  <p className="fine flush">
                    {[c.contactPerson, c.phone, c.email].filter(Boolean).join(' · ') || 'No phone or email saved yet'}
                  </p>
                  {c.defaultTerms && <p className="fine flush quiet">{c.defaultTerms}</p>}
                </div>
                <div className="directory-item-actions">
                  <button
                    type="button"
                    className="primary events-compact-btn"
                    onClick={() => handlePick(c)}
                  >
                    Use contact
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Remove ${c.name} from directory`}
                    onClick={() => handleRemove(c.id, c.name)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
