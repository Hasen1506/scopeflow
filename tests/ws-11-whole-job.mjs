// What playing whole jobs from both sides turned up: each of these went wrong for a real pair of people
// although every single step had its own test. Local-only: fictional accounts.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {signIn, ack} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
async function call(path, {method, body, cookie} = {}) {
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)});
  return {status: r.status, data: await r.json().catch(() => null)};
}
const is = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data).slice(0, 400)); return r.data; };
const day = () => new Date().toISOString().slice(0, 10);
const content = (over = {}) => ({title: 'Logo for the boutique', client: 'Meena', deliverables: 'Logo, 2 concepts', exclusions: '', fee: 17000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const owner = (options, email = `job-${randomUUID()}@example.test`) => signIn(base, email, undefined, options);
const made = async (cookie, over) => is(await call('/api/scopes', {cookie, body: content(over)}), 201).scope;
const decide = async (token, over = {}) => call('/api/review/' + token, {body: {...await ack(base, token, {decision: 'approved', signer: 'Meena S', comment: '', version: 1}), ...over}});
const agreed = async (cookie, over) => { const s = await made(cookie, over); is(await decide(s.token), 200); return s; };
const seen = async token => is(await call('/api/review/' + token), 200);

test('a client can send a scope back without ticking that they read and accept it; a yes still needs the tick', async () => {
  const cookie = await owner(), s = await made(cookie);
  is(await decide(s.token, {acknowledged: false}), 400);
  assert.equal((await seen(s.token)).scope.status, 'pending');
  is(await decide(s.token, {acknowledged: false, decision: 'changes_requested', comment: 'Please add the brand colours'}), 200);
  assert.equal((await seen(s.token)).scope.status, 'changes_requested');
  // The record says what happened: this person did not tick anything.
  const record = JSON.stringify(is(await call(`/api/review/${s.token}/record`), 200));
  assert.match(record, /\\?"acknowledged\\?":false/);
  assert.doesNotMatch(record, /\\?"acknowledged\\?":true/);
});

test('the client is told who sent the link, and never part of an email address', async () => {
  const named = await owner({name: 'Karthik R'});
  assert.equal((await seen((await made(named)).token)).sender, 'Karthik R');
  is(await call('/api/profile', {method: 'PUT', cookie: named, body: await profile({business_name: 'Karthik Design'})}), 200);
  assert.equal((await seen((await made(named)).token)).sender, 'Karthik Design');
  for (const nameOf of [() => '', email => email.split('@')[0], email => email]) {
    const email = `secret.address.${randomUUID().slice(0, 8)}@example.test`;
    assert.equal((await seen((await made(await owner({name: nameOf(email)}, email))).token)).sender, null);
  }
});

test('an old link leads to the new version once the creator has handed that one out, and not before', async () => {
  const cookie = await owner(), s = await made(cookie);
  is(await decide(s.token, {decision: 'changes_requested', comment: 'Cheaper please'}), 200);
  is(await call('/api/scopes/' + s.project_id, {cookie, body: {expected_version: 1, content: content({fee: 16500})}}), 201);
  const before = await seen(s.token);
  assert.deepEqual([before.newer_version, before.newer_url], [2, null], 'an unsent draft stays private');
  is(await call(`/api/scopes/${s.project_id}/review-link`, {cookie, body: {version: 2, action: 'shared'}}), 200);
  const after = await seen(s.token);
  assert.match(after.newer_url, /^\/review\/[a-f0-9]{64}$/);
  assert.equal((await seen(after.newer_url.split('/').pop())).scope.content.fee, 16500);
});

test('work handed over again on the same day goes on the record and waits for the client again', async () => {
  const cookie = await owner(), s = await agreed(cookie), acceptance = `/api/scopes/${s.project_id}/acceptance`;
  const deliveries = async () => (await seen(s.token)).ledger.entries.filter(e => e.kind === 'delivery');
  is(await call(acceptance, {cookie, body: {delivered_on: day(), evidence: 'Files in your Drive'}}), 201);
  // A second press is the same delivery.
  is(await call(acceptance, {cookie, body: {delivered_on: day(), evidence: 'Files in your Drive'}}), 201);
  const [first, ...none] = await deliveries();
  assert.equal(none.length, 0);
  is(await call(`/api/review/${s.token}/delivery`, {body: {delivery_seq: first.seq, answer: 'objected', signer: 'Meena S', comment: 'Only one concept in the folder', delivered: day()}}), 201);
  for (const note of ['Files in your Drive', 'Both concepts are there now']) is(await call(acceptance, {cookie, body: {delivered_on: day(), evidence: note}}), 201);
  const all = await deliveries();
  assert.deepEqual(all.map(e => e.payload.note), ['Files in your Drive', 'Files in your Drive', 'Both concepts are there now']);
  is(await call(`/api/review/${s.token}/delivery`, {body: {delivery_seq: all.at(-1).seq, answer: 'accepted', signer: 'Meena S', comment: '', delivered: day()}}), 201);
  assert.equal((await seen(s.token)).ledger.seal.state, 'valid');
});

const profile = async over => ({business_name: '', business_address: '', tax_id: '', payment_details: '', invoice_prefix: '', default_currency: '', default_tax_label: '', default_tax_pct: null, default_deposit_pct: null, default_payment_terms: '', auto_remind_days: null, ...over});

test('the UPI ID typed in Settings is the one clients pay, wherever it is changed', async () => {
  const cookie = await owner({name: 'Karthik R'}), s = await agreed(cookie);
  const mine = async () => is(await call('/api/overview', {cookie}), 200).projects.find(p => p.project_id === s.project_id);
  const payUri = async () => is(await call(`/api/review/${s.token}/payments`), 200).targets.find(t => t.purpose === 'balance')?.upi_uri ?? null;
  assert.equal((await mine()).no_pay_details, true, 'an agreed project nobody can pay is pointed out');
  assert.equal(await payUri(), null);
  is(await call('/api/profile', {method: 'PUT', cookie, body: await profile({upi_vpa: 'karthik@okbank'})}), 200);
  assert.match(decodeURIComponent(await payUri()), /pa=karthik@okbank.*pn=Karthik/);
  assert.equal(!!(await mine()).no_pay_details, false);
  // Changed under Payments: Settings shows the same one. Changed in Settings: Payments follows.
  is(await call('/api/payment-accounts', {cookie, body: {kind: 'upi', vpa: 'studio@okbank', payee_name: 'Karthik Studio'}}), 201);
  assert.equal(is(await call('/api/profile', {cookie}), 200).profile.upi_vpa, 'studio@okbank');
  is(await call('/api/profile', {method: 'PUT', cookie, body: await profile({upi_vpa: 'new@okbank'})}), 200);
  assert.match(decodeURIComponent(await payUri()), /pa=new@okbank/);
  is(await call('/api/profile', {method: 'PUT', cookie, body: await profile({})}), 200);
  assert.equal(await payUri(), null, 'removed in one place, gone in both');
});

test('a corrected payment reference replaces the wrong one, so one transfer is never two', async () => {
  const cookie = await owner(), s = await agreed(cookie), other = await agreed(cookie);
  const claim = (token, utr, replaces) => call(`/api/review/${token}/payment-claim`, {body: {purpose: 'balance', amount_minor: 1700000, method: 'upi', utr, payer_name: 'Meena S', ...(replaces ? {replaces} : {})}});
  const wrong = is(await claim(s.token, '432109876500'), 201).claim;
  assert.equal(is(await claim(other.token, '432109876511', wrong.id), 404).code, 'claim_not_found', 'only a claim of this agreement can be replaced');
  const right = is(await claim(s.token, '432109876543', wrong.id), 201).claim;
  const states = Object.fromEntries(is(await call(`/api/review/${s.token}/payments`), 200).claims.map(c => [c.id, c.status]));
  assert.deepEqual([states[wrong.id], states[right.id]], ['rejected', 'pending']);
  assert.equal(is(await call('/api/overview', {cookie}), 200).projects.find(p => p.project_id === s.project_id).claims.count, 1);
  is(await call('/api/payments/claims/' + right.id, {cookie, body: {action: 'confirm'}}), 201);
  is(await claim(s.token, '432109876999', right.id), 409);
  assert.equal((await seen(s.token)).ledger.entries.filter(e => e.kind === 'payment_received').length, 1);
});

test('MON-18: when a retainer’s next month starts, its fee is owed and can be invoiced', async () => {
  const cookie = await owner({name: 'Karthik R'});
  const s = await agreed(cookie, {title: 'Monthly posts', fee: 10000, tax_pct: 18, tax_label: 'GST', deliverables: '12 posts', items: [{id: 'posts', title: 'Posts', qty: 12, unit: 'posts', price: null, acceptance: ''}],
    engagement: 'retainer', retainer: {period: 'monthly', quotas: [{item_id: 'posts', qty: 12}], carry_over: 'none', renewal: 'auto'}});
  const mine = async () => is(await call('/api/overview', {cookie}), 200).projects.find(p => p.project_id === s.project_id);
  const period = day().slice(0, 7), periods = `/api/scopes/${s.project_id}/periods`;
  is(await call(periods, {cookie, body: {action: 'open', baseline_version: 1, period}}), 201);
  is(await call(`/api/scopes/${s.project_id}/ledger`, {cookie, body: {kind: 'payment_received', baseline_version: 1, payload: {amount: 11800, method: 'upi', received: day(), reference: '', note: ''}}}), 201);
  assert.deepEqual([(await mine()).agreed_total, (await mine()).balance], [11800, 0]);
  is(await call(periods, {cookie, body: {action: 'close', baseline_version: 1, period}}), 201);
  assert.deepEqual([(await mine()).agreed_total, (await mine()).balance], [23600, 11800]);
  const due = is(await call(`/api/review/${s.token}/payments`), 200).targets.find(t => t.purpose === 'balance');
  assert.equal(due?.amount_minor ?? due?.open_minor, 1180000, 'the client can pay the second month on their link');
});
