// Plan tiers: the caps and rate limits each account works under, in one place instead of
// constants spread through the routes. Pure and isomorphic.
//
// M13/SF-12 (WS-08): entitlements are per account. An account's plan comes from its
// accounts_plans row (ContractLock's own subscription billing, lib/billing.ts) through
// resolvePlan(); accounts without a row get the server default (SCOPEFLOW_PLAN, default "beta"),
// whose limits can be overridden with SCOPEFLOW_LIMIT_<NAME>. limits() with no owner is that
// server default, kept for callers that have no owner at hand (e.g. per-IP limits).
// The Plans page renders from the same PLANS table (L13).
//
// What a plan sells is how much work it holds at once (active projects) and how much paid AI it may use a
// day. How long one agreement's record may grow is a safety ceiling, the same for everyone: a plan must
// never stop someone from adding a change or a payment to an agreement a client has already signed.

export type Limits = {
  /** Active projects per account (archived and closed-account projects don't count, M12). */ projects: number;
  /** Versions per project. */ versions: number;
  /** Ledger entries per project. */ ledger_entries: number;
  /** Owner writes per minute (saves, ledger entries, settings). */ writes_per_minute: number;
  /** Owner reads per minute. */ reads_per_minute: number;
  /** AI drafts or radar checks per minute (fast tier). */ ai_per_minute: number;
  /** AI requests per minute on the careful tier. */ ai_careful_per_minute: number;
  /** AI requests per UTC day, over every AI feature together. */ ai_per_day: number;
};
/** Safety ceilings on one project's record, the same on every plan. */
const RECORD = {versions: 200, ledger_entries: 1000} as const;
export type PlanId = 'beta' | 'free' | 'solo' | 'pro' | 'agency';
export type Price = {USD: number; INR: number; USD_year: number; INR_year: number};
export type Plan = {
  id: PlanId; name: string; limits: Limits; price: Price;
  /** Shown on the Plans page as a proposal (not purchasable). */ proposed: boolean;
  /** Can be bought from /plans (has a subscription checkout). */ purchasable: boolean;
  seats: number; blurb: string;
  /**
   * R3-03: plan-specific features that are actually enforced for this plan. Today no feature is gated by plan
   * (only `limits` differ), so every shown plan's list is empty and shared features live in ALL_PLANS_INCLUDE.
   */
  features: readonly string[];
  /** R3-03: announced but not built yet; shown as "Coming soon", never as included. */
  soon?: readonly string[];
};

/**
 * R3-03: what every plan includes. No feature is gated by plan (lib/billing.ts enforces only the numeric
 * limits), so the Plans page lists these once as "All plans include …" instead of on one card.
 */
export const ALL_PLANS_INCLUDE: readonly string[] = [
  'Free client reviewing — no account needed for your client, landlord, or vendor',
  'Rental and quote checks, and a check of your scope for vague wording',
  'Events and vendors in one list, with a phone directory',
  'WhatsApp recaps and private notes kept in your browser',
  'Clear scope, revisions, change orders, rate card, and decision history',
  `Room for ${RECORD.versions} versions and ${RECORD.ledger_entries.toLocaleString('en-US')} record entries in every project`,
  'Invoices, GST tax invoices, UPI QR, statements, and payment reminders',
  'PDFs for your client, and exports of the full history (PDF, CSV, JSONL)',
  'API, OpenAPI 3.1, and MCP / AI assistant connector access',
];

export const PLANS: Record<PlanId, Plan> = {
  beta: {id: 'beta', name: 'Early access', proposed: false, purchasable: false, seats: 1, price: {USD: 0, INR: 0, USD_year: 0, INR_year: 0}, blurb: 'Everything in Pro, free while ContractLock is in early access.', features: [],
    limits: {projects: 50, ...RECORD, writes_per_minute: 60, reads_per_minute: 480, ai_per_minute: 20, ai_careful_per_minute: 8, ai_per_day: 100}},
  free: {id: 'free', name: 'Free', proposed: false, purchasable: false, seats: 1, price: {USD: 0, INR: 0, USD_year: 0, INR_year: 0}, blurb: 'For your first clients, with the full record and every feature.', features: [],
    limits: {projects: 5, ...RECORD, writes_per_minute: 40, reads_per_minute: 300, ai_per_minute: 10, ai_careful_per_minute: 4, ai_per_day: 20}},
  // Kept for backwards compatibility with legacy plan rows; Pro is now offered at ₹299/mo.
  solo: {id: 'solo', name: 'Solo', proposed: true, purchasable: false, seats: 1, price: {USD: 4, INR: 249, USD_year: 39, INR_year: 2490}, blurb: 'Legacy solo tier.', features: [],
    limits: {projects: 25, ...RECORD, writes_per_minute: 40, reads_per_minute: 300, ai_per_minute: 10, ai_careful_per_minute: 4, ai_per_day: 50}},
  pro: {id: 'pro', name: 'Pro', proposed: false, purchasable: true, seats: 1, price: {USD: 5, INR: 299, USD_year: 49, INR_year: 2990}, blurb: 'For freelancers and consultants with work running side by side.', features: [],
    limits: {projects: 50, ...RECORD, writes_per_minute: 60, reads_per_minute: 480, ai_per_minute: 20, ai_careful_per_minute: 8, ai_per_day: 100}},
  // R3-03: one seat until team seats exist (they are listed as coming soon, not sold).
  agency: {id: 'agency', name: 'Studio & Agency', proposed: false, purchasable: true, seats: 1, price: {USD: 15, INR: 999, USD_year: 149, INR_year: 9990}, blurb: 'For studios and agencies with many clients at once.', features: [], soon: ['Team seats with roles (owner, manager, member, finance)', 'Shared rate card and team activity', 'Verified Aadhaar eSign & stamp-duty add-on'],
    limits: {projects: 300, ...RECORD, writes_per_minute: 120, reads_per_minute: 960, ai_per_minute: 40, ai_careful_per_minute: 15, ai_per_day: 300}},
};
export const PURCHASABLE: readonly PlanId[] = (Object.keys(PLANS) as PlanId[]).filter(id => PLANS[id].purchasable);
export const isPlanId = (v: unknown): v is PlanId => typeof v === 'string' && Object.hasOwn(PLANS, v);
/** Days a halted (failed-payment) subscription keeps its plan before the account drops to Free. */
export const GRACE_DAYS = 7;

