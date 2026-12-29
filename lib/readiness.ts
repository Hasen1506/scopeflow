// M30: health vs readiness.
//
// /api/health is what Render polls: the database answers and, in production, records are signed
// with the dedicated key (C1). Anything else being off must not take the service down, so it is
// reported by /api/readiness instead (admin token): mail, inbound, payment webhooks, cron runs,
// timestamps, one-time-code spend, AI models, encryption, analytics and proxy configuration.
//
// Other workstreams add their own checks to READINESS_CHECKS below (a one-line change request to
// WS-10): each check returns {status, ...details} and must never throw or reveal a secret.
import {db} from '@/lib/server';
import {signingStatus} from '@/lib/identity';
import {mailConfig} from '@/lib/mail';
import {inboundConfig} from '@/lib/inbound';
import {smsConfig} from '@/lib/sms';
import {otpDevMode} from '@/lib/otp';
import {llmStatus} from '@/lib/llm';
import {razorpayConfig, webhookSecret} from '@/lib/razorpay';
import {STUCK_AFTER} from '@/lib/payment-record-pure';
import {stripeConfig, stripeWebhookSecret} from '@/lib/stripe';
import {authorityTrusted, tsaConfig} from '@/lib/tsa';
import {encryptionConfigured} from '@/lib/crypto-box';
import {analyticsEnabled, posthogConfig} from '@/lib/analytics';
import {keepPublishedHeads} from '@/lib/heads';
import {configuredOrigin, trustedHops} from '@/lib/origin';

type Env = Record<string, string | undefined>;
export type CheckStatus = 'ok' | 'warn' | 'off' | 'fail';
export type Check = {status: CheckStatus} & Record<string, unknown>;

/** Health: only what must hold for the service to accept traffic. */
/** The triggers without which a decided version or a ledger entry could be changed, removed or emptied. */
const GUARDS = ['versions_immutable', 'versions_no_truncate', 'ledger_append_only', 'ledger_no_truncate', 'projects_guard', 'version_cosigns_immutable', 'timestamps_immutable', 'payments_fixed', 'payment_claims_fixed'];
let guardsSeenAt = 0;
/** True when every guard exists and is enabled. A good answer is kept for a minute: the host polls /api/health. */
export async function recordGuarded(now = Date.now()) {
  if (now - guardsSeenAt < 60_000) return true;
  const r = await db().prepare(`SELECT count(DISTINCT t.tgname)::int AS n FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='scopeflow' AND t.tgenabled IN ('O','A') AND t.tgname = ANY (string_to_array(?, ','))`).bind(GUARDS.join(',')).first<{n: number}>();
  const ok = r?.n === GUARDS.length;
  if (ok) guardsSeenAt = now;
  return ok;
}

export async function health(env: Env = process.env): Promise<{ok: boolean; database: boolean; signing: string; reason?: string}> {
  const signing = signingStatus(env);
  let database = false;
  try { await db().prepare('SELECT 1 AS ok').first(); database = true; } catch { /* reported below */ }
  if (!database) return {ok: false, database, signing, reason: 'database_unreachable'};
  // LED-01: tables without their guards still answer SELECT 1, but a signed record in them could be rewritten.
  if (!await recordGuarded()) return {ok: false, database, signing, reason: 'record_guards_missing'};
  if (env.NODE_ENV === 'production' && signing !== 'dedicated') return {ok: false, database, signing, reason: 'signing_not_dedicated'};
  return {ok: true, database, signing};
}

/** Cron jobs and the longest gap (hours) that still counts as fresh. The app runs them itself (lib/jobs/index.ts), at least daily once anyone uses it. */
export const CRON_JOBS: Record<string, number> = {notify: 26, retention: 26, reminders: 26, reconcile: 26, 'check-models': 26, heads: 26, housekeeping: 26, analytics: 26};

async function tableExists(name: string) {
  const r = await db().prepare('SELECT to_regclass(?) IS NOT NULL AS present').bind('scopeflow.' + name).first<{present: boolean}>();
  return !!r?.present;
}

