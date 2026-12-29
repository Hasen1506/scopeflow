'use client';

import {phoneExample} from '@/lib/places';
import {usePlace} from '@/app/use-place';
import { useMemo, useState } from 'react';
import { BookUser, Check, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from '../toast';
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
import { useWork } from '@/app/use-work';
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
  title,
  description,
  initialContacts,
  onDirectoryChange,
}: Props) {
  const place = usePlace(), { w, say } = useWork();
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
      toast.error(w('Type a name first.'));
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
    toast.success(w('Saved “{name}” to your contacts.', { name: created.name }));
  };

  const handleRemove = (id: string, label: string) => {
    const next = removeDirectoryContact(contacts, id);
    persist(next);
    toast(w('Removed “{name}” from your contacts.', { name: label }));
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
          {title ?? w('Saved people and vendors')}
        </DialogTitle>
        <DialogDescription>{description ?? w('Pick someone you saved to use their details again in this agreement.')}</DialogDescription>

        <div className="directory-toolbar">
          <label className="directory-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={w('Search by name, phone, email or city…')}
              aria-label={w('Search saved contacts')}
            />
          </label>
          <button
            type="button"
            className="secondary events-compact-btn"
            onClick={() => setShowAdd((v) => !v)}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{showAdd ? w('Hide form') : w('Save new contact')}</span>
          </button>
        </div>

        {showAdd && (
          <div className="events-inline-form">
            <div className="two-col">
              <label>
                {w('Company or full name')} *
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={w('e.g. {x}', { x: 'Saffron Kitchen' })}
                />
              </label>
              <label>
                {w('What they do')}
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SavedContact['category'])}
                >
                  {EXTRA_CATEGORIES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {say(opt.label)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="two-col">
              <label>
                {w('Contact person')}
                <input
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder={w('e.g. {x}', { x: 'Rajesh Nair' })}
                />
              </label>
              <label>
                {w('Phone or WhatsApp')}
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
                {w('Email')}
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vendor@example.com"
                />
              </label>
              <label>
                {w('City')}
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={w('e.g. {x}', { x: 'Chennai' })}
                />
              </label>
            </div>
            <label>
              {w('Usual terms or notes (optional)')}
              <input
                value={defaultTerms}
                onChange={(e) => setDefaultTerms(e.target.value)}
                placeholder={w('e.g. Up to 10% extra plates at the same rate')}
              />
            </label>
            <div className="actions">
              <button type="button" className="primary events-compact-btn" onClick={handleSaveNew}>
                <Check size={14} aria-hidden="true" />
                <span>{w('Save contact')}</span>
              </button>
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="events-empty-box">
            <p className="fine flush">
              {contacts.length === 0
                ? w('No saved contacts yet. People you add to an event or save here appear in this list.')
                : w('No contacts match your search.')}
            </p>
          </div>
        ) : (
          <ul className="directory-list">
            {filtered.map((c) => (
              <li key={c.id} className="directory-item">
                <div className="directory-item-main">
                  <div className="directory-item-head">
                    <strong>{c.name}</strong>
                    <span className="tag">{say(categoryLabel(c.category))}</span>
                    {c.city && <span className="fine flush">{c.city}</span>}
                  </div>
                  <p className="fine flush">
                    {[c.contactPerson, c.phone, c.email].filter(Boolean).join(' · ') || w('No phone or email saved yet')}
                  </p>
                  {c.defaultTerms && <p className="fine flush quiet">{c.defaultTerms}</p>}
                </div>
                <div className="directory-item-actions">
                  <button
                    type="button"
                    className="primary events-compact-btn"
                    onClick={() => handlePick(c)}
                  >
                    {w('Use contact')}
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={w('Remove {item}', { item: c.name })}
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