type Env = Record<string, string | undefined>;
/** The server default tier (accounts without a subscription), with per-limit overrides from the environment. */
export function activePlan(env: Env = process.env): Plan {
  const id = (env.SCOPEFLOW_PLAN?.trim().toLowerCase() || 'beta') as PlanId;
  const base = PLANS[id] ?? PLANS.beta;
  const limits = {...base.limits};
  for (const key of Object.keys(limits) as (keyof Limits)[]) {
    const n = Number(env['SCOPEFLOW_LIMIT_' + key.toUpperCase()]);
    if (Number.isInteger(n) && n >= 1 && n <= 100000) limits[key] = n;
  }
  return {...base, limits};
}
/** The server default limits. Per-account limits: limitsFor(owner) in lib/billing.ts. */
export function limits(env: Env = process.env): Limits { return activePlan(env).limits; }

export type PlanRow = {plan: string; status: string; period_end: string | null; grace_until: string | null; /** Of the stored row. */ updated?: string; interval?: string | null; provider?: string | null};
export type PlanState = {plan: Plan; source: 'server_default' | 'subscription' | 'lapsed'; status: string | null; until: string | null};
/**
 * The plan an account is entitled to now. No row (or a checkout not completed yet): the server
 * default. Active: the plan, until 7 days past the paid period (a missed renewal webhook); while the
 * provider has not said when that ends, one month or year from its last word on it (MON-PAY-04; a plan given
 * by hand has no provider and no end). Halted
 * (payment failed): the plan until grace_until (7 days), then Free. Cancelled: the plan until the
 * end of the paid period, then Free. Expired: Free. Pure.
 */
export function resolvePlan(row: PlanRow | null, now: number, env: Env = process.env): PlanState {
  const fallback = activePlan(env);
  if (!row || row.status === 'pending' || !isPlanId(row.plan)) return {plan: fallback, source: 'server_default', status: row?.status ?? null, until: null};
  const t = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
  const paid = PLANS[row.plan], lapsed: PlanState = {plan: PLANS.free, source: 'lapsed', status: row.status, until: null};
  switch (row.status) {
    case 'active': {
      const end = row.period_end || !row.provider ? t(row.period_end) : t(row.updated ?? null) + (row.interval === 'year' ? 366 : 31) * 86400_000;
      if ((!row.period_end && !row.provider) || now <= end + GRACE_DAYS * 86400_000) return {plan: paid, source: 'subscription', status: 'active', until: row.period_end};
      return lapsed;
    }
    case 'halted': return now < t(row.grace_until) ? {plan: paid, source: 'subscription', status: 'halted', until: row.grace_until} : lapsed;
    case 'cancelled': return now < t(row.period_end) ? {plan: paid, source: 'subscription', status: 'cancelled', until: row.period_end} : lapsed;
    default: return lapsed;
  }
}

/** The provider closes a checkout that is not finished by the first payment's date, so that date is at least this far off. */
const CHECKOUT_SECONDS = 3600;
/**
 * MON-01, MON-PAY-17: what the unused time of a paid plan is worth on another one, in seconds of the new plan (to the
 * next whole second, so never less than what was paid for; under an hour counts as an hour, see CHECKOUT_SECONDS). A
 * switch starts the new plan now and its first payment that much later. Both prices are the list prices in the same
 * currency. Pure.
 */
