import {createHash, createHmac, randomUUID, timingSafeEqual} from 'node:crypto';
import {GRACE_DAYS, PLANS, isPlanId, planCreditSeconds, resolvePlan, type Limits, type PlanId, type PlanRow, type PlanState} from './plans';
import {checkGstin} from './gstin';
import {EXPORT_STATE, gstFromInclusive} from './gst';
import {localServer} from './origin';
import {verifyStripeSignature as verifyStripe} from './stripe';
import type {Sql} from './jobs/sql';

// ContractLock's own subscription billing (M13/SF-12, WS-08). ContractLock sells its own service, so
// the operator's billing keys are legitimate here (unlike client payments, C3/WS-04):
//  * INR: Razorpay Subscriptions on ContractLock's account (RAZORPAY_BILLING_KEY_ID/_SECRET, a plan
//    id per plan and interval in RAZORPAY_BILLING_PLAN_<PLAN>_<MONTH|YEAR>, webhook secret
//    RAZORPAY_BILLING_WEBHOOK_SECRET). Webhooks subscription.activated / charged / halted /
//    cancelled / completed move the account's plan; charged issues ContractLock's GST invoice.
//  * Other currencies: Stripe Billing (STRIPE_BILLING_SECRET_KEY, STRIPE_BILLING_PRICE_<PLAN>_<MONTH|YEAR>,
//    STRIPE_BILLING_WEBHOOK_SECRET).
//  * Local double: on a local server (lib/origin.ts localServer) with neither provider configured, a
//    test checkout (/plans/checkout) stands in for Razorpay and replays Razorpay-shaped events
//    through the same handler, signed with a secret derived from the signing secret. No money
//    moves, and it can never run in production.
// Entitlements: limitsFor(owner) / planStateFor(owner) read accounts_plans through resolvePlan().

type Env = Record<string, string | undefined>;
export type Interval = 'month' | 'year';
export type BillingProvider = 'razorpay' | 'stripe';

const str = (v: string | undefined) => v?.trim() || null;
export function razorpayBilling(env: Env = process.env) {
  const keyId = str(env.RAZORPAY_BILLING_KEY_ID), keySecret = str(env.RAZORPAY_BILLING_KEY_SECRET);
  if (!keyId || !keySecret) return null;
  return {keyId, keySecret, webhookSecret: str(env.RAZORPAY_BILLING_WEBHOOK_SECRET), api: (str(env.RAZORPAY_BILLING_API_URL) ?? 'https://api.razorpay.com').replace(/\/$/, ''),
    planId: (plan: PlanId, interval: Interval) => str(env[`RAZORPAY_BILLING_PLAN_${plan.toUpperCase()}_${interval.toUpperCase()}`])};
}
export function stripeBilling(env: Env = process.env) {
  const key = str(env.STRIPE_BILLING_SECRET_KEY);
  if (!key) return null;
  return {key, webhookSecret: str(env.STRIPE_BILLING_WEBHOOK_SECRET), api: (str(env.STRIPE_BILLING_API_URL) ?? 'https://api.stripe.com').replace(/\/$/, ''),
    priceId: (plan: PlanId, interval: Interval) => str(env[`STRIPE_BILLING_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()}`])};
}
/** The local test checkout: a local server with no billing provider configured. */
export function localDouble(env: Env = process.env) {
  return !razorpayBilling(env) && !stripeBilling(env) && localServer(env);
}
/** Webhook secret of the local double, derived from the record-signing secret. */
export function localWebhookSecret(env: Env = process.env) {
  const base = str(env.SCOPEFLOW_SIGNING_SECRET);
  return base ? createHmac('sha256', base).update('scopeflow-billing-local-double-v1').digest('hex') : null;
}
export function razorpayWebhookSecret(env: Env = process.env) {
  return str(env.RAZORPAY_BILLING_WEBHOOK_SECRET) ?? (localDouble(env) ? localWebhookSecret(env) : null);
}
/** Read on its own (as Razorpay's above): subscriptions already sold go on sending events while no API key is set. */
export const stripeBillingWebhookSecret = (env: Env = process.env) => str(env.STRIPE_BILLING_WEBHOOK_SECRET);
/** What /plans can offer: which provider takes which currency, or why billing is off. */
export function billingStatus(env: Env = process.env) {
  const r = razorpayBilling(env), s = stripeBilling(env), local = localDouble(env);
  return {enabled: !!(r || s || local), local_double: local, razorpay: !!r || local, stripe: !!s,
    reason: r || s || local ? null : 'Paid plans are not on sale on this server yet. Set RAZORPAY_BILLING_KEY_ID and RAZORPAY_BILLING_KEY_SECRET (or STRIPE_BILLING_SECRET_KEY).'};
}
/** INR goes through Razorpay, every other currency through Stripe. Null when that provider is off. */
export function providerFor(currency: string, env: Env = process.env): BillingProvider | null {
  if (localDouble(env)) return 'razorpay';
  if (currency === 'INR') return razorpayBilling(env) ? 'razorpay' : null;
  return stripeBilling(env) ? 'stripe' : null;
}

