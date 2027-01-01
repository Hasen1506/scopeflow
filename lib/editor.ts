// Pure helpers for the scope editor (unit-tested in tests/unit.mjs).
import {itemLine, itemsOf, type Item, type Scope} from './scope';
import {formatMoney} from './currency';
import {exactUnitPrice, itemsTotal, lineTotal} from './money';

/** Number inputs: keep NaN (empty field) as-is, otherwise clamp into [min, max]. */
export function clampNumber(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return value;
  return Math.min(max, Math.max(min, value));
}

/** Deliverable quantity typed into the Qty field (UX-C37): a whole number in [1, 10000], or null while the field
 *  is empty or not a number, so the editor can let the user clear it and type a new value without it snapping to 1. */
export const QTY_MAX = 10000;
export function parseQty(raw: string): number | null {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(QTY_MAX, Math.max(1, Math.round(n)));
}

/** Inline validation messages for the fee and revision rounds (BUG-1, BUG-2). */
export function numberProblems(draft: Pick<Scope, 'fee' | 'revisions'>) {
  const problems: {fee?: string; revisions?: string} = {};
  if (!Number.isFinite(draft.fee)) problems.fee = 'Enter a fee of 0 or more.';
  else if (draft.fee < 0) problems.fee = 'The fee cannot be negative.';
  if (!Number.isFinite(draft.revisions)) problems.revisions = 'Enter 0 or more revision rounds.';
  else if (draft.revisions < 0 || !Number.isInteger(draft.revisions)) problems.revisions = 'Use a whole number of 0 or more.';
  return problems;
}

/** Why the primary save button is disabled, shown next to it (BUG-13). Null when it is enabled. */
export function saveBlockReason(state: {busy: boolean; signedIn: boolean; loading?: boolean; editingSaved: boolean; changed: boolean}) {
  if (state.busy) return null;
  if (state.loading) return 'Checking your sign-in…';
  if (!state.signedIn) return 'Sign in to save this scope and create its review link. Your draft is kept in this tab until you do.';
  if (state.editingSaved && !state.changed) return 'No changes yet. Edit the scope to save a new version.';
  return null;
}

// Unsaved drafts survive reloads, cold starts and accidental resets (BUG-14). Every draft belongs to one
// account: a signed-in owner's draft is kept in localStorage under that account's key, a signed-out
// visitor's only in sessionStorage (this tab), and signing out removes both. Version 1 drafts carried no
// owner, so a draft typed by one account was restored for the next account that signed in on the same
// browser; they are never restored.
export const DRAFT_PREFIX = 'scopeflow:draft';
export const LEGACY_DRAFT_KEY = DRAFT_PREFIX + ':v1';
const MAX_AGE = 14 * 86400_000;
/** Storage key for an account's draft; `null` is the signed-out visitor (sessionStorage). */
export function draftKey(account: string | null) {
  return `${DRAFT_PREFIX}:v2:${account ?? 'anon'}`;
}
export function serializeDraft(draft: Scope, now = Date.now(), account: string | null = null) {
  return JSON.stringify({v: 2, account, saved_at: now, draft});
}
type DraftStore = Pick<Storage, 'length' | 'key' | 'removeItem'>;
/** Removes stored drafts: all of them, or every account's except `keep` (and the signed-out draft). */
export function clearDrafts(storage: DraftStore, keep?: string) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k?.startsWith(DRAFT_PREFIX)) keys.push(k); }
  for (const k of keys) if (keep === undefined || (k !== draftKey(keep) && k !== draftKey(null))) storage.removeItem(k);
}
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const validItem = (x: unknown) => isRecord(x) && typeof x.id === 'string' && typeof x.title === 'string';
const validInput = (x: unknown) => isRecord(x) && typeof x.id === 'string' && typeof x.title === 'string';
function normalizeItem(i: Record<string, unknown>) {
  return {id: i.id as string, title: i.title as string, qty: typeof i.qty === 'number' && Number.isFinite(i.qty) ? i.qty : 1, unit: typeof i.unit === 'string' ? i.unit : '', price: typeof i.price === 'number' && Number.isFinite(i.price) ? i.price : null, ...(typeof i.unit_price === 'number' && Number.isFinite(i.unit_price) ? {unit_price: i.unit_price} : {}), acceptance: typeof i.acceptance === 'string' ? i.acceptance : ''};
}
/** A draft as the editor can render it, or null when it is not a scope draft. Malformed list rows are
 *  dropped instead of crashing the editor (drafts from older builds, edited by hand, or sent to the API). */
