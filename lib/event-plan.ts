import {buildScopeFromEventVendor, COLLECTION_BLUEPRINTS, cleanLegacyPhantomGuests, vendorMoney, createCollectionFromBlueprint, LOCAL_EVENTS_STORAGE_KEY, type CollectionKind, type EventCollection, type EventVendor, type SubEvent, type VendorCategory} from './event-collections';
import {PLAN_STRINGS, type PlanStrings} from './i18n/plan-strings';
import {currencyList, currencyMark, formatMoney} from './currency';
import {fill} from './i18n/side-strings';
import type {JurisdictionId} from './legal-shield';
import {PLAN_ASK_KEY} from './event-link';
import {readPrivate, writePrivate} from './private-storage';
import {tidy} from './minor';
import {itemLine, type Scope} from './scope';

export const isDay = (v: string) => /^[12]\d{3}-\d\d-\d\d$/.test(v);
/** Days as they happen: dated ones first and in order, the rest in the order they were written. */
export const inOrder = (days: SubEvent[]) => [...days].sort((a, b) => (isDay(a.eventDate) ? a.eventDate : '9').localeCompare(isDay(b.eventDate) ? b.eventDate : '9') || a.sortOrder - b.sortOrder);

// Arabic is written out: its words are not here until an Arabic reader comes, but a plan made in it can be opened in any language.
const TO_BOOK = [...new Set([...Object.values(PLAN_STRINGS).map(p => p.toBook), 'للحجز'])].map(x => `(${x})`);
/** "Caterer (to book)" is a role, not a person: there is nobody yet to ask for a yes. */
export const notBooked = (v: Pick<EventVendor, 'vendorName'>) => TO_BOOK.some(x => v.vendorName.trim().endsWith(x));
export const roleOf = (v: Pick<EventVendor, 'vendorName'>) => TO_BOOK.reduce((n, x) => n.endsWith(x) ? n.slice(0, -x.length).trim() : n, v.vendorName.trim());

export function newPlan(kind: CollectionKind, o: {title: string; city: string; startDate: string; currency: string; rules: JurisdictionId}, p: PlanStrings): EventCollection {
  const c = createCollectionFromBlueprint(kind, {title: o.title, city: o.city, jurisdiction: o.rules}), words = p.kinds[kind], roles = COLLECTION_BLUEPRINTS.find(b => b.kind === kind)!.vendors;
  return {...c, currency: o.currency, startDate: o.startDate,
    subEvents: c.subEvents.map((d, i) => ({...d, title: words.days[i] ?? d.title, eventDate: i === 0 ? o.startDate : ''})),
    vendors: c.vendors.map((v, i) => ({...v, vendorName: `${words.people[i] ?? roles[i][2]} (${p.toBook})`}))};
}

