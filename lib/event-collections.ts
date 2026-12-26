import { z } from 'zod';
import { currencyCodes, formatMoney } from './currency';
import { jurisdictionById, type JurisdictionId, type ShieldCurrency } from './legal-shield';
import { fromMinor, roundMajor, toMinor } from './minor';
import { blank, itemLine, type Item, type Scope } from './scope';

export type CollectionKind =
  | 'marriage'
  | 'intimate-wedding'
  | 'home-renovation'
  | 'apartment-move'
  | 'custom';

export type SubEventStatus = 'planning' | 'locked' | 'confirmed' | 'completed';

export type VendorCategory =
  | 'catering'
  | 'venue'
  | 'photography'
  | 'decor'
  | 'makeup'
  | 'music-dj'
  | 'transport'
  | 'priest-officiant'
  | 'contractor'
  | 'landlord'
  | 'other';

export type VendorAgreementStatus = 'draft' | 'whatsapp-sent' | 'confirmed' | 'disputed';

export interface SubEvent {
  id: string;
  collectionId: string;
  sortOrder: number;
  title: string;
  eventDate: string;
  timeSlot: string;
  venueName: string;
  venueAddress: string;
  guestCount: number;
  coordinatorName: string;
  coordinatorPhone: string;
  status: SubEventStatus;
  notes: string;
}

export interface EventVendor {
  id: string;
  collectionId: string;
  subEventId: string | null;
  category: VendorCategory;
  vendorName: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  whatsappNumber: string;
  agreedFee: number;
  advancePaid: number;
  paymentDueDate: string;
  utrReference: string;
  agreementStatus: VendorAgreementStatus;
  clauseSummary: string;
  deliverables: string;
  /** The agreement made with them, when there is one. Whether they said yes is then read from it. */
  projectId?: string | null;
}

export interface EventCollection {
  id: string;
  kind: CollectionKind;
  title: string;
  jurisdiction: JurisdictionId;
  currency: ShieldCurrency;
  startDate: string;
  endDate: string;
  city: string;
  primaryContactName: string;
  primaryContactPhone: string;
  notes: string;
  subEvents: SubEvent[];
  vendors: EventVendor[];
}

export const VENDOR_CATEGORY_META: Record<VendorCategory, { label: string; checkScenario: string }> = {
  catering: { label: 'Catering & Food', checkScenario: 'catering' },
  venue: { label: 'Venue / Banquet Hall', checkScenario: 'event-vendor' },
  photography: { label: 'Photo & Video', checkScenario: 'event-vendor' },
  decor: { label: 'Decor & Florals', checkScenario: 'event-vendor' },
  makeup: { label: 'Bridal Makeup & Hair', checkScenario: 'event-vendor' },
  'music-dj': { label: 'DJ, Band & Sound', checkScenario: 'event-vendor' },
  transport: { label: 'Travel, Baraat & Valet', checkScenario: 'event-vendor' },
  'priest-officiant': { label: 'Priest / Officiant', checkScenario: 'event-vendor' },
  contractor: { label: 'Contractor / Interiors', checkScenario: 'renovation' },
  landlord: { label: 'Landlord / Broker', checkScenario: 'rental' },
  other: { label: 'Other Vendor', checkScenario: 'freelance' },
};

export const VENDOR_STATUS_LABEL: Record<VendorAgreementStatus, string> = {
  draft: 'Draft / Unprotected',
  'whatsapp-sent': 'WhatsApp Sent',
  confirmed: 'Terms Locked',
  disputed: 'Needs Attention',
};

export const SUB_EVENT_STATUS_LABEL: Record<SubEventStatus, string> = {
  planning: 'Planning',
  locked: 'Locked',
  confirmed: 'Confirmed',
  completed: 'Completed',
};