export function normalizeDraft(d: unknown): Scope | null {
  if (!isRecord(d) || typeof d.title !== 'string' || typeof d.client !== 'string' || typeof d.deliverables !== 'string' || typeof d.exclusions !== 'string' || typeof d.notes !== 'string' || typeof d.due !== 'string' || typeof d.currency !== 'string') return null;
  return {
    ...d,
    fee: typeof d.fee === 'number' && Number.isFinite(d.fee) ? d.fee : 0,
    revisions: typeof d.revisions === 'number' && Number.isFinite(d.revisions) ? d.revisions : 0,
    items: Array.isArray(d.items) ? d.items.filter(validItem).map(normalizeItem) : [],
    client_inputs: Array.isArray(d.client_inputs) ? d.client_inputs.filter(validInput).map((c: {id: string; title: string; due?: unknown}) => ({id: c.id, title: c.title, due: typeof c.due === 'string' ? c.due : ''})) : [],
  } as unknown as Scope;
}
/** The stored draft when it belongs to `account` (null: signed out), is recent and well formed. */
export function restoreDraft(raw: string | null, now = Date.now(), account: string | null = null): Scope | null {
  if (!raw || raw.length > 200_000) return null;
  try {
    const value = JSON.parse(raw);
    if (value?.v !== 2 || (value.account ?? null) !== account || typeof value.saved_at !== 'number' || now - value.saved_at > MAX_AGE) return null;
    return normalizeDraft(value.draft);
  } catch {
    return null;
  }
}
/** The example in the languages it was shown in here: untouched, it is as little worth keeping as the English one. */
const examples: Scope[] = [];
/** The example agreement with our words in the reader's language. */
export function sayExample(example: Scope, say: (text: string) => string): Scope {
  const items = itemsOf(example).map(i => ({...i, title: say(i.title), unit: i.unit && say(i.unit), acceptance: i.acceptance && say(i.acceptance)}));
  const said = {...example, title: say(example.title), client: say(example.client), deliverables: items.map(itemLine).join('\n'), items, client_inputs: example.client_inputs?.map(c => ({...c, title: say(c.title)})), exclusions: say(example.exclusions), notes: say(example.notes)};
  if (!examples.some(x => x.title === said.title)) examples.push(said);
  return said;
}
/** Is this draft worth keeping (i.e. not the untouched example or an empty form)? */
export function meaningfulDraft(draft: Scope, sample: Scope, ...blanks: Scope[]) {
  // Which side the writer is on, and no rounds of changes, are how the new look starts an empty page: not something typed.
  const {payer: _side, ...rest} = draft, same = (b: Scope) => JSON.stringify({...rest, revisions: draft.revisions || b.revisions}) === JSON.stringify(b);
  return !same(sample) && JSON.stringify(draft) !== JSON.stringify(sample) && !blanks.some(same) && !examples.some(same);
}
/** Browser only: forget every stored draft (sign-out, account deletion, switching account). */
export function forgetDrafts() {
  for (const get of [() => localStorage, () => sessionStorage]) {
    try { clearDrafts(get()); } catch { /* storage unavailable */ }
  }
}
/** The scope fields an unsaved draft may carry (scopeSchema's keys; a unit test keeps them in step). */
// Phase 0 (contracts commit): the optional fields client_country … language added to scopeSchema.
export const DRAFT_FIELDS = ['title', 'client', 'deliverables', 'items', 'client_inputs', 'exclusions', 'fee', 'currency', 'revisions', 'due', 'notes', 'tax_label', 'tax_pct', 'deposit_pct', 'payment_terms', 'milestones', 'fx', 'revision_bank', 'client_country', 'engagement', 'retainer', 'tds', 'msmed', 'language', 'payer'] as const;
/** A draft sent to the server, reduced to the editor's fields; null when it is not a scope draft. */
export function draftForStorage(input: unknown): Scope | null {
  const draft = normalizeDraft(input) as Record<string, unknown> | null;
  if (!draft) return null;
  const kept: Record<string, unknown> = {};
  for (const k of DRAFT_FIELDS) if (draft[k] !== undefined) kept[k] = draft[k];
  return kept as unknown as Scope;
}

