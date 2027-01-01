// The four items the owner chose last from the audit of 29 December 2026, without a server
// (tests/ws-audit-dec29-last-four.mjs has MON-02 on the server, tests/money-rules.mjs the switch of plans).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {existsSync, globSync, readFileSync, readdirSync} from 'node:fs';
import * as P from '../../lib/plans.ts';
import * as B from '../../lib/billing.ts';
import {DEFAULT_TSA} from '../../lib/tsa.ts';
import {errorKey} from '../../lib/i18n/errors.ts';
import {sayOwnerError} from '../../lib/i18n/owner-errors.ts';

const root = new URL('../../', import.meta.url), read = path => readFileSync(new URL(path, root), 'utf8');
const NOW = Date.parse('2027-01-10T00:00:00Z'), DAY = 86400;
const perSecond = (id, every) => (every === 'year' ? P.PLANS[id].price.INR_year / 365 : P.PLANS[id].price.INR / 30) / DAY;
const row = (plan, interval, seconds) => ({plan, interval, status: 'active', period_end: new Date(NOW + seconds * 1000).toISOString()});
const plan = fc.constantFrom('pro', 'agency'), every = fc.constantFrom('month', 'year');

test('MON-PAY-17m: time left on a plan is carried over exactly: never less than was paid for, and under a second more', () => {
  fc.assert(fc.property(plan, every, plan, every, fc.integer({min: 1, max: 366 * DAY}), (from, was, to, next, left) => {
    const worth = left * perSecond(from, was) / perSecond(to, next), given = P.planCreditSeconds(row(from, was, left), to, next, 'INR', NOW);
    assert.ok(Number.isInteger(given) && given >= worth - 1e-3, `${given} for ${worth}`);
    if (worth >= 3600) assert.ok(given < worth + 1, `${given} for ${worth}`); else assert.equal(given, 3600, 'the checkout stays open for an hour');
  }));
});
test('MON-PAY-17m: switching back and forth gains nothing', () => {
  let left = 20 * DAY, id = 'pro';
  const worth = left * perSecond('pro', 'month');
  for (let i = 0; i < 20; i++) { const to = id === 'pro' ? 'agency' : 'pro'; left = P.planCreditSeconds(row(id, 'month', left), to, 'month', 'INR', NOW); id = to; }
  assert.ok(left * perSecond(id, 'month') - worth < 0.02, 'under two paise after twenty switches; whole days gave days');
});
test('MON-PAY-17m: a checkout started when whole days were given still starts the plan it promised', () => {
  const start_at = Math.floor(NOW / 1000) + 6 * DAY, event = notes => B.razorpayEventToUpdate({event: 'subscription.authenticated', payload: {subscription: {entity: {id: 'sub_1', start_at, current_end: null, notes: {owner: 'o', plan: 'agency', interval: 'month', ...notes}}}}});
  for (const notes of [{credit_days: '6'}, {credit_seconds: String(6 * DAY)}]) assert.deepEqual([event(notes).status, event(notes).period_end], ['active', new Date(start_at * 1000).toISOString()]);
  assert.equal(event({}).status, 'pending');
});

test('INF-02: Render stamps dates with the same authority as the app does by itself', () => {
  assert.deepEqual([...read('render.yaml').matchAll(/key: SCOPEFLOW_TSA_URL\n\s+value: (\S+)/g)].map(m => m[1]), [DEFAULT_TSA]);
  assert.ok(read('docs/render-deployment.md').includes(DEFAULT_TSA));
});

test('INF-05: every script is started, imported or explained somewhere', () => {
  for (const gone of ['audit-100-e2e.mjs', 'walkthrough-120-real-users.mts']) assert.equal(existsSync(new URL('scripts/' + gone, root)), false, gone);
  const users = ['package.json', 'render.yaml', ...globSync(['.github/workflows/*.yml', 'scripts/*.mjs', 'app/**/*.ts', 'lib/**/*.ts', 'tests/*.mjs', 'docs/*.md'], {cwd: root}).filter(f => !/audit/.test(f))].map(f => [f, read(f)]);
  for (const s of readdirSync(new URL('scripts/', root))) assert.ok(users.some(([f, text]) => f !== 'scripts/' + s && text.includes(s)), `nothing names scripts/${s}`);
});
test('INF-05: the pages the deleted walkthroughs opened are all opened by tests/e2e', () => {
  const e2e = globSync('tests/e2e/*.spec.ts', {cwd: root}).map(read).join('\n');
  for (const page of ['/', '/check', '/templates', '/msme-interest', '/verify', '/plans', '/connect', '/about', '/contact', '/privacy', '/terms', '/refund', '/support', '/reviewer-guide', '/auth/sign-in', '/auth/sign-up', '/share', '/events', '/account'])
    assert.match(e2e, new RegExp(`['"\`]${page}(?:[?#][^'"\`]*)?['"\`]`), page);
});

test('MON-02: the refusal is said in the reader’s language, to the client and to the owner', () => {
  assert.equal(errorKey('This version is in USD, but money is already recorded on this agreement in INR, so it can’t be approved. Request changes to get it in INR.'), 'decide.currency');
  for (const l of ['hi', 'ta', 'ar', 'fr', 'de', 'es', 'pt']) assert.notEqual(JSON.parse(read(`messages/${l}.json`))['decide.currency'], JSON.parse(read('messages/en.json'))['decide.currency']);
  for (const l of ['hi', 'ta', 'ar']) assert.match(sayOwnerError('Money is already recorded on this project in INR, so a new version keeps that currency. Set it back to INR, or start a new project for work in USD.', l), /INR/);
});