export interface CollectionBlueprint {
  kind: CollectionKind;
  name: string;
  badge: string;
  description: string;
  defaultTitle: string;
  /** Sub-events by name. Dates, places, people and guest counts are the user's to fill in. */
  subEvents: readonly string[];
  /** Roles to book: the sub-event it belongs to (its place in the list, or null for all), the category and a working name. */
  vendors: readonly (readonly [number | null, VendorCategory, string])[];
}

/** PRD-01: a blueprint gives structure only. It never holds an example person, phone number, fee or payment. */
export const COLLECTION_BLUEPRINTS: readonly CollectionBlueprint[] = [
  {kind: 'marriage', name: 'Wedding, six events', badge: '6 sub-events', defaultTitle: 'Our wedding',
    description: 'Engagement, Mehendi, Haldi, Sangeet, ceremony and reception, with the caterer, DJ, decorator and photographer to book.',
    subEvents: ['Engagement & Ring Ceremony', 'Mehendi Afternoon', 'Haldi Morning', 'Sangeet & Cocktail Night', 'Wedding Ceremony (Muhurtham / Pheras)', 'Reception Dinner'],
    vendors: [[5, 'catering', 'Caterer'], [3, 'music-dj', 'DJ and sound'], [4, 'decor', 'Decorator'], [null, 'photography', 'Photographer']]},
  {kind: 'intimate-wedding', name: 'Small wedding, two days', badge: '3 sub-events', defaultTitle: 'Our wedding',
    description: 'Haldi, ceremony and reception dinner, with the caterer and photographer to book.',
    subEvents: ['Haldi & Mehendi Brunch', 'Wedding Ceremony', 'Reception Dinner'],
    vendors: [[2, 'catering', 'Caterer'], [null, 'photography', 'Photographer']]},
  {kind: 'home-renovation', name: 'Home renovation', badge: '3 stages', defaultTitle: 'Home renovation',
    description: 'Civil and electrical work, kitchen and carpentry, painting and handover, with the contractor to book.',
    subEvents: ['Stage 1: Civil, Plumbing & Electrical', 'Stage 2: Modular Kitchen & Carpentry', 'Stage 3: Painting, Deep Clean & Snag Handover'],
    vendors: [[1, 'contractor', 'Interior contractor']]},
  {kind: 'apartment-move', name: 'Moving into a flat', badge: '2 steps', defaultTitle: 'Move-in and deposit',
    description: 'The deposit and lease, then photos, keys and meter readings on the first day.',
    subEvents: ['Deposit Transfer & Lease Baseline', 'Day-1 Photos, Keys & Meter Readings'],
    vendors: [[0, 'landlord', 'Landlord']]},
  {kind: 'custom', name: 'Start blank', badge: 'Blank', defaultTitle: 'New main event',
    description: 'A company offsite, a festival, or any plan with several vendors.',
    subEvents: ['Phase 1 / Day 1'], vendors: []},
];