// ---- WS-09 LT-06 / LT-07: field-level validation messages ---------------------------------------
/** Largest fee or item price the scope schema accepts (lib/scope.ts). */
export const MAX_AMOUNT = 10_000_000_000;
/** "₹10,00,00,00,000" for INR, "$10,000,000,000" for USD: the amount cap in the scope's currency, no decimals. */
export function maxAmountLabel(currency: string) {
  return formatMoney(MAX_AMOUNT, currency).replace(/[.,]0+(?=\D*$)/, '');
}
/** Inline problem for an item price or fee as typed: never coerced, just explained (LT-07). */
export function amountProblem(value: number | null | undefined, currency: string, what = 'Price') {
  if (value == null || Number.isNaN(value)) return null;
  if (value === Infinity) return `Max ${maxAmountLabel(currency)}`; // R5-04: "1e400" parses to Infinity
  if (!Number.isFinite(value)) return `${what} must be a number.`;
  if (value < 0) return `${what} can't be negative`;
  if (value > MAX_AMOUNT) return `Max ${maxAmountLabel(currency)}`;
  return null;
}
/** Editor labels for the scope fields a validation message can point at. */
export const FIELD_LABELS: Record<string, string> = {
  title: 'Project name', client: 'Client', deliverables: 'Deliverables', items: 'Deliverables', client_inputs: 'Client inputs',
  exclusions: 'Outside this scope', fee: 'Project fee', currency: 'Currency', revisions: 'Revision rounds', due: 'Target delivery',
  notes: 'Working terms', tax_label: 'Tax name', tax_pct: 'Tax (%)', deposit_pct: 'Deposit (%)', payment_terms: 'Payment terms',
  milestones: 'Payment schedule', fx: 'Exchange rate', revision_bank: 'Revision bank',
};
/** The subset of a zod issue the editor reads (zod 3 and 4 shapes). */
export type FieldIssue = {path: (string | number)[]; code?: string; message: string; minimum?: number | bigint; maximum?: number | bigint; type?: string; origin?: string};
/** The editor field an issue belongs to: `items.2.title` is shown under Deliverables. */
export function issueField(issue: Pick<FieldIssue, 'path'>) {
  const top = String(issue.path[0] ?? '');
  return top === 'items' ? 'deliverables' : top;
}
/** A human sentence for one schema issue, never a raw key (LT-06). */
export function humanIssue(issue: FieldIssue): string {
  const kind = issue.type ?? issue.origin;
  const min = issue.minimum === undefined ? undefined : Number(issue.minimum);
  const max = issue.maximum === undefined ? undefined : Number(issue.maximum);
  let text: string;
  if (issue.code === 'too_small' && kind === 'string') text = min && min > 1 ? `Use at least ${min} characters` : 'This can’t be empty';
  else if (issue.code === 'too_big' && kind === 'string') text = `Use at most ${max} characters`;
  else if (issue.code === 'too_small' && kind === 'number') text = min === 0 ? 'Can’t be negative' : `Use ${min} or more`;
  else if (issue.code === 'too_big' && kind === 'number') text = `Use ${max?.toLocaleString('en-US')} or less`;
  else if (issue.code === 'too_small' && kind === 'array') text = `Add at least ${min}`;
  else if (issue.code === 'too_big' && kind === 'array') text = `Use at most ${max}`;
  else if (issue.code === 'invalid_type' && /number|nan/i.test(issue.message)) text = 'Enter a number';
  else if (issue.code === 'invalid_type' || issue.code === 'invalid_enum_value' || issue.code === 'invalid_value') text = 'Choose a valid value';
  else text = issue.message;
  if (issue.path[0] === 'items' && typeof issue.path[1] === 'number') {
    const sub = String(issue.path[2] ?? '');
    const what = sub === 'title' ? 'name' : sub === 'qty' ? 'quantity' : sub === 'unit_price' ? 'price each' : sub; // R5: the field reads "Price each"
    return `Deliverable ${issue.path[1] + 1}${what ? ' ' + what : ''}: ${text.charAt(0).toLowerCase() + text.slice(1)}`;
  }
  return text;
}
/** Field → first human message, from zod issues or a server `{fields}` answer (WS-10 errors). */
export function fieldErrors(issues: FieldIssue[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) { const f = issueField(issue); if (f && !out[f]) out[f] = humanIssue(issue); }
  return out;
}
export const VALIDATION_BANNER = 'Check the highlighted fields: ';
/** The banner above the save bar: names the fields by their labels. */
export function validationBanner(fields: Record<string, string>, problem?: string | null) {
  const names = [...new Set(Object.keys(fields).map(f => FIELD_LABELS[f] ?? f))];
  // B-2: a cross-field problem (deposit vs payment schedule) is named, not just the field.
  return VALIDATION_BANNER + names.join(', ') + '.' + (problem ? ' ' + problem : '');
}

/** UX-C40: the brand colour field, checked as it is typed with the server's own rule (empty means "not set"). */
export function hexColorProblem(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  return /^#[0-9a-fA-F]{6}$/.test(v) ? null : 'Use a six-digit hex colour such as #1f6feb, or leave it empty.';
}

/**
 * Visual re-audit #6: the save banner after the owner fixes a deposit/schedule conflict (e.g. "Clear deposit").
 * When the banner carries `problem` and that problem is gone, the problem sentence is dropped, and so is the
 * Payment schedule name it brought in; when nothing else is listed, the banner goes (null). Otherwise unchanged.
 */
export function bannerAfterFix(error: string, problem: string, stillThere: boolean): string | null {
  if (!error || stillThere || !error.startsWith(VALIDATION_BANNER) || !error.endsWith(' ' + problem)) return error;
  const head = error.slice(VALIDATION_BANNER.length, error.length - problem.length - 1).replace(/\.$/, '');
  const names = head.split(', ').filter(n => n && n !== FIELD_LABELS.milestones);
  return names.length ? VALIDATION_BANNER + names.join(', ') + '.' : null;
}

// R4-02: an item is priced either by its line total (`price`) or per unit (`unit_price`, line = qty × unit_price).
// Setting one clears the other, so what the owner types is always what the client page, PDF and totals use.
type Priced = Pick<Item, 'qty' | 'price' | 'unit_price'>;
/** The item priced by its line total (`price`); any unit price is removed. */
export function withLinePrice<T extends Priced>(item: T, price: number | null): T {
  const {unit_price: _unit, ...rest} = item;
  return {...rest, price} as T;
}
/** The item priced per unit; `price` is cleared (null), and an empty field leaves it unpriced. */
export function withUnitPrice<T extends Priced>(item: T, unit: number | null): T {
  const {unit_price: _unit, ...rest} = item;
  return (unit == null ? {...rest, price: null} : {...rest, price: null, unit_price: unit}) as T;
}
/** Switch to per-unit pricing without changing the line total; null when the total does not divide exactly by qty. */
export function toPerUnit<T extends Priced>(item: T, currency: string): T | null {
  if (item.unit_price != null) return item;
  if (item.price == null) return withUnitPrice(item, null);
  const unit = exactUnitPrice(item, currency);
  return unit == null ? null : withUnitPrice(item, unit);
}
/** Switch to a line total, keeping the money the client sees (qty × unit_price). */
export function toLineTotal<T extends Priced>(item: T, currency: string): T {
  let line: number | null = null;
  try { line = lineTotal(item, currency); } catch { /* too large to compute: left unpriced */ }
  return withLinePrice(item, line);
}
/**
 * R4-03: a drafted change order with a suggested price per unit on each unpriced new item (`unit` by item id), going
 * in as unit_price because a change-order item's `price` is its line total; fee_delta, when not set, becomes the sum of
 * the line totals. So 3 × ₹1,000 proposes ₹3,000 and the agreement shows ₹3,000 for that deliverable.
 */