const checks: Record<string, (env: Env) => Promise<Check> | Check> = {
  signing: env => { const s = signingStatus(env); return {status: s === 'dedicated' ? 'ok' : env.NODE_ENV === 'production' ? 'fail' : 'warn', source: s}; },
  database: async () => { try { await db().prepare('SELECT 1 AS ok').first(); return {status: 'ok'}; } catch { return {status: 'fail'}; } },
  db_role: async () => {
    // C7: the runtime role should not own the tables (then it could disable the triggers).
    const r = await db().prepare("SELECT current_user::text AS role, (SELECT tableowner::text FROM pg_tables WHERE schemaname='scopeflow' AND tablename='versions') AS owner, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser").first<{role: string; owner: string; superuser: boolean}>();
    const owns = !!r && (r.role === r.owner || !!r.superuser);
    return {status: owns ? 'warn' : 'ok', runtime_owns_tables: owns, ...(owns ? {hint: 'Point DATABASE_URL at a login role granted scopeflow_app (docs/ws-10.md).'} : {})};
  },
  mail: env => { const m = mailConfig(env); return m ? {status: 'ok', provider: m.provider} : {status: 'off'}; },
  inbound: env => (inboundConfig(env) ? {status: 'ok', domain: inboundConfig(env)!.domain} : {status: 'off'}),
  otp: env => { const sms = smsConfig(env); return {status: mailConfig(env) || sms || otpDevMode(env) ? 'ok' : 'off', channels: ['email', ...(sms?.channels ?? [])], dev_mode: otpDevMode(env)}; },
  otp_spend: async () => {
    // Codes sent today (WS-02 adds otp_spend with cost; until then the codes table is counted).
    const since = new Date(Date.now() - 86400_000).toISOString();
    if (await tableExists('otp_spend')) { const r = await db().prepare('SELECT COUNT(*) AS n FROM scopeflow.otp_spend WHERE created > ?').bind(since).first<{n: number}>(); return {status: 'ok', last_24h: Number(r?.n ?? 0)}; }
    const r = await db().prepare('SELECT COUNT(*) AS n FROM review_otps WHERE created > ?').bind(since).first<{n: number}>().catch(() => null);
    return {status: 'ok', last_24h: Number(r?.n ?? 0)};
  },
  payments: async env => {
    const razorpay = {keys: !!razorpayConfig(env), webhook: !!webhookSecret(env)};
    const stripe = {keys: !!stripeConfig(env), webhook: !!stripeWebhookSecret(env)};
    const warnings: string[] = [];
    if (razorpay.keys && !razorpay.webhook) warnings.push('Razorpay keys without RAZORPAY_WEBHOOK_SECRET: captured payments cannot be confirmed.');
    if (stripe.keys && !stripe.webhook) warnings.push('Stripe key without STRIPE_WEBHOOK_SECRET: paid sessions cannot be confirmed.');
    let accounts: {total: number; without_webhook: number} | null = null;
    if (await tableExists('payment_accounts')) {
      // WS-04: per-account webhooks. Column names are probed so this keeps working as the table evolves.
      const cols = (await db().prepare("SELECT column_name FROM information_schema.columns WHERE table_schema='scopeflow' AND table_name='payment_accounts'").all<{column_name: string}>()).results.map(c => c.column_name);
      const webhookCol = ['webhook_secret_box', 'webhook_secret', 'webhook_secret_enc'].find(c => cols.includes(c));
      const r = await db().prepare(`SELECT COUNT(*) AS total${webhookCol ? `, COUNT(*) FILTER (WHERE ${webhookCol} IS NULL) AS missing` : ', 0 AS missing'} FROM scopeflow.payment_accounts`).first<{total: number; missing: number}>();
      accounts = {total: Number(r?.total ?? 0), without_webhook: Number(r?.missing ?? 0)};
      if (accounts.without_webhook) warnings.push(`${accounts.without_webhook} payment account(s) have no webhook secret.`);
    }
    // MON-PAY-02, JOB-16: money the provider took that the record still does not hold.
    const stuck = Number((await db().prepare('SELECT COUNT(*) AS n FROM scopeflow.payment_events WHERE processed_at IS NULL AND attempts>=?').bind(STUCK_AFTER).first<{n: number}>())?.n ?? 0);
    if (stuck) warnings.push(`${stuck} payment event(s) could not be recorded after ${STUCK_AFTER} tries; see scopeflow.payment_events (last_error).`);
    const any = razorpay.keys || stripe.keys || (accounts?.total ?? 0) > 0 || stuck > 0;
    return {status: !any ? 'off' : warnings.length ? 'warn' : 'ok', razorpay, stripe, ...(accounts ? {accounts} : {}), ...(warnings.length ? {warnings} : {})};
  },
  cron: async () => {
    const rows = (await db().prepare("SELECT DISTINCT ON (job) job, started, finished, status FROM scopeflow.cron_runs ORDER BY job, started DESC").all<{job: string; started: string; finished: string | null; status: string}>()).results;
    const jobs: Record<string, unknown> = {};
    let worst: CheckStatus = 'ok';
    for (const [job, hours] of Object.entries(CRON_JOBS)) {
      const r = rows.find(x => x.job === job);
      const stale = !r || Date.now() - Date.parse(r.started) > hours * 3600_000;
      jobs[job] = r ? {last_run: r.started, finished: r.finished, status: r.status, stale} : {last_run: null, stale: true};
      if (r?.status === 'failed') worst = 'fail'; else if (stale && worst === 'ok') worst = 'warn';
    }
    return {status: worst, jobs};
  },
  tsa: async env => {
    const c = tsaConfig(env);
    if (!c) return {status: env.NODE_ENV === 'production' ? 'warn' : 'off', hint: 'Timestamps are switched off: nobody outside this server dates the record. Remove SCOPEFLOW_TSA_URL=off.'};
    const r = await db().prepare('SELECT created AS last, token FROM timestamps ORDER BY created DESC LIMIT 1').first<{last: string; token: string}>().catch(() => null);
    const trusted = r ? authorityTrusted(new Uint8Array(Buffer.from(r.token, 'base64')), env) : null;
    return {status: trusted === false ? 'warn' : 'ok', url_host: new URL(c.url).host, last_token: r?.last ?? null, ...(trusted === false ? {hint: 'The authority’s certificate leads to no known certificate authority. Put its CA certificate in SCOPEFLOW_TSA_CA.'} : {})};
  },
  heads: async () => {
    const r = await db().prepare('SELECT MAX(date) AS last FROM scopeflow.head_digests').first<{last: string | null}>();
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    // LED-05: a ledger that lost entries since the last digest is an incident, not a late job.
    const missing = r?.last ? (await keepPublishedHeads(new Date().toISOString().slice(0, 10), [])).missing : [];
    if (missing.length) return {status: 'fail', last_published: r?.last ?? null, ledgers_missing_entries: missing.map(h => h.p)};
    return {status: r?.last && r.last >= new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10) ? 'ok' : 'warn', last_published: r?.last ?? null, expected: yesterday};
  },
  models: env => { const s = llmStatus(env); return s.enabled ? {status: s.warning ? 'warn' : 'ok', provider: s.provider, model: s.model, careful_model: s.careful_model, ...(s.warning ? {warning: s.warning} : {})} : {status: 'off'}; },
  encryption: env => ({status: encryptionConfigured(env) ? 'ok' : 'off'}),
  analytics: env => ({status: analyticsEnabled(env) ? 'ok' : 'off', export: posthogConfig(env) ? 'posthog' : null}),
  proxy: env => ({status: env.NODE_ENV === 'production' && !env.SCOPEFLOW_TRUSTED_PROXY && trustedHops(env) === 0 ? 'warn' : 'ok', trusted_proxy: env.SCOPEFLOW_TRUSTED_PROXY ?? null, trusted_hops: trustedHops(env)}),
  canonical: env => { const o = configuredOrigin(env); return {status: o ? 'ok' : env.NODE_ENV === 'production' ? 'fail' : 'warn', app_url: o}; },
};
/** Extension point: name → check. Keep each check cheap, side-effect free and secret free. */
export const READINESS_CHECKS = checks;