export function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rand}`;
}

export function createCollectionFromBlueprint(
  kind: CollectionKind,
  opts?: { title?: string; city?: string; jurisdiction?: JurisdictionId },
): EventCollection {
  const bp = COLLECTION_BLUEPRINTS.find((b) => b.kind === kind) ?? COLLECTION_BLUEPRINTS[0];
  const jurisdiction: JurisdictionId = opts?.jurisdiction ?? 'IN-KA';
  const collectionId = makeId('evc');
  const subEvents: SubEvent[] = bp.subEvents.map((title, sortOrder) => ({
    id: makeId('sub'), collectionId, sortOrder, title, eventDate: '', timeSlot: '', venueName: '', venueAddress: '',
    guestCount: 0, coordinatorName: '', coordinatorPhone: '', status: 'planning', notes: '',
  }));
  const vendors: EventVendor[] = bp.vendors.map(([at, category, vendorName]) => ({
    id: makeId('vnd'), collectionId, subEventId: at === null ? null : subEvents[at].id, category, vendorName: `${vendorName} (to book)`,
    contactPerson: '', contactPhone: '', contactEmail: '', whatsappNumber: '', agreedFee: 0, advancePaid: 0, paymentDueDate: '',
    utrReference: '', agreementStatus: 'draft', clauseSummary: '', deliverables: '',
  }));
  return {
    id: collectionId, kind: bp.kind, title: opts?.title?.trim() || bp.defaultTitle, jurisdiction, currency: jurisdictionById(jurisdiction).currency,
    startDate: '', endDate: '', city: opts?.city?.trim() ?? '', primaryContactName: '', primaryContactPhone: '', notes: '', subEvents, vendors,
  };
}

/**
 * Older custom ("Start Blank") collections were seeded with an untouched
 * "Event Day 1" sub-event carrying guestCount: 50. Strip that phantom default
 * ONLY when the starter row has never been customized by the user.
 */
export function cleanLegacyPhantomGuests<
  T extends {
    kind: string;
    title?: string;
    subEvents: Array<{
      title: string;
      guestCount: number;
      eventDate: string;
      timeSlot: string;
      venueName: string;
      venueAddress: string;
      coordinatorName: string;
      coordinatorPhone: string;
      notes: string;
    }>;
  },
>(col: T): T {
  if (col.kind !== 'custom') return col;
  let changed = false;
  const LEGACY_STARTER_TITLES = new Set([
    'Event Day 1',
    'Main Event / Phase 1',
    'Phase 1 / Day 1',
  ]);
  const cleanedSubs = col.subEvents.map((s) => {
    const isUntouchedLegacyStarter =
      s.guestCount === 50 &&
      LEGACY_STARTER_TITLES.has(s.title.trim()) &&
      !s.eventDate.trim() &&
      !s.timeSlot.trim() &&
      !s.venueName.trim() &&
      !s.venueAddress.trim() &&
      !s.coordinatorName.trim() &&
      !s.coordinatorPhone.trim() &&
      !s.notes.trim();
    if (!isUntouchedLegacyStarter) return s;
    changed = true;
    return { ...s, guestCount: 0 };
  });
  return changed ? { ...col, subEvents: cleanedSubs } : col;
}

export interface CollectionTotals {
  totalBudget: number;
  totalAdvancePaid: number;
  /** What is still owed, vendor by vendor: paying one too much doesn't settle another (MON-12). */
  totalBalanceDue: number;
  totalOverpaid: number;
  vendorCount: number;
  confirmedCount: number;
  unprotectedCount: number;
  subEventCount: number;
  totalGuestsPeak: number;
}

/** A typed amount as it is kept: never negative, rounded to the currency's own smallest unit (MON-04). */
export function eventAmount(value: unknown, currency: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? roundMajor(Math.min(n, 100000000000), currency) : 0;
}

/** Fee, advance, what is left and what was paid beyond the fee, worked out in minor units. */
export function vendorMoney(v: Pick<EventVendor, 'agreedFee' | 'advancePaid'>, currency: string) {
  const fee = eventAmount(v.agreedFee, currency), paid = eventAmount(v.advancePaid, currency);
  const left = toMinor(fee, currency) - toMinor(paid, currency);
  return {
    fee, paid,
    balance: fromMinor(Math.max(0, left), currency),
    over: fromMinor(Math.max(0, -left), currency),
    paidPct: fee > 0 ? Math.min(100, Math.round((paid / fee) * 100)) : 0,
  };
}

export function computeCollectionTotals(col: EventCollection): CollectionTotals {
  let budget = 0, paid = 0, due = 0, over = 0;
  let confirmedCount = 0;

  for (const v of col.vendors) {
    const m = vendorMoney(v, col.currency);
    budget += toMinor(m.fee, col.currency);
    paid += toMinor(m.paid, col.currency);
    due += toMinor(m.balance, col.currency);
    over += toMinor(m.over, col.currency);
    if (v.agreementStatus === 'confirmed') confirmedCount += 1;
  }

  const totalGuestsPeak = col.subEvents.reduce(
    (max, s) => Math.max(max, Math.max(0, Number(s.guestCount) || 0)),
    0,
  );

  return {
    totalBudget: fromMinor(budget, col.currency),
    totalAdvancePaid: fromMinor(paid, col.currency),
    totalBalanceDue: fromMinor(due, col.currency),
    totalOverpaid: fromMinor(over, col.currency),
    vendorCount: col.vendors.length,
    confirmedCount,
    unprotectedCount: col.vendors.length - confirmedCount,
    subEventCount: col.subEvents.length,
    totalGuestsPeak,
  };
}

export function sanitizePhoneDigits(phone: string): string {
  return (phone || '').replace(/[^\d]/g, '');
}

export function buildVendorWhatsAppConfirm(col: EventCollection, vendor: EventVendor): {
  message: string;
  waHref: string;
} {
  const sub = col.subEvents.find((s) => s.id === vendor.subEventId);
  const {balance, over} = vendorMoney(vendor, col.currency);
  const greetingName = vendor.contactPerson.trim() || vendor.vendorName.trim();
  const lines = [
    `Hi ${greetingName}, sharing a quick written recap for *${col.title}*${sub ? ` — ${sub.title}` : ''} so we are 100% aligned:`,
    `• Vendor: ${vendor.vendorName} (${VENDOR_CATEGORY_META[vendor.category]?.label ?? vendor.category})`,
    ...(sub?.eventDate || sub?.timeSlot
      ? [`• Date & time: ${[sub.eventDate, sub.timeSlot].filter(Boolean).join(' · ')}`]
      : []),
    ...(sub?.venueName
      ? [`• Venue: ${[sub.venueName, sub.venueAddress].filter(Boolean).join(', ')}`]
      : []),
    ...(sub?.guestCount ? [`• Expected guests: ${sub.guestCount}`] : []),
    `• Agreed total: ${formatMoney(vendor.agreedFee, col.currency)} | Advance paid: ${formatMoney(vendor.advancePaid, col.currency)}${vendor.utrReference ? ` (Ref: ${vendor.utrReference})` : ''} | ${over > 0 ? `Overpaid by: ${formatMoney(over, col.currency)}` : `Balance: ${formatMoney(balance, col.currency)}`}`,
    ...(vendor.deliverables ? [`• Scope included: ${vendor.deliverables}`] : []),
    ...(vendor.clauseSummary ? [`• Key terms: ${vendor.clauseSummary}`] : []),
    ...(sub?.coordinatorName || col.primaryContactName
      ? [
          `• Event point of contact: ${sub?.coordinatorName || col.primaryContactName}${
            sub?.coordinatorPhone || col.primaryContactPhone
              ? ` (${sub?.coordinatorPhone || col.primaryContactPhone})`
              : ''
          }`,
        ]
      : []),
    `Please reply "Confirmed" if all details above match what we agreed. Thank you!`,
  ];
  const message = lines.join('\n');
  const digits = sanitizePhoneDigits(vendor.whatsappNumber || vendor.contactPhone);
  const base = digits.length >= 10 ? `https://wa.me/${digits}` : 'https://wa.me/';
  return {
    message,
    waHref: `${base}?text=${encodeURIComponent(message)}`,
  };
}