export function priceCoItems<I extends Priced & {id: string}, C extends {add_items?: I[]; fee_delta?: number}>(co: C, unit: ReadonlyMap<string, number>, currency: string): C {
  const add = (co.add_items ?? []).map(i => (typeof i.price === 'number' || i.unit_price != null || !unit.has(i.id) ? i : withUnitPrice(i, unit.get(i.id)!)));
  const fee = itemsTotal(add, currency).total;
  return {...co, add_items: add, ...(!co.fee_delta && fee ? {fee_delta: fee} : {})};
}
/**
 * R4-05/R4-06: what a template keeps from the draft it replaces: the typed project name, client and client email,
 * for a new (unsaved) draft that is not the example. The chip row and "Use template" (/?template=) both use it.
 */
export function templateKeep(s: {active: boolean; isSample: boolean; draft: Pick<Scope, 'title' | 'client'>; clientEmail: string}): {title?: string; client?: string; email?: string} {
  const keep: {title?: string; client?: string; email?: string} = {};
  if (s.active || s.isSample) return keep;
  if (s.draft.title.trim()) keep.title = s.draft.title;
  if (s.draft.client.trim()) keep.client = s.draft.client;
  if (s.clientEmail.trim()) keep.email = s.clientEmail;
  return keep;
}

/**
 * R5-05: the client email of an unsaved draft lives outside the scope content, so it is kept beside the draft in this
 * tab (sessionStorage) for the same account. Going to /templates and back with "Use template" (a page load) then keeps
 * it, like the typed name and client. An empty email removes the entry; sign-out clears it with the drafts (same prefix).
 */
export const DRAFT_EMAIL_KEY = DRAFT_PREFIX + ':email';
type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function writeDraftEmail(store: () => KV, account: string | null, email: string, now = Date.now()) {
  try {
    if (!email.trim() || email.length > 320) store().removeItem(DRAFT_EMAIL_KEY);
    else store().setItem(DRAFT_EMAIL_KEY, JSON.stringify({account, saved_at: now, email}));
  } catch { /* storage unavailable: kept for this page only */ }
}
export function readDraftEmail(store: () => KV, account: string | null, now = Date.now()): string {
  try {
    const v = JSON.parse(store().getItem(DRAFT_EMAIL_KEY) ?? 'null');
    if (!isRecord(v) || (v.account ?? null) !== account || typeof v.email !== 'string' || typeof v.saved_at !== 'number' || now - v.saved_at > MAX_AGE) return '';
    return v.email.slice(0, 320);
  } catch { return ''; }
}

export type ScopeFieldKind = 'rental' | 'event' | 'renovation' | 'project';
export type ScopeFieldCopy = {
  kind: ScopeFieldKind;
  verticalLabel: string;
  title: string;
  titleHint: string;
  counterparty: string;
  counterpartyHint: string;
  email: string;
  emailPlaceholder: string;
  emailHint: string;
  fee: string;
  revisions: string;
  due: string;
  exclusions: string;
  notes: string;
  deliverablePlaceholder: string;
  unitPlaceholder: string;
  acceptancePlaceholder: string;
  clientInputPlaceholder: string;
  exclusionsPlaceholder: string;
  notesPlaceholder: string;
  defaultAcceptance: string;
  defaultClientInput: string;
  defaultExclusions: string;
  defaultPaymentTerms: string;
};

const RENTAL_RE = /\b(apartment|flat\b|move[\s-]?in|security deposit|landlord|tenant|lease|rental|pg\b|hostel|rent deposit)\b/i;
const EVENT_RE = /\b(wedding|marriage|catering|mehendi|haldi|sangeet|reception|mandap|banquet|baraat|per[\s-]?plate|bridal|photographer|photography|videography|decor|florals|venue)\b/i;
const RENOVATION_RE = /\b(renovation|interiors?|modular kitchen|wardrobes?|contractor|boq\b|civil work|plumbing|false ceiling|snag)\b/i;

type VerticalHints = Pick<
  ScopeFieldCopy,
  | 'verticalLabel'
  | 'deliverablePlaceholder'
  | 'unitPlaceholder'
  | 'acceptancePlaceholder'
  | 'clientInputPlaceholder'
  | 'exclusionsPlaceholder'
  | 'notesPlaceholder'
  | 'defaultAcceptance'
  | 'defaultClientInput'
  | 'defaultExclusions'
  | 'defaultPaymentTerms'
>;