/** The dates of the whole plan follow its days, so a moved day never leaves an old date at the top of the page. */
export function spanned(c: EventCollection): EventCollection {
  const dates = c.subEvents.map(d => d.eventDate).filter(isDay).sort();
  return dates.length ? {...c, startDate: dates[0], endDate: dates.length > 1 ? dates.at(-1)! : ''} : c;
}
/** The ways a currency is written beside a number: its code on either side ("AED 500", "500 eur"), its mark in front ("KSh500"). */
const CODES = currencyList.map(c => c.code.toLowerCase()).join('|');
const IN_FRONT = new RegExp(`^(rs|kr|${CODES}|${[...new Set(currencyList.map(c => currencyMark(c.code).toLowerCase().replace(/[^a-z]/g, '')))].filter(m => m && !/^(k|l|cr)$/.test(m)).join('|')})\\.?(?=[\\d.])`), BEHIND = new RegExp(`(\\d)(rs\\.?|${CODES})$`);
/** What someone types for money: "1,50,000", "₹25 000", "1.5 lakh", "1.500,50". Null when it is not a number. */
export function typedAmount(text: string): number | null {
  if (/[-–—]\s*[^\s\d]*\d/.test(text)) return null; // "12-15" is a range and "-500" is not a price; "500/-" is fine
  // UX-07: a sum, a share or two numbers ("10 + 5", "500 (50%)", "1/2", "10 5") must not be glued into one amount.
  if (/%|\d\s*[^\d.,\s'’a-z\u0900-\u0bff][^\d]*\d/i.test(text)) return null;
  const spaced = /\d[\d.,'’]*(?:\s+[\d.,'’]*\d[\d.,'’]*)+/.exec(text.trim())?.[0];
  if (spaced && !/^\d{1,3}(\s+\d{2,3})*\s+\d{3}([.,]\d*)?$/.test(spaced)) return null;
  let v = text.trim().toLowerCase().replace(/[^\d.,a-z\u0900-\u0bff]/g, '');
  if (!v) return 0;
  // UX-07: check dot-thousands ("Rp 500.000", "500.000 IDR", "500.000 VND", "500.000 CLP") before stripping trailing currency codes.
  if (/\d+\.\d{3}(?:idr|vnd|clp|pyg|krw|jpy|cop)$/.test(v)) return null;
  if (/^(?!rs|inr|usd|eur|gbp)[a-z][^\d]*\d+\.\d{3}(?:$|[a-z])/.test(v)) return null;
  v = v.replace(BEHIND, '$1');
  const many = /(lakhs?|lacs?|l|लाख|லட்சம்|crores?|cr|करोड़|கோடி|k|हज़ार|हजार|ஆயிரம்)$/.exec(v)?.[1] ?? '';
  v = v.slice(0, v.length - many.length).replace(IN_FRONT, '');
  if (/^[\d.]+,\d{1,2}$/.test(v)) v = v.replace(/\./g, '').replace(',', '.'); else v = v.replace(/,/g, '');
  if (!/^\d+(\.\d*)?$/.test(v)) return null;
  const by = !many ? 1 : /^(k|ह|ஆ)/.test(many) ? 1000 : /^(cr|क|கோ)/.test(many) ? 10_000_000 : 100_000;
  return Math.round(Number(v) * by * 1000) / 1000;
}

export type DayChange = {what: 'date' | 'time' | 'place' | 'guests'; from: string; to: string};
/** What the people paid for a day would need to hear. Filling in a blank is news too: they may not be free. */
export function dayChanges(a: SubEvent, b: SubEvent): DayChange[] {
  const n = (x: number) => x > 0 ? String(x) : '';
  return ([['date', a.eventDate, b.eventDate], ['time', a.timeSlot, b.timeSlot], ['place', a.venueName, b.venueName], ['guests', n(a.guestCount), n(b.guestCount)]] as const)
    .filter(([, from, to]) => from.trim() !== to.trim()).map(([what, from, to]) => ({what, from: from.trim(), to: to.trim()}));
}
/** The people a day touches: those booked for it, and those booked for all of it. */
export const touched = (c: EventCollection, day: string) => c.vendors.filter(v => (v.subEventId === day || v.subEventId === null) && !notBooked(v));

export const removeDay = (c: EventCollection, id: string): EventCollection => spanned({...c, subEvents: c.subEvents.filter(d => d.id !== id), vendors: c.vendors.map(v => v.subEventId === id ? {...v, subEventId: null} : v)});
export const putDay = (c: EventCollection, d: SubEvent): EventCollection => spanned({...c, subEvents: c.subEvents.some(x => x.id === d.id) ? c.subEvents.map(x => x.id === d.id ? d : x) : [...c.subEvents, {...d, sortOrder: c.subEvents.length}]});
/** The link to an agreement is the server's: a form opened before "Get a yes" must not undo it. */
export const putPerson = (c: EventCollection, v: EventVendor): EventCollection => ({...c, vendors: c.vendors.some(x => x.id === v.id) ? c.vendors.map(x => x.id === v.id ? {...v, projectId: x.projectId, agreementStatus: x.agreementStatus} : x) : [...c.vendors, v]});

// ---- One question to many people ---------------------------------------------------------------------
/** UX-04: the server takes 20 people per call, so everyone chosen is asked 20 at a time. One group never asks anyone twice. */
export const ASK_AT_ONCE = 20;
export async function askEveryone<A>(ids: string[], send: (part: string[]) => Promise<{asked: A[]}>, onSent?: (count: number) => void): Promise<A[]> {
  const out: A[] = [];
  for (let i = 0; i < ids.length; i += ASK_AT_ONCE) {
    const batch = (await send(ids.slice(i, i + ASK_AT_ONCE))).asked;
    out.push(...batch);
    if (batch.length) onSent?.(out.length);
  }
  return out;
}
/** UX-04: what the answers add up to, per currency: people agreed in another currency are not left out of the sum in silence. */
export function sumByCurrency(list: {currency: string; amount: number}[]): [string, number][] {
  const by = new Map<string, number>();
  for (const x of list) by.set(x.currency, tidy((by.get(x.currency) ?? 0) + x.amount));
  return [...by].filter(([, n]) => n !== 0);
}

// ---- Where a plan is kept: the account, or this browser before anyone signs in ----------------------
type Api = (path: string, options?: RequestInit) => Promise<unknown>;
const send = (method: string, body?: unknown): RequestInit => ({method, ...(body === undefined ? {} : {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})});
export const guestPlans = () => readPrivate<EventCollection>(LOCAL_EVENTS_STORAGE_KEY, null) ?? [];
export const keepGuestPlans = (all: EventCollection[]) => writePrivate(LOCAL_EVENTS_STORAGE_KEY, null, all);

export class PlanProblem extends Error { code: 'gone' | 'full'; constructor(code: 'gone' | 'full') { super(code); this.code = code; } }
export function planStore(account: string | null, api: Api) {
  const load = async () => (account ? ((await api('/api/events')) as {collections: EventCollection[]}).collections : guestPlans()).map(c => cleanLegacyPhantomGuests(c));
  const keep = (all: EventCollection[]) => { if (!keepGuestPlans(all)) throw new PlanProblem('full'); return all; };
  const change = async (id: string, fn: (c: EventCollection) => EventCollection) => {
    const all = await load(), now = all.find(c => c.id === id);
    if (!now) throw new PlanProblem('gone');
    const next = fn(now), out = all.map(c => c.id === id ? next : c);
    if (!account) return keep(out);
    await api('/api/events/' + encodeURIComponent(id), send('PUT', next));
    return out;
  };
  // Two quick changes on one page run one after the other: each reads the plan the one before it wrote.
  let last: Promise<unknown> = Promise.resolve();
  return {
    load,
    async add(c: EventCollection) { if (account) { await api('/api/events', send('POST', c)); return load(); } return keep([c, ...guestPlans()]); },
    /** Applied to the plan as it is now, not as this page last saw it: two people often plan one wedding on two phones. */
    change(id: string, fn: (c: EventCollection) => EventCollection) { const next = last.then(() => change(id, fn)); last = next.catch(() => {}); return next; },
    async remove(id: string) { if (account) { await api('/api/events/' + encodeURIComponent(id), send('DELETE')); return load(); } return keep(guestPlans().filter(c => c.id !== id)); },
  };
}

/** A question for everyone a changed day touches, carried from the plan to the event page. */
export type PlanAsk = {plan: string; topic: string; text: string; people: string[]};
export const carryAsk = (a: PlanAsk) => { try { sessionStorage.setItem(PLAN_ASK_KEY, JSON.stringify(a)); } catch { /* the page opens with an empty question */ } };
export function takeAsk(): PlanAsk | null {
  try { const a = JSON.parse(sessionStorage.getItem(PLAN_ASK_KEY) ?? 'null'); sessionStorage.removeItem(PLAN_ASK_KEY); return a && typeof a.topic === 'string' && Array.isArray(a.people) ? a : null; } catch { return null; }
}

/** The first draft of an agreement with someone in the plan, in the words of the person writing it (their own answers are kept as typed). */
export function planScope(c: EventCollection, v: EventVendor, p: PlanStrings, trades: Record<VendorCategory, string>, day: (iso: string) => string): Scope {
  const d = c.subEvents.find(x => x.id === v.subEventId), m = vendorMoney(v, c.currency), money = (n: number) => formatMoney(n, c.currency), did = !!v.deliverables.trim();
  const base = buildScopeFromEventVendor(c, v), by = isDay(v.paymentDueDate) ? fill(p.dealBy, {date: day(v.paymentDueDate)}) : p.dealAfter;
  const words = {paid: money(m.paid), left: money(m.over || m.balance), ref: v.utrReference ? ` (${v.utrReference})` : '', by};
  const about = [d && isDay(d.eventDate) ? `${d.title}: ${day(d.eventDate)}${d.timeSlot ? ', ' + d.timeSlot : ''}` : '', d?.venueName ? `${p.place}: ${[d.venueName, d.venueAddress].filter(Boolean).join(', ')}` : '', d?.guestCount ? fill(p.guestsN, {n: d.guestCount}) : '',
    v.contactPerson ? `${p.contact}: ${v.contactPerson}` : '', v.contactPhone ? `${p.phone}: ${v.contactPhone}` : '', d?.coordinatorName ? `${p.coord} ${d.coordinatorName}${d.coordinatorPhone ? ` (${d.coordinatorPhone})` : ''}` : ''];
  const title = [trades[v.category === 'other' ? 'other' : v.category], c.title, c.subEvents.length > 1 ? d?.title : ''].filter((x, i) => x && !(i === 0 && v.category === 'other')).join(', ').slice(0, 160);
  const items = did ? base.items : base.items?.map(i => ({...i, title: `${v.category === 'other' ? v.vendorName : trades[v.category]}: ${d?.title ?? c.title}`.slice(0, 140), unit: ''}));
  return {...base, title, items, ...(items ? {deliverables: items.map(itemLine).join('\n')} : {}), exclusions: p.dealExtra,
    payment_terms: fill(m.paid ? m.over ? p.dealOver : m.balance ? p.dealPaid : p.dealAll : p.dealNone, words), notes: [v.clauseSummary, ...about].filter(Boolean).join('\n')};
}
