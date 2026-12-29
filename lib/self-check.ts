// The operator's check of the services this server really uses. Tests never contact a real service, so this is
// how a live server is proven: one harmless request to each service that is set up, and what to do about the rest.
// Nothing is charged or stored, and no key or address is returned. Behind the operator token (/api/readiness).
import {randomBytes} from 'node:crypto';
import {checkModels, llmConfig} from '@/lib/llm';
import {health, readiness} from '@/lib/readiness';
import {MAIL_PROVIDERS, mailConfig, providerConfig, sendMail, type MailProvider} from '@/lib/mail';
import {razorpayBilling, stripeBilling, type Interval} from '@/lib/billing';
import {razorpayConfig, checkRazorpayKeys, webhookSecret} from '@/lib/razorpay';
import {stripeConfig, checkStripeKey, stripeWebhookSecret} from '@/lib/stripe';
import {sealRecord, verifyRecordDetailed} from '@/lib/signing';
import {PLANS, PURCHASABLE} from '@/lib/plans';
import {configuredOrigin} from '@/lib/origin';
import {referenceRate} from '@/lib/fx';
import {requestTimestamp, authorityTrusted, tsaConfig} from '@/lib/tsa';
import {smsConfig} from '@/lib/sms';
import {SUPPORT_EMAIL} from '@/config/site';
import firebaseConfig from '@/firebase-applet-config.json';

type Env = Record<string, string | undefined>;
export type CheckState = 'works' | 'broken' | 'off' | 'unsure';
export type ServiceCheck = {id: string; name: string; state: CheckState; /** What was seen. */ say: string; /** What to do, when something should be done. */ fix?: string; /** Without it people cannot use the app. */ needed?: boolean};
type Result = Omit<ServiceCheck, 'id' | 'name' | 'needed'>;

const works = (say: string): Result => ({state: 'works', say});
const broken = (say: string, fix: string): Result => ({state: 'broken', say, fix});
const off = (say: string, fix: string): Result => ({state: 'off', say, fix});
const hostOf = (origin: string) => new URL(origin).hostname;

/** The price at the provider must be the price on the Plans page: the customer sees one and pays the other. */
async function billingPrices(env: Env, fetchImpl: typeof fetch): Promise<Result> {
  const r = razorpayBilling(env), s = stripeBilling(env);
  if (!r && !s) return off('Paid plans are not on sale.', 'When you want to charge, set RAZORPAY_BILLING_KEY_ID and RAZORPAY_BILLING_KEY_SECRET (rupees) or STRIPE_BILLING_SECRET_KEY (dollars), with one plan or price id for each plan.');
  const wrong: string[] = []; let right = 0;
  const look = async (label: string, url: string, headers: Record<string, string>, want: {amount: number; currency: string; interval: Interval}, read: (d: Record<string, unknown>) => {amount: unknown; currency: unknown; interval: string}) => {
    const res = await fetchImpl(url, {headers, signal: AbortSignal.timeout(10_000)}).catch(() => null);
    if (!res?.ok) { wrong.push(`${label}: not found at the provider (${res?.status ?? 'no answer'})`); return; }
    const got = read(await res.json().catch(() => ({})) as Record<string, unknown>);
    if (got.amount !== want.amount || String(got.currency).toUpperCase() !== want.currency || got.interval !== want.interval) wrong.push(`${label}: the provider charges ${Number(got.amount) / 100} ${String(got.currency).toUpperCase()} per ${got.interval}, the Plans page says ${want.amount / 100} ${want.currency} per ${want.interval}`);
    else right++;
  };
  for (const plan of PURCHASABLE) for (const interval of ['month', 'year'] as Interval[]) {
    const p = PLANS[plan].price, label = `${PLANS[plan].name}, per ${interval}`;
    if (r) {
      const id = r.planId(plan, interval);
      if (!id) wrong.push(`${label}: RAZORPAY_BILLING_PLAN_${plan.toUpperCase()}_${interval.toUpperCase()} is not set`);
      else await look(label, `${r.api}/v1/plans/${encodeURIComponent(id)}`, {Authorization: 'Basic ' + Buffer.from(r.keyId + ':' + r.keySecret).toString('base64')}, {amount: (interval === 'year' ? p.INR_year : p.INR) * 100, currency: 'INR', interval},
        d => { const item = (d.item ?? {}) as Record<string, unknown>; return {amount: item.amount, currency: item.currency, interval: d.interval === 1 ? (d.period === 'yearly' ? 'year' : d.period === 'monthly' ? 'month' : String(d.period)) : `${d.interval} × ${d.period}`}; });
    }
    if (s) {
      const id = s.priceId(plan, interval);
      if (!id) wrong.push(`${label}: STRIPE_BILLING_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()} is not set`);
      else await look(label, `${s.api}/v1/prices/${encodeURIComponent(id)}`, {Authorization: 'Bearer ' + s.key}, {amount: (interval === 'year' ? p.USD_year : p.USD) * 100, currency: 'USD', interval},
        d => { const rec = (d.recurring ?? {}) as Record<string, unknown>; return {amount: d.unit_amount, currency: d.currency, interval: rec.interval_count === 1 || rec.interval_count === undefined ? String(rec.interval) : `${rec.interval_count} × ${rec.interval}`}; });
    }
  }
  if (r && !r.webhookSecret) wrong.push('RAZORPAY_BILLING_WEBHOOK_SECRET is not set, so a paid plan would never start');
  if (s && !s.webhookSecret) wrong.push('STRIPE_BILLING_WEBHOOK_SECRET is not set, so a paid plan would never start');
  return wrong.length ? broken(wrong.join('. ') + '.', 'Correct the plan or price at the provider, or its id here.') : works(`${right} prices match the Plans page.`);
}