function detectVerticalHints(corpus: string, kind: ScopeFieldKind): VerticalHints {
  if (/\b(catering|per[\s-]?plate|buffet|banquet|sadhya|reception dinner|menu)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Wedding & Catering',
      deliverablePlaceholder: 'e.g. Reception veg dinner buffet for 250 guests',
      unitPlaceholder: 'plates, counters…',
      acceptancePlaceholder: 'e.g. Buffet ready 45 mins before event; extra plates billed at agreed per-plate rate',
      clientInputPlaceholder: 'e.g. Final confirmed guest count (72 hours before event)',
      exclusionsPlaceholder: 'e.g. Hall electricity, valet parking, outside bartending',
      notesPlaceholder: 'e.g. +10% buffer at same rate; setup complete 45 mins prior; tiered cancellation refund',
      defaultAcceptance: 'Buffet and live counters ready 45 minutes before start time; extra plates capped at the agreed per-plate rate.',
      defaultClientInput: 'Final headcount and menu lock (72 hours before event)',
      defaultExclusions: 'Venue electricity, generator fuel, outside beverages, and unapproved last-minute counters.',
      defaultPaymentTerms: '25% booking advance, 50% 3 days before event, 25% after service completion',
    };
  }
  if (/\b(photography|videography|candid|cinematograph|pre[\s-]?wedding|album|drone|reel)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Photo & Video',
      deliverablePlaceholder: 'e.g. Candid photography & 4K highlight film',
      unitPlaceholder: 'hours, albums, reels…',
      acceptancePlaceholder: 'e.g. Full edited gallery + drive link delivered within 30 days; raw backups retained',
      clientInputPlaceholder: 'e.g. Shot list, family VIP names, and venue entry passes',
      exclusionsPlaceholder: 'e.g. Outstation travel/stay, extra print albums, drone permits',
      notesPlaceholder: 'e.g. Overtime capped at ₹4,000/hr; backup camera on site; 30-day delivery timeline',
      defaultAcceptance: 'High-res edited photos and video delivered via cloud link within 30 days with backup drive copy.',
      defaultClientInput: 'Event schedule, VIP shot list, and venue access passes',
      defaultExclusions: 'Outstation travel/stay, extra physical albums, and overtime beyond agreed hours unless approved in writing.',
      defaultPaymentTerms: '30% booking advance, 40% on event day, 30% on final edited delivery',
    };
  }
  if (kind === 'event' || /\b(decor|mandap|florals|sangeet|haldi|mehendi|dj\b|sound|venue|bridal|makeup)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Event & Wedding Vendor',
      deliverablePlaceholder: 'e.g. Mandap floral stage, entrance arch & warm lighting',
      unitPlaceholder: 'setups, hours, looks…',
      acceptancePlaceholder: 'e.g. Setup matches approved moodboard & completed 2 hours before ceremony start',
      clientInputPlaceholder: 'e.g. Venue layout dimensions, load-in window & power access',
      exclusionsPlaceholder: 'e.g. Venue corkage/royalty fees, generator diesel, unapproved last-minute add-ons',
      notesPlaceholder: 'e.g. Setup complete 2 hrs prior; overtime capped per hour; written approval for any add-on',
      defaultAcceptance: 'Setup matches approved moodboard and is ready for walkthrough 2 hours before guest arrival.',
      defaultClientInput: 'Approved moodboard, venue load-in pass, and electrical access',
      defaultExclusions: 'Venue royalty fees, generator fuel, and overtime beyond agreed event hours unless approved in writing.',
      defaultPaymentTerms: '30% booking advance, 50% on setup completion, 20% after event wrap-up',
    };
  }
  if (kind === 'rental') {
    return {
      verticalLabel: 'Rental & Deposit',
      deliverablePlaceholder: 'e.g. 2BHK flat handover with working AC, geyser & fixtures',
      unitPlaceholder: 'months, rooms, keys…',
      acceptancePlaceholder: 'e.g. Day-1 condition photos, meter readings & key count signed by both sides',
      clientInputPlaceholder: 'e.g. Signed move-in photo checklist & society NOC',
      exclusionsPlaceholder: 'e.g. No blanket 1-month painting deduction; normal wear & tear excluded from deductions',
      notesPlaceholder: 'e.g. Deposit refunded within 15 days of key handover; deductions only with itemized bills',
      defaultAcceptance: 'Handover completed with timestamped condition photos, electricity/water meter readings, and signed key count.',
      defaultClientInput: 'Day-1 condition photos, meter reading photo, and society move-in approval',
      defaultExclusions: 'Blanket painting fees and normal wear and tear are excluded from security deposit deductions.',
      defaultPaymentTerms: 'Full deposit refunded via bank transfer within 15 days of vacating and key handover',
    };
  }
  if (kind === 'renovation') {
    return {
      verticalLabel: 'Home Renovation & Interiors',
      deliverablePlaceholder: 'e.g. Modular kitchen with Century BWP ply & Hettich soft-close hardware',
      unitPlaceholder: 'sq.ft., units, rooms…',
      acceptancePlaceholder: 'e.g. Installed per agreed material brand list, zero alignment gaps, snag list cleared',
      clientInputPlaceholder: 'e.g. Society work permission, laminate selection & site keys',
      exclusionsPlaceholder: 'e.g. Civil structural changes, appliances, society debris penalties',
      notesPlaceholder: 'e.g. Exact brands locked; written variation approval before extra billing; 10% held until snag clearance',
      defaultAcceptance: 'Installed using exact agreed material brands and grades, with final walkthrough snag list cleared.',
      defaultClientInput: 'Final laminate/finish approvals and society work hours permission',
      defaultExclusions: 'Appliances, structural civil modifications, and extra works without prior written change order.',
      defaultPaymentTerms: '20% advance, 30% on material delivery, 40% on installation, 10% after snag handover',
    };
  }
  if (/\b(packer|mover|shifting|relocat|intercity|carton|household goods|cargo)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Packers & Movers',
      deliverablePlaceholder: 'e.g. Door-to-door packing, loading & insured transit of 2BHK goods',
      unitPlaceholder: 'cartons, loads, rooms…',
      acceptancePlaceholder: 'e.g. All listed cartons & appliances delivered intact to destination flat with zero post-load hike',
      clientInputPlaceholder: 'e.g. Signed inventory list & society lift booking at both ends',
      exclusionsPlaceholder: 'e.g. Cash/jewellery transit, AC uninstallation unless listed, toll receipts beyond agreed quote',
      notesPlaceholder: 'e.g. All-inclusive quote; no hidden floor/unloading hike after loading; transit insurance copy shared before dispatch',
      defaultAcceptance: 'All inventoried items unloaded intact inside destination flat with zero unapproved post-loading charges.',
      defaultClientInput: 'Final item inventory list and elevator/parking access at pickup and drop',
      defaultExclusions: 'Valuables/documents, uninventoried extra rooms, and waiting charges caused by missing society NOC.',
      defaultPaymentTerms: '20% on loading completion, 80% on safe unloading and inventory check at destination',
    };
  }
  if (/\b(used car|used bike|vehicle|chassis|rc transfer|challan|odometer|scooter)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Used Vehicle Sale',
      deliverablePlaceholder: 'e.g. Vehicle handover with original RC, 2 keys & Form 29/30 signed',
      unitPlaceholder: 'vehicle, keys, docs…',
      acceptancePlaceholder: 'e.g. Zero pending challans, original RC + insurance handed over & Form 29/30 submitted',
      clientInputPlaceholder: 'e.g. Buyer Aadhaar/PAN copy & RTO transfer acknowledgment',
      exclusionsPlaceholder: 'e.g. Future traffic challans after handover date, post-handover wear & tear',
      notesPlaceholder: 'e.g. Seller clears prior challans & hypothecation; RTO transfer filed within 14 days',
      defaultAcceptance: 'Vehicle, 2 keys, original RC, valid insurance, and signed Form 29/30 handed over with zero prior challans.',
      defaultClientInput: 'KYC documents for RTO transfer and delivery receipt signature',
      defaultExclusions: 'Post-handover mechanical wear and traffic fines incurred after exact handover timestamp.',
      defaultPaymentTerms: '10% token booking, 90% via bank transfer/NEFT upon physical handover and signed Form 29/30',
    };
  }
  if (/\b(loan|iou|repay|borrow|promissory|lender|borrower|instalment|emi)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Personal Loan & Repayment',
      deliverablePlaceholder: 'e.g. Principal transfer via bank NEFT/UPI with UTR reference',
      unitPlaceholder: 'instalments, months…',
      acceptancePlaceholder: 'e.g. Each repayment received via bank transfer with UTR receipt by agreed due date',
      clientInputPlaceholder: 'e.g. Verified bank account / UPI ID and repayment schedule sign-off',
      exclusionsPlaceholder: 'e.g. Informal cash handovers without written receipt; unagreed penalty interest',
      notesPlaceholder: 'e.g. All transfers via traceable bank/UPI only; 7-day grace window; early repayment allowed without penalty',
      defaultAcceptance: 'Principal and agreed instalments repaid via traceable bank transfer/UPI with UTR reference on or before due dates.',
      defaultClientInput: 'Bank/UPI transfer details and written confirmation of each repayment UTR',
      defaultExclusions: 'Unrecorded cash settlements and compounding penalty fees not explicitly listed.',
      defaultPaymentTerms: 'Repaid in agreed monthly instalments via bank transfer/UPI with zero prepayment penalty',
    };
  }
  if (/\b(dental|clinic|surgery|treatment|implant|aligner|orthodont|hospital|therapy|health)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Healthcare & Clinic Package',
      deliverablePlaceholder: 'e.g. Full treatment sessions, diagnostic scans & 2 follow-up visits',
      unitPlaceholder: 'sessions, sittings, scans…',
      acceptancePlaceholder: 'e.g. Treatment milestones completed as charted with itemized invoice & follow-up notes',
      clientInputPlaceholder: 'e.g. Prior medical history, lab reports & scheduled appointment attendance',
      exclusionsPlaceholder: 'e.g. External lab tests, prescription medicines, unscheduled emergency procedures',
      notesPlaceholder: 'e.g. All-inclusive package price; itemized bills provided; refund policy if treatment stops midway',
      defaultAcceptance: 'All listed clinical sittings and follow-ups completed with itemized receipt and post-care summary.',
      defaultClientInput: 'Relevant prior medical records and adherence to scheduled visit dates',
      defaultExclusions: 'External pharmacy medicines, unrelated procedures, and optional cosmetic add-ons.',
      defaultPaymentTerms: '40% at treatment start, 40% mid-course, 20% upon completion and itemized invoice',
    };
  }
  if (/\b(coaching|tuition|tutor|course|bootcamp|training|mentorship|batch|classes)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Coaching & Training',
      deliverablePlaceholder: 'e.g. 24 live 1-on-1 coaching sessions + practice tests & notes',
      unitPlaceholder: 'sessions, hours, modules…',
      acceptancePlaceholder: 'e.g. All scheduled classes delivered with recordings/notes; missed classes rescheduled with 24h notice',
      clientInputPlaceholder: 'e.g. Student availability slots & weekly practice assignments',
      exclusionsPlaceholder: 'e.g. Third-party exam registration fees, printed textbooks unless listed',
      notesPlaceholder: 'e.g. 24-hour reschedule rule; pro-rata refund policy within first 2 sessions',
      defaultAcceptance: 'All agreed live sessions and study materials delivered on schedule with 24-hour reschedule flexibility.',
      defaultClientInput: 'Weekly schedule availability and timely completion of practice exercises',
      defaultExclusions: 'External exam registration fees and extra 1-on-1 doubt sessions beyond the agreed pack.',
      defaultPaymentTerms: '50% upfront before first class, 50% at midpoint of the course',
    };
  }
  if (/\b(villa|homestay|tour|itinerary|travel|resort|trip|charter|cab package)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Travel & Group Stay',
      deliverablePlaceholder: 'e.g. 3-night private villa stay for 10 guests with breakfast',
      unitPlaceholder: 'nights, rooms, days…',
      acceptancePlaceholder: 'e.g. Clean rooms, working AC/Wi-Fi & listed amenities available at check-in with no surprise house fees',
      clientInputPlaceholder: 'e.g. Guest ID proofs and expected arrival/departure time',
      exclusionsPlaceholder: 'e.g. Extra unregistered guests, personal alcohol, accidental property damage',
      notesPlaceholder: 'e.g. Transparent check-in/out times; clear refund tiers if cancelled 7+ days ahead',
      defaultAcceptance: 'Property and listed amenities ready as photographed at check-in with zero surprise local surcharges.',
      defaultClientInput: 'Guest government ID copies and confirmed check-in time',
      defaultExclusions: 'Unregistered extra guests, personal meals not listed, and verified damage beyond normal use.',
      defaultPaymentTerms: '30% booking advance, 70% on check-in; full refund if cancelled 7+ days before arrival',
    };
  }
  if (/\b(nanny|caregiver|elder care|cook|driver|domestic|maid|househelp|au pair)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Domestic & Care',
      deliverablePlaceholder: 'e.g. Monthly home care / cooking shifts (Mon–Sat, 8 AM – 6 PM)',
      unitPlaceholder: 'months, shifts, hours…',
      acceptancePlaceholder: 'e.g. Agreed daily duties, paid weekly off & monthly salary paid by the 5th via bank/UPI',
      clientInputPlaceholder: 'e.g. Clear daily duty schedule, emergency contacts & paid leave calendar',
      exclusionsPlaceholder: 'e.g. Overnight duty unless agreed with overtime pay, outstation travel without allowance',
      notesPlaceholder: 'e.g. Fixed weekly off; overtime rate per extra hour; 15-day mutual notice period',
      defaultAcceptance: 'Agreed shift hours, core duties, weekly off, and monthly salary settlement followed by both sides.',
      defaultClientInput: 'Written daily routine, emergency contact numbers, and agreed leave dates',
      defaultExclusions: 'Overnight shifts, extra household chores outside agreed role, and unpaid festival-day work.',
      defaultPaymentTerms: 'Monthly salary paid by the 5th of every month via UPI/bank transfer; 15-day mutual notice',
    };
  }
  if (/\b(pet|dog|cat|boarding|kennel|grooming|vet)\b/i.test(corpus)) {
    return {
      verticalLabel: 'Pet Boarding & Care',
      deliverablePlaceholder: 'e.g. 5-day cage-free pet boarding with 2 daily walks & photo updates',
      unitPlaceholder: 'days, nights, sessions…',
      acceptancePlaceholder: 'e.g. Daily photo/video updates sent, agreed diet followed & pet returned healthy at pickup',
      clientInputPlaceholder: 'e.g. Vaccination record, food supply & emergency vet contact',
      exclusionsPlaceholder: 'e.g. Third-party vet bills for pre-existing illness (with owner pre-approval)',
      notesPlaceholder: 'e.g. Daily check-in videos; vet contacted immediately in emergency; no extra late-pickup fee within 2 hrs',
      defaultAcceptance: 'Daily photo/video check-ins shared, feeding instructions followed, and safe handover at pickup.',
      defaultClientInput: 'Vaccination card, regular pet food, and emergency vet phone number',
      defaultExclusions: 'Emergency veterinary bills (billed at actuals only with owner approval) and grooming add-ons.',
      defaultPaymentTerms: '50% on drop-off, 50% on pickup; pro-rata refund for early pickup with 24h notice',
    };
  }
  if (/\b(wholesale|supply|purchase order|po\b|cartons|batch|manufacturing|inventory|goods)\b/i.test(corpus)) {
    return {
      verticalLabel: 'B2B Supply & Wholesale',
      deliverablePlaceholder: 'e.g. Supply of 500 units per approved spec sheet & quality sample',
      unitPlaceholder: 'units, cartons, kg…',
      acceptancePlaceholder: 'e.g. Delivered matching approved sample, defect rate <2%, with GST invoice & packing slip',
      clientInputPlaceholder: 'e.g. Signed spec sheet, shipping address & GSTIN billing details',
      exclusionsPlaceholder: 'e.g. Uninsured buyer-arranged freight, custom packaging changes after production start',
      notesPlaceholder: 'e.g. 7-day inspection window for damaged units; MSMED/Net-15 invoice payment terms',
      defaultAcceptance: 'Goods match approved quality sample, pass 7-day receiving inspection, and include GST invoice.',
      defaultClientInput: 'Approved product sample, GSTIN details, and warehouse receiving window',
      defaultExclusions: 'Spec changes after manufacturing start and buyer-side warehouse demurrage.',
      defaultPaymentTerms: '30% with purchase order, 70% within 15 days of verified delivery and GST invoice',
    };
  }

  return {
    verticalLabel: 'Client Project',
    deliverablePlaceholder: 'e.g. Homepage design & responsive build',
    unitPlaceholder: 'pages, screens, hours…',
    acceptancePlaceholder: 'e.g. Approved in Figma/staging, source files delivered, zero blocker bugs',
    clientInputPlaceholder: 'e.g. Brand assets, final copy, and staging feedback within 3 business days',
    exclusionsPlaceholder: 'e.g. Hosting/domain renewals, ongoing maintenance, unapproved extra pages',
    notesPlaceholder: 'e.g. One revision round = one consolidated feedback list; extra work via written change order',
    defaultAcceptance: 'Reviewed and approved in writing by the client with all agreed source files/deliverables handed over.',
    defaultClientInput: 'Required copy, brand assets, and timely consolidated feedback',
    defaultExclusions: 'Ongoing maintenance, third-party hosting/licenses, and features not listed above.',
    defaultPaymentTerms: '50% upfront to start, 50% within 15 days of final delivery',
  };
}