export async function readiness(env: Env = process.env) {
  const results: Record<string, Check> = {};
  await Promise.all(Object.entries(READINESS_CHECKS).map(async ([name, check]) => {
    try { results[name] = await check(env); } catch (e) { results[name] = {status: 'fail', error: e instanceof Error ? e.message.slice(0, 200) : 'check failed'}; }
  }));
  const order: CheckStatus[] = ['ok', 'off', 'warn', 'fail'];
  const overall = Object.values(results).reduce<CheckStatus>((w, c) => (order.indexOf(c.status) > order.indexOf(w) && c.status !== 'off' ? c.status : w), 'ok');
  return {status: overall, checked: new Date().toISOString(), checks: Object.fromEntries(Object.keys(READINESS_CHECKS).map(k => [k, results[k]]))};
}

/** The bearer SCOPEFLOW_CRON_SECRET of a job route: true or false, or null when none is set or it is too short to be one (JOB-16). */
export function cronAuthorized(request: Request, env: Env = process.env): boolean | null {
  const secret = env.SCOPEFLOW_CRON_SECRET?.trim() ?? '';
  return secret.length < 16 ? null : adminAuthorized(request, {SCOPEFLOW_CRON_SECRET: secret});
}

/** Constant-time check of the operator token (SCOPEFLOW_ADMIN_TOKEN, else SCOPEFLOW_CRON_SECRET). */
export function adminAuthorized(request: Request, env: Env = process.env) {
  const expected = (env.SCOPEFLOW_ADMIN_TOKEN?.trim() || env.SCOPEFLOW_CRON_SECRET?.trim()) ?? '';
  const got = /^bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]?.trim() ?? '';
  if (expected.length < 16 || got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