const MAIL_KEYS: Record<MailProvider, string> = {resend: 'RESEND_API_KEY', postmark: 'POSTMARK_SERVER_TOKEN', ses: 'SCOPEFLOW_SES_ACCESS_KEY_ID, SCOPEFLOW_SES_SECRET_ACCESS_KEY and SCOPEFLOW_SES_REGION'};
/** INF-08: names what is missing for the provider in use, not always Resend's key. */
function mailFix(env: Env) {
  const chosen = env.SCOPEFLOW_MAIL_PROVIDER?.trim().toLowerCase(), one = MAIL_PROVIDERS.find(p => p === chosen);
  if (chosen && !one) return `SCOPEFLOW_MAIL_PROVIDER must be ${MAIL_PROVIDERS.join(', ')} or empty.`;
  const keyed = (one ? [one] : MAIL_PROVIDERS).some(p => providerConfig(p, env));
  const from = env.SCOPEFLOW_MAIL_FROM?.trim() ? '' : 'SCOPEFLOW_MAIL_FROM (an address on a domain you verified at the provider)';
  return `Set ${[keyed ? '' : one ? MAIL_KEYS[one] : 'your mail provider’s key (RESEND_API_KEY, POSTMARK_SERVER_TOKEN, or the three SCOPEFLOW_SES_ ones)', from].filter(Boolean).join(', and ')}.`;
}