function classifyScopeKind(draft: Pick<Scope, 'title' | 'notes' | 'exclusions' | 'deliverables' | 'items'>): ScopeFieldKind {
  const title = draft.title || '';
  // Strongest signal: explicit title keywords win over incidental words (like "booking deposit" in catering terms).
  if (EVENT_RE.test(title)) return 'event';
  if (RENOVATION_RE.test(title)) return 'renovation';
  if (RENTAL_RE.test(title)) return 'rental';

  const body = [
    draft.notes,
    draft.exclusions,
    draft.deliverables,
    ...(draft.items ?? []).map(i => i.title),
  ].join(' ');
  if (EVENT_RE.test(body)) return 'event';
  if (RENOVATION_RE.test(body)) return 'renovation';
  if (RENTAL_RE.test(body)) return 'rental';
  return 'project';
}

/** Context-aware editor wording so an apartment deposit, wedding booking, or home renovation never reads like a generic agency project. Pure, zero-API. */
export function scopeFieldCopy(draft: Pick<Scope, 'title' | 'notes' | 'exclusions' | 'deliverables' | 'items' | 'payer'>): ScopeFieldCopy {
  const kind = classifyScopeKind(draft);
  const corpus = [
    draft.title,
    draft.deliverables,
    draft.exclusions,
    draft.notes,
    ...(draft.items ?? []).map(i => i.title),
  ].join(' ');
  const hints = detectVerticalHints(corpus, kind);

  // The other side is a vendor, a contractor or a landlord only when the writer is the one paying them. The same words
  // in the title ("Diwali campaign", "Kitchen design") on a job the writer does make the other side a client.
  const pays = draft.payer === 'sender';
  if (pays && kind === 'rental') {
    return {
      kind: 'rental',
      ...hints,
      title: 'Property / Agreement name',
      titleHint: 'Name the flat, property, or deposit record (at least 3 characters).',
      counterparty: 'Landlord / Owner',
      counterpartyHint: 'Name the landlord, owner, or broker (at least 2 characters).',
      email: 'Landlord email',
      emailPlaceholder: 'landlord@example.com',
      emailHint: 'Private to you; used to email the landlord and send reminders.',
      fee: 'Security deposit / Agreed amount',
      revisions: 'Walkthrough / Edit rounds',
      due: 'Move-in / Handover date',
      exclusions: 'No-deduction / Excluded terms',
      notes: 'Deposit refund & handover terms',
    };
  }

  if (pays && kind === 'event') {
    return {
      kind: 'event',
      ...hints,
      title: 'Event / Vendor agreement',
      titleHint: 'Name the event and service (at least 3 characters).',
      counterparty: 'Vendor / Host',
      counterpartyHint: 'Name the vendor or event host (at least 2 characters).',
      email: 'Vendor email',
      emailPlaceholder: 'vendor@example.com',
      emailHint: 'Private to you; used to email the vendor and send reminders.',
      fee: 'Agreed vendor fee',
      revisions: 'Plan / Menu revision rounds',
      due: 'Event / Delivery date',
      exclusions: 'Outside this booking',
      notes: 'Booking, overtime & cancellation terms',
    };
  }

  if (pays && kind === 'renovation') {
    return {
      kind: 'renovation',
      ...hints,
      title: 'Renovation / Work order',
      titleHint: 'Name the property and work scope (at least 3 characters).',
      counterparty: 'Contractor / Firm',
      counterpartyHint: 'Name the contractor or interior firm (at least 2 characters).',
      email: 'Contractor email',
      emailPlaceholder: 'contractor@example.com',
      emailHint: 'Private to you; used to email the contractor and send reminders.',
      fee: 'Agreed contract value',
      revisions: 'Design / Plan revision rounds',
      due: 'Target handover date',
      exclusions: 'Excluded works & materials',
      notes: 'Material brands, snagging & stage terms',
    };
  }

  return {
    kind,
    ...hints,
    title: 'Project name',
    titleHint: 'Give the project a name of at least 3 characters.',
    counterparty: 'Client',
    counterpartyHint: 'Name the client (at least 2 characters).',
    email: 'Client email',
    emailPlaceholder: 'client@example.com',
    emailHint: 'Private to you; used to email your client and send reminders.',
    fee: 'Project fee',
    revisions: 'Revision rounds',
    due: 'Target delivery',
    exclusions: 'Outside this scope',
    notes: 'Working terms',
  };
}