export function planCreditSeconds(current: {plan: string; status: string; interval?: string | null; period_end: string | null} | null, plan: PlanId, interval: 'month' | 'year', currency: 'INR' | 'USD', now: number): number {
  if (!current || !isPlanId(current.plan) || (current.status !== 'active' && current.status !== 'cancelled') || !current.period_end) return 0;
  const left = (Date.parse(current.period_end) - now) / 1000;
  const perDay = (id: PlanId, every: string | null | undefined) => (every === 'year' ? PLANS[id].price[currency === 'INR' ? 'INR_year' : 'USD_year'] / 365 : PLANS[id].price[currency] / 30);
  const to = perDay(plan, interval), from = perDay(current.plan, current.interval);
  return left > 0 && to > 0 && from > 0 ? Math.max(CHECKOUT_SECONDS, Math.ceil(left * from / to - 1e-6)) : 0;
}

/** The plan-limit message, matching the Plans page copy. */
export function projectCapMessage(l: Pick<Limits, 'projects'>) {
  return l.projects === 1
    ? 'Your plan includes 1 active project (archived ones don’t count). Archive or delete a project, or upgrade on the Plans page, to start another.'
    : `Your plan includes ${l.projects} active projects (archived ones don’t count). Archive or delete one, or upgrade on the Plans page, to start another.`;
}
/**
 * R4-01: the per-project version cap, checked against the OWNER's limits (limitsFor(owner)), like the
 * project cap. `latest` is the newest version number. Returns the refusal message, or null. Pure.
 */
export function versionCapError(latest: number, l: Pick<Limits, 'versions'>): string | null {
  return latest >= l.versions ? `This project has reached ${l.versions} versions, the most one project can hold. Start a new project for further work; this record stays as it is.` : null;
}
/** R4-01: the per-project record-entry cap for owner-authored entries, from the owner's limits. Pure. */
export function ledgerCapError(count: number, l: Pick<Limits, 'ledger_entries'>): string | null {
  return count >= l.ledger_entries ? `This project has reached ${l.ledger_entries} record entries, the most one project can hold. Start a new project for further work; this record stays as it is.` : null;
}
/** "5 active projects (archived ones don't count)" — the Plans page line for a cap (L13). */
export function projectCapLine(l: Pick<Limits, 'projects'>) {
  return l.projects === 1 ? '1 active project (archived ones don’t count)' : `${l.projects.toLocaleString('en-IN')} active projects (archived ones don’t count)`;
}

export type PlanCard = {id: PlanId; name: string; blurb: string; price: string; per: string | null; yearly: string | null; yearlyPrice: string | null; yearlyMonthlyEq: string | null; lines: string[]; soon: string[]; purchasable: boolean; seats: number};
/**
 * L13: what the Plans page shows for each plan, derived only from PLANS (caps, prices, seats), so
 * the copy can never disagree with what is enforced. `money` formats an amount in `currency`. Pure.
 */
export function planCards(currency: 'INR' | 'USD', money: (n: number) => string, ids: readonly PlanId[] = ['free', 'pro', 'agency']): PlanCard[] {
  return ids.map(id => {
    const p = PLANS[id], monthly = currency === 'INR' ? p.price.INR : p.price.USD, year = currency === 'INR' ? p.price.INR_year : p.price.USD_year;
    const monthlyEq = year ? Math.round(year / 12) : 0;
    return {id, name: p.name, blurb: p.blurb, purchasable: p.purchasable, seats: p.seats,
      price: money(monthly), per: monthly ? 'month' : null, yearly: year ? `or ${money(year)} / year (2 months free)` : null,
      yearlyPrice: year ? money(year) : null,
      yearlyMonthlyEq: monthlyEq ? money(monthlyEq) : null,
      // R3-03: only what is enforced per plan (the caps in `limits`, plus any plan-gated feature). Shared
      // features are ALL_PLANS_INCLUDE; unbuilt ones (seats, team activity) are `soon`, never counted as included.
      lines: [
        projectCapLine(p.limits),
        `${p.limits.ai_per_day} AI requests a day`,
        ...p.features,
      ],
      soon: [...(p.soon ?? [])]};
  });
}

/**
 * #7: the one story /plans tells about accounts without a subscription, in visitor words (no
 * "server", no env names). While the default is a free early-access tier, it says so and explains that
 * the Free card is what applies after early access; when the default is a shown card (Free), nothing extra is shown.
 */
export function defaultPlanNote(fallback: Plan, shown: readonly PlanId[] = ['free', 'pro', 'agency']): {title: string; body: string} | null {
  if (shown.includes(fallback.id)) return null;
  const l = fallback.limits, caps = `${projectCapLine(l)} and ${l.ai_per_day} AI requests a day`;
  if (fallback.id === 'beta') return {title: 'Free during early access',
    body: `While ContractLock is in early access, every signed-in account gets ${caps}, free, with no card needed. The Free plan below is what an account without a subscription gets once early access ends. We’ll email you before that.`};
  return {title: `Included without a subscription: ${fallback.name}`, body: `Every account without a paid plan gets ${caps}.`};
}
