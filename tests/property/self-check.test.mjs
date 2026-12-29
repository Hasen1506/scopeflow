// The operator's check of the real services, against stand-ins: what each answer means and what to do about it.
import assert from 'node:assert/strict';
import test from 'node:test';
import {selfCheck} from '@/lib/self-check';
import {sayOwnerError} from '@/lib/i18n/owner-errors';
import {planCreditSeconds} from '@/lib/plans';

const reply = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json'}});
async function run(env, answers = {}, mailTo = null) {
  const asked = [];
  const fetchImpl = async (url, init) => { asked.push(String(url)); const hit = Object.entries(answers).find(([k]) => String(url).includes(k)); if (!hit) throw new Error('no network'); return typeof hit[1] === 'function' ? hit[1](String(url), init) : hit[1]; };
  const list = await selfCheck({env, fetchImpl, mailTo});
  return {asked, of: Object.fromEntries(list.map(s => [s.id, s])), list};
}
const LIVE = {APP_URL: 'https://contractlock.ai.studio', NODE_ENV: 'production', SCOPEFLOW_TSA_URL: 'off'};

test('sign-in: the app’s address must be on Firebase’s list', async () => {
  const missing = await run(LIVE, {identitytoolkit: reply({authorizedDomains: ['localhost', 'x.firebaseapp.com']})});
  assert.equal(missing.of.sign_in.state, 'broken');
  assert.match(missing.of.sign_in.fix, /Authorized domains/);
  assert.equal((await run(LIVE, {identitytoolkit: reply({authorizedDomains: ['contractlock.ai.studio']})})).of.sign_in.state, 'works');
  assert.equal((await run(LIVE)).of.sign_in.state, 'unsure', 'no answer is not a verdict');
  const local = await run({...LIVE, APP_URL: 'http://localhost:5173'});
  assert.ok(!local.asked.some(u => u.includes('identitytoolkit')), 'a test server asks Google nothing');
});

test('INF-08: when email is off, the hint names what is missing for the provider in use', async () => {
  const fix = async env => (await run({...LIVE, ...env})).of.mail.fix, from = {SCOPEFLOW_MAIL_FROM: 'agree@contractlock.example'};
  assert.match(await fix({}), /RESEND_API_KEY, POSTMARK_SERVER_TOKEN.*SCOPEFLOW_MAIL_FROM/);
  const keyed = await fix({POSTMARK_SERVER_TOKEN: 'fixture'});
  assert.match(keyed, /SCOPEFLOW_MAIL_FROM/); assert.doesNotMatch(keyed, /RESEND/);
  assert.equal(await fix({SCOPEFLOW_MAIL_PROVIDER: 'postmark', RESEND_API_KEY: 're_fixture', ...from}), 'Set POSTMARK_SERVER_TOKEN.');
  assert.match(await fix({SCOPEFLOW_MAIL_PROVIDER: 'mailgun', RESEND_API_KEY: 're_fixture', ...from}), /must be resend, postmark, ses or empty/);
});
test('email: off, set up, sent and refused are four different answers', async () => {
  assert.equal((await run(LIVE)).of.mail.state, 'off');
  const env = {...LIVE, RESEND_API_KEY: 're_fixture_key', SCOPEFLOW_MAIL_FROM: 'agree@contractlock.example'};
  const idle = await run(env);
  assert.equal(idle.of.mail.state, 'unsure'); assert.ok(!idle.asked.some(u => u.includes('resend')), 'nothing is sent without an address');
  assert.equal((await run(env, {resend: reply({id: 'm1'})}, 'me@example.test')).of.mail.state, 'works');
  const refused = await run(env, {resend: reply({message: 'The domain is not verified'}, 403)}, 'me@example.test');
  assert.equal(refused.of.mail.state, 'broken'); assert.match(refused.of.mail.say, /domain is not verified/);
});

test('plans: the price at the provider must be the price on the Plans page', async () => {
  const env = {...LIVE, RAZORPAY_BILLING_KEY_ID: 'rzp_live_x', RAZORPAY_BILLING_KEY_SECRET: 'not-to-be-shown', RAZORPAY_BILLING_WEBHOOK_SECRET: 'w'.repeat(20),
    RAZORPAY_BILLING_PLAN_PRO_MONTH: 'p299', RAZORPAY_BILLING_PLAN_PRO_YEAR: 'p2990', RAZORPAY_BILLING_PLAN_AGENCY_MONTH: 'p999', RAZORPAY_BILLING_PLAN_AGENCY_YEAR: 'p9990'};
  const plan = change => url => { const id = url.split('/').at(-1), rupees = Number(id.slice(1)); return reply({id, interval: 1, period: rupees > 1000 ? 'yearly' : 'monthly', item: {amount: rupees * 100, currency: 'INR'}, ...(change?.[id] ?? {})}); };
  const good = await run(env, {'/v1/plans/': plan()});
  assert.equal(good.of.plans.state, 'works', good.of.plans.say);
  const bad = await run(env, {'/v1/plans/': plan({p999: {item: {amount: 9990, currency: 'INR'}}})});
  assert.equal(bad.of.plans.state, 'broken');
  assert.match(bad.of.plans.say, /charges 99\.9 INR per month, the Plans page says 999 INR per month/);
  assert.ok(!JSON.stringify(bad.list).includes('not-to-be-shown'));
});

test('every service that is not working says what to do, and a dead network never throws', async () => {
  const {list} = await run(LIVE);
  assert.ok(list.length >= 12);
  for (const s of list) if (s.state === 'broken' || s.state === 'off') assert.ok(s.fix, s.id);
});

test('an owner reads common failures in the app’s language, and the exact words when there is no line', () => {
  assert.equal(sayOwnerError('Project not found.', 'en'), 'Project not found.');
  assert.match(sayOwnerError('Too many requests. Try again in a minute.', 'hi'), /एक मिनट/);
  assert.match(sayOwnerError('This project is archived. Restore it before adding to its ledger.', 'ta'), /காப்பகத்தில்/);
  assert.equal(sayOwnerError('Up to ₹500 is left to invoice.', 'hi'), 'Up to ₹500 is left to invoice.');
});

test('MON-01: unused plan days are worth what was paid for them', () => {
  const now = Date.parse('2027-01-10T00:00:00Z'), row = (plan, interval, days, status = 'active') => ({plan, interval, status, period_end: new Date(now + days * 86400_000).toISOString()});
  assert.equal(planCreditSeconds(row('pro', 'month', 20), 'agency', 'month', 'INR', now), 517190); // 20 × 9.967 / 33.3 = 5.99 days
  assert.equal(planCreditSeconds(row('agency', 'month', 15), 'pro', 'month', 'INR', now), 4330114); // 15 × 33.3 / 9.967 = 50.1 days
  assert.equal(planCreditSeconds(row('pro', 'month', 30), 'pro', 'year', 'INR', now), 3153600); // 299 / (2990/365) = 36.5 days
  assert.equal(planCreditSeconds(row('pro', 'month', -1), 'agency', 'month', 'INR', now), 0);
  assert.equal(planCreditSeconds(row('pro', 'month', 20, 'halted'), 'agency', 'month', 'INR', now), 0, 'a failed payment bought nothing');
  assert.equal(planCreditSeconds(null, 'pro', 'month', 'INR', now), 0);
});