export function buildScopeFromEventVendor(col: EventCollection, vendor: EventVendor): Scope {
  const sub = col.subEvents.find((s) => s.id === vendor.subEventId);
  const {fee, paid: adv, balance, over} = vendorMoney(vendor, col.currency);

  const delivLines = (vendor.deliverables || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: Item[] =
    delivLines.length > 0
      ? delivLines.map((line, i) => ({
          id: `ev_i_${i + 1}`,
          title: line.slice(0, 140),
          qty: 1,
          unit: '',
          price: null,
          acceptance: i === 0 && vendor.clauseSummary ? vendor.clauseSummary.slice(0, 160) : '',
        }))
      : [
          {
            id: 'ev_i_1',
            title: `${VENDOR_CATEGORY_META[vendor.category]?.label ?? vendor.category} for ${sub?.title ?? col.title}`,
            qty: 1,
            unit: 'event',
            price: null,
            acceptance: vendor.clauseSummary.slice(0, 160),
          },
        ];

  const contactBits = [
    vendor.contactPerson ? `Contact: ${vendor.contactPerson}` : '',
    vendor.contactPhone ? `Phone: ${vendor.contactPhone}` : '',
    vendor.contactEmail ? `Email: ${vendor.contactEmail}` : '',
    sub?.venueName ? `Venue: ${[sub.venueName, sub.venueAddress].filter(Boolean).join(', ')}` : '',
    sub?.guestCount ? `Guests: ${sub.guestCount}` : '',
    vendor.utrReference ? `Advance UTR/Ref: ${vendor.utrReference}` : '',
    sub?.coordinatorName
      ? `Host coordinator: ${sub.coordinatorName}${sub.coordinatorPhone ? ` (${sub.coordinatorPhone})` : ''}`
      : '',
  ].filter(Boolean);

  return {
    ...blank,
    title: `${col.title}${sub ? ` — ${sub.title}` : ''} (${VENDOR_CATEGORY_META[vendor.category]?.label ?? vendor.category})`.slice(
      0,
      160,
    ),
    client: vendor.vendorName.slice(0, 120),
    deliverables: items.map(itemLine).join('\n'),
    items,
    fee,
    currency: col.currency,
    revisions: 2,
    due: /^\d{4}-\d{2}-\d{2}$/.test(sub?.eventDate || vendor.paymentDueDate)
      ? sub?.eventDate || vendor.paymentDueDate
      : '',
    // MON-05: the host pays the vendor. An advance already paid is stated as paid; it is never turned
    // into a deposit, which would ask for the same money again (and ask the vendor for it).
    payer: 'sender' as const,
    payment_terms:
      adv > 0
        ? `Advance paid: ${formatMoney(adv, col.currency)}${vendor.utrReference ? ` (${vendor.utrReference})` : ''}. ${over > 0 ? `This is ${formatMoney(over, col.currency)} more than the agreed fee, to be returned or set against extras agreed in writing.` : balance > 0 ? `Balance ${formatMoney(balance, col.currency)} payable upon satisfactory completion.` : 'Nothing more is payable.'}`
        : 'Payment released in agreed milestones upon written confirmation.',
    exclusions:
      'Any extra hours, additional guests beyond agreed buffer, or out-of-scope add-ons require prior written host approval via change order.',
    notes: [vendor.clauseSummary, ...contactBits].filter(Boolean).join('\n'),
  };
}

export function summarizeCollectionForAI(col: EventCollection): string {
  const totals = computeCollectionTotals(col);
  const subsText = col.subEvents
    .map(
      (s, i) =>
        `${i + 1}. ${s.title} (${s.eventDate || 'date TBD'} ${s.timeSlot || ''}, Venue: ${s.venueName || 'TBD'}, Guests: ${s.guestCount}, Coordinator: ${s.coordinatorName || 'TBD'}, Status: ${s.status})`,
    )
    .join('\n');
  const vendorsText = col.vendors
    .map((v) => {
      const subName = col.subEvents.find((s) => s.id === v.subEventId)?.title ?? 'All sub-events';
      return `- ${v.vendorName} [${v.category}] for ${subName}: Fee ${formatMoney(v.agreedFee, col.currency)}, Advance ${formatMoney(v.advancePaid, col.currency)}, Status: ${v.agreementStatus}, Contact: ${v.contactPerson || '—'}, Terms: ${v.clauseSummary || 'none yet'}`;
    })
    .join('\n');

  return [
    `Active Event Collection: "${col.title}" (${col.kind}, City: ${col.city || 'unspecified'}, Jurisdiction: ${col.jurisdiction}, Currency: ${col.currency})`,
    `Totals: Budget ${formatMoney(totals.totalBudget, col.currency)}, Advance Paid ${formatMoney(totals.totalAdvancePaid, col.currency)}, Balance Due ${formatMoney(totals.totalBalanceDue, col.currency)}, ${totals.confirmedCount}/${totals.vendorCount} vendors confirmed.`,
    `Sub-events:\n${subsText || '(none yet)'}`,
    `Vendors:\n${vendorsText || '(none yet)'}`,
  ].join('\n');
}

export const subEventPayloadSchema = z.object({
  id: z.string().min(1).max(64),
  collectionId: z.string().max(64).optional().default(''),
  sortOrder: z.number().int().min(0).max(500).optional().default(0),
  title: z.string().trim().min(1).max(160),
  eventDate: z.string().max(40).optional().default(''),
  timeSlot: z.string().max(80).optional().default(''),
  venueName: z.string().max(160).optional().default(''),
  venueAddress: z.string().max(240).optional().default(''),
  guestCount: z.number().int().min(0).max(100000).optional().default(0),
  coordinatorName: z.string().max(120).optional().default(''),
  coordinatorPhone: z.string().max(40).optional().default(''),
  status: z.enum(['planning', 'locked', 'confirmed', 'completed']).optional().default('planning'),
  notes: z.string().max(1200).optional().default(''),
});

export const eventVendorPayloadSchema = z.object({
  id: z.string().min(1).max(64),
  collectionId: z.string().max(64).optional().default(''),
  subEventId: z.string().max(64).nullable().optional().default(null),
  category: z
    .enum([
      'catering',
      'venue',
      'photography',
      'decor',
      'makeup',
      'music-dj',
      'transport',
      'priest-officiant',
      'contractor',
      'landlord',
      'other',
    ])
    .optional()
    .default('catering'),
  vendorName: z.string().trim().min(1).max(160),
  contactPerson: z.string().max(120).optional().default(''),
  contactPhone: z.string().max(40).optional().default(''),
  contactEmail: z.string().max(160).optional().default(''),
  whatsappNumber: z.string().max(40).optional().default(''),
  agreedFee: z.number().min(0).max(100000000000).optional().default(0),
  advancePaid: z.number().min(0).max(100000000000).optional().default(0),
  paymentDueDate: z.string().max(40).optional().default(''),
  utrReference: z.string().max(80).optional().default(''),
  agreementStatus: z.enum(['draft', 'whatsapp-sent', 'confirmed', 'disputed']).optional().default('draft'),
  clauseSummary: z.string().max(1200).optional().default(''),
  deliverables: z.string().max(2000).optional().default(''),
  projectId: z.string().max(80).nullable().optional(),
});

export const eventCollectionPayloadSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z
    .enum(['marriage', 'intimate-wedding', 'home-renovation', 'apartment-move', 'custom'])
    .optional()
    .default('marriage'),
  title: z.string().trim().min(1).max(160),
  jurisdiction: z.string().max(20).optional().default('IN-KA'),
  currency: z.enum(currencyCodes).optional().default('INR'),
  startDate: z.string().max(40).optional().default(''),
  endDate: z.string().max(40).optional().default(''),
  city: z.string().max(120).optional().default(''),
  primaryContactName: z.string().max(120).optional().default(''),
  primaryContactPhone: z.string().max(40).optional().default(''),
  notes: z.string().max(2000).optional().default(''),
  subEvents: z.array(subEventPayloadSchema).max(40).optional().default([]),
  vendors: z.array(eventVendorPayloadSchema).max(120).optional().default([]),
});

export const LOCAL_EVENTS_STORAGE_KEY = 'termslock:event-collections:v1';