export async function selfCheck({env = process.env, fetchImpl = fetch, mailTo = null}: {env?: Env; fetchImpl?: typeof fetch; mailTo?: string | null} = {}): Promise<ServiceCheck[]> {
  const origin = configuredOrigin(env);
  const list: [string, string, () => Promise<Result> | Result, boolean?][] = [
    ['database', 'Database', async () => {
      const h = await health({...env, NODE_ENV: 'test'});
      if (!h.database) return broken('The database does not answer.', 'Check the database settings (SQL_HOST and the others on Cloud Run, DATABASE_URL elsewhere).');
      return h.ok ? works('It answers, and signed records are locked against changes.') : broken('The locks on signed records are missing.', 'Run the migrations: npm run db:migrate.');
    }, true],
    ['signing', 'Signing agreements', async () => {
      const text = 'contractlock-self-check:' + randomBytes(8).toString('hex');
      const seal = await sealRecord(text).catch(() => null);
      return seal && verifyRecordDetailed(text, seal, env) === 'valid' ? works('A test text was signed and checked.') : broken('Nothing can be signed, so no client can agree to anything.', 'Set SCOPEFLOW_SIGNING_SECRET to a long random text (openssl rand -base64 48) and keep a copy somewhere safe. See docs/signing-key.md.');
    }, true],
    ['address', 'Web address', () => (!origin ? broken('The app does not know its own address, so links in emails would be wrong.', 'Set APP_URL, for example https://contractlock.ai.studio.') : works(`Links point to ${origin}.`)), true],
    ['sign_in', 'Signing in', async () => {
      if (!origin) return {state: 'unsure', say: 'The web address is needed for this check.'};
      if (['localhost', '127.0.0.1', '[::1]'].includes(hostOf(origin))) return {state: 'unsure', say: 'Only checked on a public address.'};
      const res = await fetchImpl(`https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseConfig.apiKey)}`, {headers: {Referer: origin + '/'}, signal: AbortSignal.timeout(10_000)}).catch(() => null);
      if (!res?.ok) return {state: 'unsure', say: `Firebase did not answer this question (${res?.status ?? 'no connection'}).`, fix: 'Sign in once yourself with Google and once with an email address.'};
      const domains = ((await res.json().catch(() => ({}))) as {authorizedDomains?: string[]}).authorizedDomains ?? [];
      return domains.includes(hostOf(origin)) ? works(`Firebase accepts sign-ins from ${hostOf(origin)}.`) : broken(`Firebase does not accept sign-ins from ${hostOf(origin)}.`, 'Firebase console → Authentication → Settings → Authorized domains → Add domain.');
    }, true],
    ['mail', 'Email', async () => {
      const m = mailConfig(env);
      if (!m) return off('No email is sent: owners copy the link themselves, and clients cannot confirm with a code.', mailFix(env));
      if (!mailTo) return {state: 'unsure', say: `Set up with ${m.provider}, not tried.`, fix: 'Enter your own address above to receive a test message.'};
      try { await sendMail(m, mailTo, {subject: 'ContractLock test message', text: 'This is the test message you asked for. Email works.', html: '<p>This is the test message you asked for. Email works.</p>'}, 'self-check-' + randomBytes(8).toString('hex'), {fetchImpl}); return works(`${m.provider} accepted a test message. Check that it arrived, and not in spam.`); }
      catch (e) { return broken((e as Error).message, 'Check the key, and that the sender address is on a domain verified at the provider.'); }
    }, true],
    ['timestamps', 'Independent timestamps', async () => {
      const c = tsaConfig(env);
      if (!c) return off('Nobody outside this server dates the record.', 'Remove SCOPEFLOW_TSA_URL=off.');
      const t = await requestTimestamp(randomBytes(32).toString('hex'), c, fetchImpl);
      return authorityTrusted(t.token, env) ? works(`${new URL(c.url).host} stamped a test text at ${t.gen_time}.`) : broken('The stamp comes from an authority this server does not trust.', 'Put its CA certificate in SCOPEFLOW_TSA_CA, or use the default authority.');
    }],
    ['client_payments', 'Clients paying online', async () => {
      const r = razorpayConfig(env), s = stripeConfig(env), problems: string[] = [];
      if (!r && !s) return off('Clients pay you directly, or through payment accounts people connect themselves.', 'Nothing to do. Server-wide keys (RAZORPAY_KEY_ID, STRIPE_SECRET_KEY) are optional.');
      if (r) { await checkRazorpayKeys(r, fetchImpl, env).catch(() => problems.push('Razorpay refuses the key')); if (!webhookSecret(env)) problems.push('RAZORPAY_WEBHOOK_SECRET is missing, so payments are only confirmed once a day'); }
      if (s) { await checkStripeKey(s, {fetchImpl, env}).catch(() => problems.push('Stripe refuses the key')); if (!stripeWebhookSecret(env)) problems.push('STRIPE_WEBHOOK_SECRET is missing, so payments are only confirmed once a day'); }
      return problems.length ? broken(problems.join('. ') + '.', 'Copy the keys and the webhook secret again from the provider’s dashboard.') : works([r && 'Razorpay', s && 'Stripe'].filter(Boolean).join(' and ') + ' accepted the keys.');
    }],
    ['plans', 'Selling plans', () => billingPrices(env, fetchImpl)],
    ['ai', 'AI suggestions', async () => {
      if (!llmConfig(env)) return off('Suggestions come from built-in rules only.', 'Set GEMINI_API_KEY.');
      const models = await checkModels(env, {fetchImpl}), bad = models.filter(m => m.status !== 'available');
      return bad.length ? broken(bad.map(m => m.warning ?? `${m.model} did not answer`).join('. ') + (bad.some(m => m.status === 'missing') ? '' : '.'), 'Check the key and the model names.') : works(models.map(m => m.model).join(' and ') + (models.length > 1 ? ' are available.' : ' is available.'));
    }],
    ['sms', 'Codes by SMS or WhatsApp', () => { const c = smsConfig(env); return c ? {state: 'unsure', say: 'Set up, not tried: a test would cost money.', fix: 'Send yourself a code from a test agreement. In India the message template must be registered (DLT) first.'} : off('Codes go by email only.', 'Optional: MSG91 or Twilio keys. In India the message template must be registered (DLT) first.'); }],
    ['exchange', 'Exchange rates', async () => { const r = await referenceRate('USD', 'INR', {env, fetchImpl}); return works(`1 US dollar is ${r.rate} rupees (${r.source}, ${r.as_of}).`); }],
    ['jobs', 'Daily jobs', async () => {
      const {checks} = await readiness(env), jobs = Object.entries((checks.cron?.jobs ?? {}) as Record<string, {stale: boolean; status?: string}>), failed = jobs.filter(([, j]) => j.status === 'failed').map(([k]) => k), late = jobs.filter(([, j]) => j.stale).map(([k]) => k);
      if (failed.length) return broken(`The last run failed: ${failed.join(', ')}.`, 'The server log has the reason.');
      return late.length ? {state: 'unsure', say: `Not run in the last day: ${late.join(', ')}.`, fix: 'They run by themselves while people use the app. For a quiet site, let a scheduler send a POST to /api/jobs/tick once an hour.'} : works('Reminders, payment checks and clean-up ran in the last day.');
    }],
    ['support', 'Support address', () => (SUPPORT_EMAIL ? works(`People are told to write to ${SUPPORT_EMAIL}.`) : broken('Nobody can reach you: the pages say the address is coming soon.', 'Set NEXT_PUBLIC_SUPPORT_EMAIL to an address you read, then build again.')), true],
  ];
  return Promise.all(list.map(async ([id, name, run, needed]) => {
    let r: Result;
    try { r = await run(); } catch (e) { console.error('[self-check]', id, e instanceof Error ? e.message : ''); r = broken('The service did not answer as expected.', 'Try again in a minute. The server log has the reason.'); }
    return {id, name, ...r, ...(needed ? {needed: true} : {})};
  }));
}