// ---- Signatures -----------------------------------------------------------------------------
const safeEqualHex = (a: string, b: string) => { const x = Buffer.from(a, 'utf8'), y = Buffer.from(b, 'utf8'); return x.length === y.length && timingSafeEqual(x, y); };
/** Razorpay: X-Razorpay-Signature = hex HMAC-SHA256 of the raw body with the webhook secret. */
export function razorpaySignature(body: string, secret: string) { return createHmac('sha256', secret).update(body).digest('hex'); }
export function verifyRazorpaySignature(body: string, signature: string | null, secret: string | null) {
  return !!(signature && secret) && safeEqualHex(razorpaySignature(body, secret), signature.trim());
}
/** Stripe: Stripe-Signature "t=<unix>,v1=<hex HMAC-SHA256 of `${t}.${body}`>"; 5-minute tolerance. */
export function stripeSignature(body: string, secret: string, t: number) { return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`; }
export function verifyStripeSignature(body: string, header: string | null, secret: string | null, now = Date.now(), toleranceSeconds = 300) {
  return !!secret && verifyStripe(body, header, secret, now, toleranceSeconds);
}

// ---- Events → plan updates (pure) -------------------------------------------------------------
export type PlanUpdate = {
  owner: string | null; subscription: string; customer?: string | null; plan: PlanId | null; interval?: Interval | null;
  status: 'active' | 'halted' | 'cancelled' | 'expired' | 'pending' | null;
  period_end?: string | null;
  /** When the provider made the event (its own clock), when it says so. */ at?: string;
  payment?: {id: string; amount_minor: number; currency: string; period_start?: string | null; period_end?: string | null} | null;
};
const unixIso = (s: unknown) => (typeof s === 'number' && s > 0 ? new Date(s * 1000).toISOString() : null);
const asInterval = (v: unknown): Interval | null => (v === 'month' || v === 'year' ? v : null);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? v as Obj : {});
const madeAt = (s: unknown): {at?: string} => { const at = unixIso(s); return at ? {at} : {}; };

/** A Razorpay Subscriptions webhook event as a plan update, or null for events that change nothing. */
export function razorpayEventToUpdate(event: unknown): PlanUpdate | null {
  const e = obj(event), name = String(e.event ?? ''), sub = obj(obj(obj(e.payload).subscription).entity), pay = obj(obj(obj(e.payload).payment).entity);
  if (!name.startsWith('subscription.') || typeof sub.id !== 'string') return null;
  const notes = obj(sub.notes), plan = isPlanId(notes.plan) ? notes.plan : null;
  const base = {owner: typeof notes.owner === 'string' ? notes.owner : null, subscription: sub.id, customer: typeof sub.customer_id === 'string' ? sub.customer_id : null, plan, interval: asInterval(notes.interval), period_end: unixIso(sub.current_end), ...madeAt(e.created_at)};
  switch (name) {
    // Bought with time left on another plan: the payment method is confirmed, the plan runs now and the first charge is at start_at.
    // Checkouts started before 29 December 2026 say credit_days; what they were promised stands.
    case 'subscription.authenticated': return (notes.credit_seconds || notes.credit_days) && unixIso(sub.start_at) ? {...base, status: 'active', period_end: unixIso(sub.start_at)} : {...base, status: 'pending'};
    case 'subscription.activated': case 'subscription.resumed': return {...base, status: 'active'};
    case 'subscription.charged': return {...base, status: 'active', payment: typeof pay.id === 'string' && typeof pay.amount === 'number' && pay.amount > 0 ? {id: pay.id, amount_minor: pay.amount, currency: String(pay.currency ?? 'INR').toUpperCase(), period_start: unixIso(sub.current_start), period_end: unixIso(sub.current_end)} : null};
    case 'subscription.pending': return {...base, status: null}; // a retry is under way; keep the plan
    case 'subscription.halted': return {...base, status: 'halted'};
    case 'subscription.cancelled': case 'subscription.completed': return {...base, status: 'cancelled'};
    case 'subscription.paused': return {...base, status: 'halted'};
    default: return null;
  }
}
/** A Stripe Billing webhook event as a plan update, or null. */
export function stripeEventToUpdate(event: unknown): PlanUpdate | null {
  const e = obj(event), type = String(e.type ?? ''), o = obj(obj(e.data).object), when = madeAt(e.created);
  // MON-08: an invoice carries the subscription's metadata (and, since API 2025-03-31, its id) in these places.
  const parent = obj(obj(o.parent).subscription_details), details = type === 'invoice.paid' ? {...obj(obj(o.subscription_details).metadata), ...obj(parent.metadata)} : {};
  const meta: Obj = {...details, ...obj(o.metadata)};
  const plan = isPlanId(meta.plan) ? meta.plan : null, owner = typeof meta.owner === 'string' ? meta.owner : typeof o.client_reference_id === 'string' ? o.client_reference_id : null;
  if (type === 'checkout.session.completed') {
    if (o.mode !== 'subscription' || typeof o.subscription !== 'string') return null;
    return {owner, subscription: o.subscription, customer: typeof o.customer === 'string' ? o.customer : null, plan, interval: asInterval(meta.interval), status: 'active', ...when};
  }
  if (type === 'customer.subscription.created' || type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
    if (typeof o.id !== 'string') return null;
    const s = String(o.status ?? ''), status = type.endsWith('deleted') ? 'expired' : (s === 'active' || s === 'trialing') && o.cancel_at_period_end === true ? 'cancelled' : s === 'active' || s === 'trialing' ? 'active' : s === 'past_due' || s === 'unpaid' ? 'halted' : s === 'canceled' ? 'cancelled' : s === 'incomplete' ? 'pending' : s === 'incomplete_expired' ? 'expired' : null;
    return {owner, subscription: o.id, customer: typeof o.customer === 'string' ? o.customer : null, plan, interval: asInterval(meta.interval), status, period_end: unixIso(o.current_period_end) ?? unixIso(obj((obj(o.items).data as unknown[] | undefined)?.[0]).current_period_end) ?? unixIso(o.cancel_at), ...when};
  }
  if (type === 'invoice.paid') {
    const subscription = typeof o.subscription === 'string' ? o.subscription : parent.subscription;
    if (typeof subscription !== 'string' || typeof o.id !== 'string' || typeof o.amount_paid !== 'number' || o.amount_paid <= 0) return null;
    // After a change the invoice also has lines that settle the old period (prorations), often first: the period paid for is the latest of the others.
    const lines = ((obj(o.lines).data as unknown[] | undefined) ?? []).map(obj), settles = (l: Obj) => l.proration === true || obj(obj(l.parent).subscription_item_details).proration === true;
    const ends = (l: Obj) => Number(obj(l.period).end) || 0, own = lines.filter(l => !settles(l));
    const period = obj((own.length ? own : lines).reduce<Obj>((a, l) => ends(l) > ends(a) ? l : a, {}).period);
    return {owner, subscription, plan, interval: asInterval(meta.interval), customer: typeof o.customer === 'string' ? o.customer : null, status: 'active', payment: {id: o.id, amount_minor: o.amount_paid, currency: String(o.currency ?? '').toUpperCase(), period_start: unixIso(period.start), period_end: unixIso(period.end)}, period_end: unixIso(period.end), ...when};
  }
  return null;
}
/** The row after applying an update (pure). Halting starts a 7-day grace once; anything else clears it. */
export function nextPlanRow(prev: (PlanRow & {interval?: string | null; provider_subscription?: string | null}) | null, u: PlanUpdate, now: number): PlanRow & {interval: string | null} {
  const status = u.status ?? (prev?.status === 'pending' ? 'active' : prev?.status ?? 'active');
  const grace = status === 'halted' ? (prev?.status === 'halted' && prev.grace_until ? prev.grace_until : new Date(now + GRACE_DAYS * 86400_000).toISOString()) : null;
  // MON-PAY-14: another subscription's paid period (a year, say) says nothing about this one's.
  const until = prev?.provider_subscription && prev.provider_subscription !== u.subscription ? null : prev?.period_end ?? null;
  return {plan: u.plan ?? prev?.plan ?? 'free', status, period_end: u.period_end ?? until, grace_until: grace, interval: u.interval ?? prev?.interval ?? null};
}

/** True when `u` is a non-activating event for a different subscription than the one the account has, or had last (pure). */
export function isStaleSubscriptionEvent(row: {status: string; provider_subscription?: string | null} | null, u: Pick<PlanUpdate, 'subscription' | 'status'>): boolean {
  return !!row?.provider_subscription && row.provider_subscription !== u.subscription && row.status !== 'pending' && u.status !== 'active';
}
/**
 * MON-PAY-04: providers send events late and out of order. An event for the subscription the account has does not
 * change its status when that subscription is over for good, when the event is older than the one that decided the
 * status, or when it says "not started" of one that has; it may still give the end of the period, if none is known. Pure.
 */
export function inOrder(row: {status: string; period_end: string | null; provider?: string | null; provider_subscription?: string | null; event_at?: string | null} | null, u: PlanUpdate): PlanUpdate {
  if (!row || row.provider_subscription !== u.subscription || row.status === 'pending') return u;
  const over = row.status === 'expired' || (row.status === 'cancelled' && row.provider === 'razorpay');
  const tU = u.at ? Date.parse(u.at) : NaN, tRow = row.event_at ? Date.parse(row.event_at) : NaN;
  const older = Number.isFinite(tU) && Number.isFinite(tRow) && (tU < tRow || (tU === tRow && u.status === 'active' && (row.status === 'cancelled' || row.status === 'expired')));
  return over || older || u.status === 'pending' ? {...u, status: null, plan: null, interval: null, period_end: row.period_end ? null : u.period_end} : u;
}

// ---- ContractLock's own GST invoice for a subscription payment (pure) ----------------------------
export type BillingSeller = {name: string; address: string; gstin: string | null; state: string | null; sac: string; lut: string | null};
export function billingSeller(env: Env = process.env): BillingSeller {
  const gstin = str(env.SCOPEFLOW_BILLING_SELLER_GSTIN), g = gstin ? checkGstin(gstin) : null;
  return {name: str(env.SCOPEFLOW_BILLING_SELLER_NAME) ?? 'ContractLock', address: str(env.SCOPEFLOW_BILLING_SELLER_ADDRESS) ?? '', gstin: g?.ok ? g.gstin : null, state: g?.ok ? g.state : null, sac: str(env.SCOPEFLOW_BILLING_SAC) ?? '998315', lut: str(env.SCOPEFLOW_BILLING_LUT_ARN)};
}
export type BillingBuyer = {name: string; address: string; gstin: string | null; state: string | null; /** The buyer is in India although no state is on file (MON-PAY-17b). */ india?: boolean};
export type BillingTax = {kind: 'intra' | 'inter' | 'export' | 'unregistered'; rate: number; taxable_minor: number; cgst_minor: number; sgst_minor: number; igst_minor: number; /** What the heads leave over or go beyond, as on the app's own invoices (lib/gst.ts gstFromInclusive). Invoices issued before have none. */ round_off_minor?: number};
export type BillingInvoiceContent = {
  number: string; issued: string; title: 'Tax invoice' | 'Invoice'; seller: BillingSeller; buyer: BillingBuyer;
  plan: string; interval: string | null; period: {start: string | null; end: string | null}; currency: string; total_minor: number; tax: BillingTax;
  provider: BillingProvider; payment: string; notes: string[];
};
/**
 * Prices include GST at 18%. Registered seller: CGST+SGST when the buyer is in the seller's state
 * (or gave no state), IGST across states, whatever the currency; a customer outside India who pays in
 * another currency is an export of services (zero-rated; under LUT when SCOPEFLOW_BILLING_LUT_ARN is set). Unregistered seller: no GST.
 * All in minor units, by the rule of lib/gst.ts: CGST and SGST are equal, and the parts and the round-off sum to the total.
 */
export function billingTax(total: number, currency: string, seller: Pick<BillingSeller, 'gstin' | 'state'>, buyer: Pick<BillingBuyer, 'state' | 'india'>, rate = 18): BillingTax {
  const none = {cgst_minor: 0, sgst_minor: 0, igst_minor: 0, rate: 0, taxable_minor: total};
  if (!seller.gstin || !seller.state) return {kind: 'unregistered', ...none};
  if (currency !== 'INR' && !buyer.india && (!buyer.state || buyer.state === EXPORT_STATE)) return {kind: 'export', ...none};
  const kind = !buyer.state || buyer.state === seller.state ? 'intra' as const : 'inter' as const;
  const g = gstFromInclusive(total, rate, kind), head = (name: string) => g.heads.find(h => h.name === name)?.amount ?? 0;
  return {kind, rate, taxable_minor: g.taxable, cgst_minor: head('CGST'), sgst_minor: head('SGST'), igst_minor: head('IGST'), ...(g.round_off ? {round_off_minor: g.round_off} : {})};
}
export function billingInvoiceContent(p: {number: string; issued: string; seller: BillingSeller; buyer: BillingBuyer; plan: PlanId; interval: string | null; period: {start: string | null; end: string | null}; currency: string; total_minor: number; provider: BillingProvider; payment: string}): BillingInvoiceContent {
  const tax = billingTax(p.total_minor, p.currency, p.seller, p.buyer);
  const notes = [tax.kind === 'unregistered' ? `${p.seller.name} is not registered for GST; no GST is charged.` : tax.kind === 'export' ? `Export of services: zero-rated supply${p.seller.lut ? ` under LUT ${p.seller.lut}` : ''}. Needs CA review.` : `Prices include GST at ${tax.rate}%. SAC ${p.seller.sac}. Needs CA review.`];
  return {number: p.number, issued: p.issued, title: tax.kind === 'intra' || tax.kind === 'inter' || tax.kind === 'export' ? 'Tax invoice' : 'Invoice', seller: p.seller, buyer: p.buyer, plan: PLANS[p.plan].name, interval: p.interval, period: p.period, currency: p.currency, total_minor: p.total_minor, tax, provider: p.provider, payment: p.payment, notes};
}

// ---- Database ---------------------------------------------------------------------------------
async function database() { return (await import('./server')).db(); }
export type AccountPlanRow = PlanRow & {owner: string; provider: string | null; provider_subscription: string | null; provider_customer: string | null; interval: string | null; updated: string; event_at: string | null};
export async function planRowFor(owner: string) {
  return (await database()).prepare('SELECT * FROM scopeflow.accounts_plans WHERE owner=?').bind(owner).first<AccountPlanRow>();
}
/** The plan `owner` is entitled to right now (M13). */
export async function planStateFor(owner: string, now = Date.now()): Promise<PlanState> { return resolvePlan(await planRowFor(owner), now); }
/** Per-account limits (M13): the account's subscription, else the server default. */
export async function limitsFor(owner: string, now = Date.now()): Promise<Limits> { return (await planStateFor(owner, now)).plan.limits; }

/** Records an admin event for the audit export (SF-25). Never throws. */
export async function auditEvent(owner: string, kind: string, detail: Record<string, unknown>, actor = 'owner') {
  try { await (await database()).prepare('INSERT INTO scopeflow.audit_events (id,owner,kind,detail,actor,created) VALUES (?,?,?,?,?,?)').bind(randomUUID(), owner, kind, JSON.stringify(detail), actor, new Date().toISOString()).run(); }
  catch { console.error('ContractLock audit event not recorded:', kind); }
}

export class BillingError extends Error {
  readonly status: number; readonly code: string;
  constructor(message: string, status: number, code: string) { super(message); this.status = status; this.code = code; }
}

/** MON-PAY-17b: whether the account is in India: its GSTIN or state first, else the country it signed up with. */
export async function buysFromIndia(owner: string): Promise<boolean> {
  const db = await database();
  const r = await db.prepare('SELECT (SELECT country FROM account_settings WHERE owner=?) AS country, (SELECT coalesce(tax_id,\'\') FROM business_profiles WHERE owner=?) AS tax_id, (SELECT coalesce(gst_state,\'\') FROM business_profiles WHERE owner=?) AS gst_state').bind(owner, owner, owner).first<{country: string | null; tax_id: string | null; gst_state: string | null}>();
  return checkGstin(r?.tax_id ?? '').ok || (r?.gst_state ? r.gst_state !== EXPORT_STATE : r?.country === 'IN');
}

/** N2: what a signed-in owner sees when a plan cannot be bought on this server. Names no env var or vendor setup. */
export const BILLING_UNAVAILABLE = 'This plan isn’t on sale yet. Your account and projects are not affected.';
/** N2: the operator detail (which env var is missing) goes to the server log; the owner gets the neutral line. */
function billingUnavailable(operatorDetail: string): never {
  console.warn('[billing] checkout unavailable: ' + operatorDetail);
  throw new BillingError(BILLING_UNAVAILABLE, 409, 'billing_unavailable');
}

/** A request that starts a checkout: no answer in time reads like a refusal, not a server error. */
async function startAt(name: string, url: string, init: RequestInit) {
  try { return await fetch(url, {...init, signal: AbortSignal.timeout(15_000)}); }
  catch { throw new BillingError(`${name} could not be reached. Try again in a minute.`, 502, 'provider_error'); }
}

/** Starts a subscription checkout. Returns where to send the browser. */
export async function startCheckout(owner: string, plan: PlanId, interval: Interval, currency: string, origin: string, env: Env = process.env) {
  if (!PLANS[plan].purchasable) throw new BillingError('That plan cannot be bought.', 400, 'plan_not_purchasable');
  const provider = providerFor(currency, env);
  if (!provider) { const reason = billingStatus(env).reason; if (reason) billingUnavailable(reason); throw new BillingError(`Paying in ${currency} is not available yet; choose INR or USD.`, 409, 'billing_unavailable'); }
  // MON-PAY-17b: a sale to someone in India is never an export, so it is priced in rupees with GST.
  if (currency !== 'INR' && await buysFromIndia(owner)) throw new BillingError('Accounts in India pay in rupees, with GST in the price. Choose Indian rupees.', 409, 'inr_only');
  const db = await database(), now = new Date().toISOString();
  const current = await planRowFor(owner);
  if (current && current.plan === plan && current.interval === interval && current.status === 'active') throw new BillingError(`You are already on ${PLANS[plan].name}.`, 409, 'already_subscribed');
  let subscription: string, url: string, customer: string | null = null;
  // Razorpay gives nothing back for unused time, so it is given as time on the new plan (Stripe credits its own).
  const at = Date.now(), credit = provider === 'razorpay' && current?.provider === 'razorpay' ? planCreditSeconds(current, plan, interval, 'INR', at) : 0;
  const firstCharge = credit ? Math.ceil(at / 1000) + credit : null;
  if (localDouble(env)) {
    subscription = 'sub_local_' + randomUUID().replaceAll('-', '').slice(0, 14);
    url = `/plans/checkout?subscription=${subscription}`;
  } else if (provider === 'razorpay') {
    const r = razorpayBilling(env)!, planId = r.planId(plan, interval);
    if (!planId) billingUnavailable(`Set RAZORPAY_BILLING_PLAN_${plan.toUpperCase()}_${interval.toUpperCase()} to sell this plan.`);
    const res = await startAt('Razorpay', r.api + '/v1/subscriptions', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(r.keyId + ':' + r.keySecret).toString('base64')},
      body: JSON.stringify({plan_id: planId, total_count: interval === 'year' ? 10 : 120, customer_notify: 1, ...(firstCharge ? {start_at: firstCharge} : {}), notes: {owner, plan, interval, ...(credit ? {credit_seconds: String(credit)} : {})}})});
    const data = await res.json().catch(() => ({})) as {id?: string; short_url?: string};
    if (!res.ok || !data.id || !data.short_url) throw new BillingError('Razorpay did not start the subscription. Try again in a minute.', 502, 'provider_error');
    subscription = data.id; url = data.short_url;
  } else {
    const s = stripeBilling(env)!, price = s.priceId(plan, interval);
    if (!price) billingUnavailable(`Set STRIPE_BILLING_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()} to sell this plan.`);
    const form = new URLSearchParams({mode: 'subscription', ...(current?.provider === 'stripe' && current.provider_customer ? {customer: current.provider_customer} : {}), 'line_items[0][price]': price, 'line_items[0][quantity]': '1', client_reference_id: owner, success_url: origin + '/plans?checkout=done', cancel_url: origin + '/plans?checkout=cancelled',
      'metadata[owner]': owner, 'metadata[plan]': plan, 'metadata[interval]': interval, 'subscription_data[metadata][owner]': owner, 'subscription_data[metadata][plan]': plan, 'subscription_data[metadata][interval]': interval});
    // Two clicks, or a retry after no answer, open one checkout: the same request within ten minutes has the same key.
    const once = 'sf-billing-' + createHash('sha256').update(`${form}|${Math.floor(Date.now() / 600_000)}`).digest('hex').slice(0, 40);
    const res = await startAt('Stripe', s.api + '/v1/checkout/sessions', {method: 'POST', headers: {Authorization: 'Bearer ' + s.key, 'Idempotency-Key': once, 'Content-Type': 'application/x-www-form-urlencoded'}, body: form});
    const data = await res.json().catch(() => ({})) as {id?: string; url?: string; customer?: string};
    if (!res.ok || !data.id || !data.url) throw new BillingError('Stripe did not start the checkout. Try again in a minute.', 502, 'provider_error');
    subscription = 'cs:' + data.id; url = data.url; customer = data.customer ?? null;
  }
  // A checkout in progress never changes what the account can do (resolvePlan ignores 'pending').
  if (!current || current.status === 'pending' || current.status === 'expired') {
    await db.prepare('INSERT INTO scopeflow.accounts_plans (owner,plan,status,provider,provider_subscription,provider_customer,interval,updated) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (owner) DO UPDATE SET plan=excluded.plan,status=excluded.status,provider=excluded.provider,provider_subscription=excluded.provider_subscription,provider_customer=excluded.provider_customer,interval=excluded.interval,period_end=NULL,grace_until=NULL,event_at=NULL,updated=excluded.updated')
      .bind(owner, plan, 'pending', provider, subscription, customer, interval, now).run();
  }
  await auditEvent(owner, 'billing.checkout_started', {plan, interval, provider, currency, ...(credit ? {credit_seconds: credit} : {})});
  return {provider, url, ...(firstCharge ? {first_charge: new Date(firstCharge * 1000).toISOString()} : {}), subscription, local_double: localDouble(env)};
}

/** Runs one statement of the application's SQL inside a transaction. */
type Run = <T = Record<string, unknown>>(query: string, ...values: (string | number | null)[]) => Promise<T | null>;
/** One transaction holding the account's lock, which closing the account takes too. */
async function forOwner<T>(owner: string, fn: (run: Run) => Promise<T>): Promise<T> {
  const {getConnection} = await import('../db/connection.mjs'), db = await database();
  return (getConnection() as unknown as Sql).begin(async tx => {
    const run: Run = async <R>(query: string, ...values: (string | number | null)[]) => (await db.prepare(query).bind(...values).execute<R>(tx as never)).results[0] ?? null;
    await run('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', 'scopeflow:owner:' + owner);
    return fn(run);
  });
}

/**
 * Applies one verified webhook event once (billing_events dedupes by provider event id). Returns
 * what changed. Issues ContractLock's invoice for a payment. Unknown subscriptions are ignored.
 * MON-PAY-07: the event, the plan and the invoice are one transaction, so an event never counts as
 * applied while its invoice is missing; when anything fails the provider's retry does all of it.
 */
export async function applyPlanUpdate(provider: BillingProvider, eventId: string, kind: string, u: PlanUpdate, now = Date.now()) {
  const db = await database();
  const owner = u.owner ?? (await db.prepare('SELECT owner FROM scopeflow.accounts_plans WHERE provider=? AND provider_subscription=? UNION ALL SELECT owner FROM scopeflow.billing_superseded WHERE provider=? AND subscription=? LIMIT 1').bind(provider, u.subscription, provider, u.subscription).first<{owner: string}>())?.owner ?? null;
  if (!owner) return {applied: false, reason: 'unknown_subscription'} as const;
  const done = await forOwner(owner, run => applyLocked(run, owner, provider, eventId, kind, u, now));
  if (done.reason === 'superseded') {
    const p = u.payment;
    if (p && !done.closed) await auditEvent(owner, 'billing.superseded_charge', {payment: p.id, amount_minor: p.amount_minor, currency: p.currency, invoice: done.invoice}, provider);
    if (p) console.error(`[billing] ${done.closed ? 'the subscription of a closed account' : 'a replaced subscription'} was charged; refund it at the provider:`, provider, p.id);
    await cancelSuperseded(owner);
    return {applied: false, reason: 'superseded', invoice: done.invoice} as const;
  }
  if (!done.applied) return {applied: false, reason: done.reason} as const;
  const {next, invoice} = done;
  if (done.replaced) await cancelSuperseded(owner);
  await auditEvent(owner, 'billing.' + kind, {plan: next.plan, status: next.status, grace_until: next.grace_until, invoice}, provider);
  return {applied: true, owner, plan: next.plan, status: next.status, grace_until: next.grace_until, invoice} as const;
}
async function applyLocked(run: Run, owner: string, provider: BillingProvider, eventId: string, kind: string, u: PlanUpdate, now: number) {
  const at = new Date(now).toISOString();
  const once = () => run('INSERT INTO scopeflow.billing_events (provider,event_id,owner,kind,received) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING event_id', provider, eventId, owner, kind, at);
  const supersede = (p: string, subscription: string, by: string, over: boolean) => run('INSERT INTO scopeflow.billing_superseded (provider,subscription,owner,replaced_by,superseded_at,cancelled_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING', p, subscription, owner, by, at, over ? at : null);
  const row = await run<AccountPlanRow>('SELECT * FROM scopeflow.accounts_plans WHERE owner=?', owner);
  // MON-PAY-02: the account was closed and has no plan. Its subscription must not start one again; it is ended like a replaced one.
  const closed = !row && !!await run('SELECT 1 AS x FROM scopeflow.owner_tombstones WHERE owner=?', owner);
  if (closed && (u.payment || u.status === 'active')) await supersede(provider, u.subscription, 'account_closed', false);
  // MON-01: a subscription another purchase replaced. It never moves the plan again; money it still took gets
  // its invoice, and the provider is asked once more to end it.
  if (await run('SELECT 1 AS x FROM scopeflow.billing_superseded WHERE provider=? AND subscription=?', provider, u.subscription)) {
    if (!await once()) return {applied: false, reason: 'duplicate'} as const;
    const plan = u.plan ?? row?.plan;
    if (u.payment && !isPlanId(plan)) console.error('[billing] payment for superseded/closed subscription has no known plan; invoice not issued:', provider, u.subscription, u.payment.id);
    return {applied: false, reason: 'superseded', closed, invoice: u.payment && isPlanId(plan) ? await issueBillingInvoice(run, owner, provider, plan, u.interval ?? null, u.payment, at) : null} as const;
  }
  if (closed) return {applied: false, reason: 'account_closed'} as const;
  const ordered = inOrder(row, u);
  const neutered = ordered !== u;
  u = ordered;
  // A charge that arrives after the cancellation pays for the period already running; it does not start the plan again.
  if (u.payment && row?.provider_subscription === u.subscription && (row.status === 'cancelled' || row.status === 'expired')) u = {...u, status: null};
  // A non-activating event for a subscription the account has since replaced (e.g. the old plan's
  // "cancelled" after an upgrade) must not downgrade the live subscription.
  if (isStaleSubscriptionEvent(row, u)) return {applied: false, reason: 'other_subscription'} as const;
  // The payment method's confirmation arriving after the plan already runs says nothing new.
  if (kind === 'subscription.authenticated' && row?.provider_subscription === u.subscription && row.status !== 'pending') return {applied: false, reason: 'already_running'} as const;
  if (!await once()) return {applied: false, reason: 'duplicate'} as const;
  // MON-PAY-04: an out-of-order event with no missing period_end and no payment leaves the row and `updated` untouched.
  if (neutered && !u.period_end && !u.payment) return {applied: false, reason: 'out_of_order'} as const;
  const next = nextPlanRow(row, u, now), same = row?.provider_subscription === u.subscription;
  const eventAt = same && row.event_at && (!u.at || Date.parse(u.at) < Date.parse(row.event_at)) ? row.event_at : u.at ?? null;
  await run('INSERT INTO scopeflow.accounts_plans (owner,plan,status,period_end,grace_until,provider,provider_customer,provider_subscription,interval,updated,event_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (owner) DO UPDATE SET plan=excluded.plan,status=excluded.status,period_end=excluded.period_end,grace_until=excluded.grace_until,provider=excluded.provider,provider_customer=coalesce(excluded.provider_customer,accounts_plans.provider_customer),provider_subscription=excluded.provider_subscription,interval=excluded.interval,updated=excluded.updated,event_at=excluded.event_at',
    owner, next.plan, next.status, next.period_end, next.grace_until, provider, u.customer ?? null, u.subscription, next.interval, at, eventAt);
  // MON-01: the plan this one replaces ends now, so the account is never charged for both. MON-PAY-04: one that had already
  // ended is noted too (there is nothing left to cancel), so that a late event of it cannot take the account back.
  const replaced = !!row?.provider_subscription && !!row.provider && !same && next.status === 'active' && row.status !== 'pending';
  if (replaced) await supersede(row.provider!, row.provider_subscription!, u.subscription, row.status !== 'active' && row.status !== 'halted');
  const invoice = u.payment && isPlanId(next.plan) ? await issueBillingInvoice(run, owner, provider, next.plan, next.interval, u.payment, at) : null;
  return {applied: true, next, invoice, replaced, reason: null} as const;
}

/**
 * N2: the year in ContractLock's `SF-YYYY-nnnnn` invoice number is the year of the issue date in India
 * (Asia/Kolkata), where ContractLock is registered, not the UTC year: an invoice issued 00:00-05:30 IST
 * on 1 January carries the new year. Format and sequence are unchanged. Pure.
 */
export function billingInvoiceYear(issued: string): string {
  const d = new Date(issued);
  if (Number.isNaN(d.getTime())) return issued.slice(0, 4);
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Kolkata', year: 'numeric'}).format(d);
}

async function issueBillingInvoice(run: Run, owner: string, provider: BillingProvider, plan: PlanId, interval: string | null, payment: NonNullable<PlanUpdate['payment']>, issued: string) {
  // One number after another, without gaps: the last one is read under the same lock the new one is written under.
  await run('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', 'scopeflow:billing-invoices');
  const prior = await run<{number: string}>('SELECT number FROM scopeflow.billing_invoices WHERE provider=? AND provider_payment=?', provider, payment.id);
  if (prior) return prior.number;
  const profile = await run<{business_name: string | null; business_address: string | null; tax_id: string | null; gst_state: string | null}>('SELECT business_name,business_address,tax_id,gst_state FROM business_profiles WHERE owner=?', owner);
  const g = profile?.tax_id ? checkGstin(profile.tax_id) : null;
  const buyer: BillingBuyer = {name: profile?.business_name || 'ContractLock customer', address: profile?.business_address ?? '', gstin: g?.ok ? g.gstin : null, state: g?.ok ? g.state : profile?.gst_state || null, ...(!g?.ok && !profile?.gst_state && (await run<{country: string | null}>('SELECT country FROM scopeflow.account_settings WHERE owner=?', owner))?.country === 'IN' ? {india: true} : {})};
  const seq = Number((await run<{seq: number}>('SELECT coalesce(max(seq),0)+1 AS seq FROM scopeflow.billing_invoices'))!.seq), number = `SF-${billingInvoiceYear(issued)}-${String(seq).padStart(5, '0')}`;
  const content = JSON.stringify(billingInvoiceContent({number, issued, seller: billingSeller(), buyer, plan, interval, period: {start: payment.period_start ?? null, end: payment.period_end ?? null}, currency: payment.currency, total_minor: payment.amount_minor, provider, payment: payment.id}));
  await run('INSERT INTO scopeflow.billing_invoices (id,owner,seq,number,provider,provider_payment,amount_minor,currency,issued,content) VALUES (?,?,?,?,?,?,?,?,?,?)', randomUUID(), owner, seq, number, provider, payment.id, payment.amount_minor, payment.currency, issued, content);
  return number;
}

/** MON-PAY-02: ends a Stripe checkout still in progress, so it cannot be paid later; one that was just paid has its new subscription cancelled. */
async function endCheckout(session: string, atPeriodEnd: boolean, env: Env): Promise<boolean> {
  const s = stripeBilling(env);
  if (!s) return true; // Billing was switched off here: a checkout ends by itself within a day.
  const url = `${s.api}/v1/checkout/sessions/${encodeURIComponent(session)}`, headers = {Authorization: 'Bearer ' + s.key};
  try {
    const res = await fetch(url + '/expire', {method: 'POST', headers, signal: AbortSignal.timeout(10_000)});
    if (res.ok || res.status === 404) return true;
    const got = await fetch(url, {headers, signal: AbortSignal.timeout(10_000)});
    if (!got.ok) return got.status === 404;
    const now = await got.json() as {status?: string; subscription?: string | null};
    return now.status === 'expired' || (typeof now.subscription === 'string' && cancelAtProvider('stripe', now.subscription, atPeriodEnd, env));
  } catch { return false; }
}
/** Asks the provider to end a subscription, now or when the paid period ends. True when it is (or already was) ended. */
async function cancelAtProvider(provider: string | null, subscription: string, atPeriodEnd: boolean, env: Env): Promise<boolean> {
  if (subscription.startsWith('sub_local_')) return true;
  if (subscription.startsWith('cs:')) return endCheckout(subscription.slice(3), atPeriodEnd, env);
  // Already over at the provider: nothing left to cancel.
  const over = async (res: Response) => res.status === 404 || (res.status === 400 && /cancelled|canceled|completed|expired|no such subscription/i.test(await res.text().catch(() => '')));
  try {
    if (provider === 'razorpay') {
      const r = razorpayBilling(env); if (!r) return false;
      const cancel = (atEnd: boolean) => fetch(`${r.api}/v1/subscriptions/${encodeURIComponent(subscription)}/cancel`, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(r.keyId + ':' + r.keySecret).toString('base64')}, body: JSON.stringify({cancel_at_cycle_end: atEnd ? 1 : 0}), signal: AbortSignal.timeout(10_000)});
      const res = await cancel(atPeriodEnd);
      if (res.ok || await over(res)) return true;
      // Still running on credited days: there is no paid cycle to wait for. The account keeps the plan either way.
      if (!atPeriodEnd || res.status !== 400) return false;
      const now = await cancel(false);
      return now.ok || over(now);
    }
    if (provider === 'stripe') {
      const s = stripeBilling(env); if (!s) return false;
      const url = `${s.api}/v1/subscriptions/${encodeURIComponent(subscription)}`, headers = {Authorization: 'Bearer ' + s.key, 'Content-Type': 'application/x-www-form-urlencoded'};
      // Ending it now credits the unused days to the customer's balance at Stripe, which their next invoice uses.
      const res = await fetch(url, atPeriodEnd ? {method: 'POST', headers, body: 'cancel_at_period_end=true', signal: AbortSignal.timeout(10_000)} : {method: 'DELETE', headers, body: 'invoice_now=true&prorate=true', signal: AbortSignal.timeout(10_000)});
      return res.ok || over(res);
    }
  } catch { return false; }
  return false;
}
/** MON-01: ends replaced subscriptions that are still running at the provider (one owner's, or all in the daily job). Returns how many are left. */
export async function cancelSuperseded(owner?: string, env: Env = process.env): Promise<number> {
  const db = await database();
  // In no fixed order: 200 that keep failing must not keep the others waiting for ever.
  const open = (await db.prepare(`SELECT provider,subscription FROM scopeflow.billing_superseded WHERE cancelled_at IS NULL${owner ? ' AND owner=?' : ''} ORDER BY random() LIMIT 200`).bind(...(owner ? [owner] : [])).all<{provider: string; subscription: string}>()).results;
  let left = 0;
  for (const x of open) {
    if (!await cancelAtProvider(x.provider, x.subscription, false, env)) { left++; console.error('[billing] a replaced subscription is still running at', x.provider); continue; }
    await db.prepare('UPDATE scopeflow.billing_superseded SET cancelled_at=? WHERE provider=? AND subscription=?').bind(new Date().toISOString(), x.provider, x.subscription).run();
  }
  return left;
}
/** Cancels everything the account pays for at the provider (account deletion). True when nothing is left running. */
export async function cancelSubscription(owner: string, env: Env = process.env) {
  const left = await cancelSuperseded(owner, env), row = await planRowFor(owner);
  if (!row?.provider_subscription || !['active', 'halted', 'pending'].includes(row.status)) return left === 0;
  return await cancelAtProvider(row.provider, row.provider_subscription, false, env) && left === 0;
}
/** The account stops renewing its plan: the provider ends it with the paid period, and the plan stays until then. */
export async function cancelRenewal(owner: string, env: Env = process.env, now = Date.now()): Promise<{plan: string; until: string | null}> {
  const row = await planRowFor(owner);
  if (!row?.provider_subscription || !['active', 'halted'].includes(row.status)) throw new BillingError('There is no paid plan to cancel on this account.', 409, 'no_subscription');
  // A plan whose payment failed has nothing left to run out: it ends now.
  const atPeriodEnd = row.status === 'active' && !!row.period_end && Date.parse(row.period_end) > now;
  if (!await cancelAtProvider(row.provider, row.provider_subscription, atPeriodEnd, env)) throw new BillingError('The payment provider did not confirm the cancellation, so nothing changed. Try again in a minute.', 502, 'provider_error');
  const atIso = new Date(now).toISOString();
  await (await database()).prepare("UPDATE scopeflow.accounts_plans SET status='cancelled',grace_until=NULL,updated=?,event_at=CASE WHEN event_at IS NULL OR event_at::timestamptz < ?::timestamptz THEN ? ELSE event_at END WHERE owner=? AND provider_subscription=?").bind(atIso, atIso, atIso, owner, row.provider_subscription).run();
  await auditEvent(owner, 'billing.renewal_cancelled', {plan: row.plan, until: atPeriodEnd ? row.period_end : null});
  return {plan: row.plan, until: atPeriodEnd ? row.period_end : null};
}

/** The local double's events for a test checkout: activated, then charged for one period. */
export function localDoubleEvents(subscription: string, owner: string, plan: PlanId, interval: Interval, currency: string, now: number) {
  const start = Math.floor(now / 1000), end = start + (interval === 'year' ? 365 : 30) * 86400;
  const price = PLANS[plan].price, amount = currency === 'INR' ? (interval === 'year' ? price.INR_year : price.INR) * 100 : (interval === 'year' ? price.USD_year : price.USD) * 100;
  const entity = {id: subscription, entity: 'subscription', status: 'active', current_start: start, current_end: end, notes: {owner, plan, interval}};
  const pay = {id: 'pay_local_' + createHash('sha256').update(subscription + ':' + start).digest('hex').slice(0, 14), entity: 'payment', amount, currency, status: 'captured'};
  return [
    {entity: 'event', event: 'subscription.activated', payload: {subscription: {entity}}, created_at: start},
    {entity: 'event', event: 'subscription.charged', payload: {subscription: {entity}, payment: {entity: pay}}, created_at: start},
  ];
}
