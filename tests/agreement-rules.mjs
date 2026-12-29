// AGR-01…AGR-08: which version is the agreement, what a newer version changes, and who accepts a delivery.
// Local-only: fictional accounts on the disposable database.
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import './support/ts-resolve.mjs';
import {signIn, ack, coAck, localSql} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const day = (n = 0) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
let owner, stranger;
before(async () => { owner = await signIn(base, `agreement-${Date.now()}@example.test`); stranger = await signIn(base, `agreement-other-${Date.now()}@example.test`); });

async function call(path, {method, body, cookie} = {}) {
  localSql('DELETE FROM rate_limits');
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)});
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data};
}
const is = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data).slice(0, 400)); return r.data; };
const content = (over = {}) => ({title: 'Agreement rules fixture', client: 'Fictional Client', deliverables: '', items: [{id: 'a', title: 'Design', qty: 1, unit: '', price: 6000, acceptance: ''}, {id: 'b', title: 'Build', qty: 1, unit: '', price: 4000, acceptance: ''}], client_inputs: [{id: 'logo', title: 'Logo files', due: ''}], exclusions: 'none', fee: 10000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const co = {title: 'Extra page', reason: '', request_quote: '', add_items: [{id: 'c1', title: 'Extra page', price: 2000}], remove_item_ids: [], fee_delta: 2000, days_delta: 0, revisions_delta: 0};

async function agreed(over, client_email) {
  const s = is(await call('/api/scopes', {cookie: owner, body: content(over)}), 201).scope;
  if (client_email) is(await call('/api/scopes/' + s.project_id, {method: 'PATCH', cookie: owner, body: {client_email, require_otp: false}}), 200);
  await decide(s.token, 1);
  return {id: s.project_id, token: s.token, versionId: s.id};
}
const decide = async (token, version, decision = 'approved') => is(await call('/api/review/' + token, {body: await ack(base, token, {decision, signer: 'Ada Client', comment: decision === 'approved' ? '' : 'Not this price', version})}), 200);
const revise = async (id, from, over = {fee: 12000}, extra = {supersede_agreement: true}) => call('/api/scopes/' + id, {cookie: owner, body: {expected_version: from, content: content(over), ...extra}});
const entry = (id, version, kind, payload, extra = {}) => call(`/api/scopes/${id}/ledger`, {cookie: owner, body: {kind, baseline_version: version, payload, ...extra}});
const paid = (id, version, amount) => entry(id, version, 'payment_received', {amount, method: 'upi', received: day(), reference: 'UTR' + randomUUID().slice(0, 8), note: ''});
const settle = async (token, seq, decision = 'approved') => call(`/api/review/${token}/change-order`, {body: await coAck(base, token, {seq, decision, signer: 'Ada Client', comment: decision === 'approved' ? '' : 'No'})});
const answer = (token, body) => call(`/api/review/${token}/delivery`, {body: {answer: 'accepted', signer: 'Ada Client', comment: '', delivered: day(), ...body}});

test('AGR-03: while a new version waits for the client, the signed one stays in force; only its text is frozen', async () => {
  const p = await agreed({deposit_pct: 50});
  const pending = is(await entry(p.id, 1, 'change_order', co), 201).seq;
  is(await paid(p.id, 1, 5000), 201);
  const v2 = is(await revise(p.id, 1), 201).scope;

  // Money, rounds and withdrawals go on.
  is(await paid(p.id, 1, 1000), 201);
  is(await entry(p.id, 1, 'revision_round', {feedback_date: day(), note: ''}), 201);
  const view = is(await call(`/api/scopes/${p.id}/ledger`, {cookie: owner}), 200);
  assert.deepEqual([view.open, view.baseline.version, view.superseding], [true, 1, {version: 2, status: 'pending'}]);

  // The client still has their agreement, deposit, payment details and statement on the first link.
  const review = is(await call('/api/review/' + p.token), 200);
  assert.equal(review.ledger?.waiting_version, 2);
  assert.equal(review.scope.in_force, 1);
  assert.ok(review.deposit, 'the deposit is still shown');
  is(await call(`/api/review/${p.token}/payments`), 200);

  // AGR-10: version 2 says what it replaces and that the money paid (5,000 and 1,000) carries over.
  const next = is(await call('/api/review/' + v2.token), 200).replaces;
  assert.deepEqual([next?.version, next?.paid], [1, 6000]);
  assert.equal(review.replaces, undefined);

  // A change to the text would be dropped by approving version 2, so both sides are told to wait.
  assert.equal(is(await entry(p.id, 1, 'change_order', co), 409).code, 'newer_version_pending');
  const wait = is(await settle(p.token, pending), 409);
  assert.equal(wait.code, 'newer_version_pending'); assert.match(wait.error, /Version 2/);
  is(await entry(p.id, 1, 'settle', {ref_seq: pending, outcome: 'withdrawn'}), 201);

  // Approving version 2 replaces version 1, and only then.
  await decide(v2.token, 2);
  is(await paid(p.id, 1, 100), 409);
  is(await paid(p.id, 2, 100), 201);
  const old = is(await call('/api/review/' + p.token), 200);
  assert.deepEqual([old.ledger, old.scope.in_force], [null, 2]);
  is(await call(`/api/review/${p.token}/payments`), 409);
});

test('AGR-03: a version the client sent back leaves the signed one fully in force', async () => {
  const p = await agreed();
  const v2 = is(await revise(p.id, 1), 201).scope;
  await decide(v2.token, 2, 'changes_requested');
  const seq = is(await entry(p.id, 1, 'change_order', co), 201).seq;
  assert.equal(is(await settle(p.token, seq), 200).status, 'approved');
  is(await paid(p.id, 1, 12000), 201);
  const overview = is(await call('/api/overview', {cookie: owner}), 200).projects.find(x => x.project_id === p.id);
  assert.deepEqual([overview.version, overview.in_force, overview.agreed_fee, overview.paid, overview.balance], [2, 1, 12000, 12000, 0]);
});

test('AGR-02: money paid under version 1 can be refunded under version 2, and never more than was paid', async () => {
  const p = await agreed();
  is(await paid(p.id, 1, 4000), 201);
  await decide(is(await revise(p.id, 1), 201).scope.token, 2);
  const refund = amount => entry(p.id, 2, 'refund', {amount, method: 'upi', refunded: day(), reference: '', note: ''});
  assert.equal(is(await refund(4000.01), 400).code, 'refund_exceeds_paid');
  is(await refund(4000), 201);
  assert.equal(is(await refund(0.01), 400).code, 'refund_exceeds_paid');
});

test('AGR-04: replacing an agreement with recorded entries is confirmed also when a refused version came between', async () => {
  const p = await agreed();
  is(await paid(p.id, 1, 4000), 201);
  await decide(is(await revise(p.id, 1), 201).scope.token, 2, 'changes_requested');
  const blocked = is(await revise(p.id, 2, {fee: 9000}, {}), 409);
  assert.deepEqual([blocked.code, blocked.agreement_version, blocked.ledger_entries], ['agreement_has_ledger', 1, 1]);
  is(await revise(p.id, 2, {fee: 9000}), 201);
});

test('AGR-05: the creator records a delivery; only the client can accept it or object, on their own link', async () => {
  const p = await agreed(), other = await agreed();
  is(await call(`/api/scopes/${p.id}/acceptance`, {cookie: owner, body: {delivered_on: day(), evidence: 'Files in the shared folder'}}), 201);
  const seq = is(await call(`/api/scopes/${p.id}/ledger`, {cookie: owner}), 200).entries.find(e => e.kind === 'delivery')?.seq;
  assert.ok(seq, 'the delivery is a signed entry');

  // The creator cannot sign for the client, and another client's link cannot answer.
  is(await entry(p.id, 1, 'delivery_accepted', {accepted: day(), delivery_seq: seq, signer: 'Ada Client'}), 400);
  is(await entry(p.id, 1, 'delivery_objected', {delivery_seq: seq, objected: day(), reason: 'forged', signer: 'Ada Client'}), 400);
  is(await answer(other.token, {delivery_seq: seq}), 409);
  is(await answer('0'.repeat(64), {delivery_seq: seq}), 404);
  is(await answer(p.token, {delivery_seq: seq, delivered: day(-1)}), 409);

  // Object, then accept once it is fixed; a repeated tap gets the same receipt.
  is(await answer(p.token, {delivery_seq: seq, answer: 'objected'}), 400);
  is(await answer(p.token, {delivery_seq: seq, answer: 'objected', comment: 'The mobile page is missing'}), 201);
  const first = is(await answer(p.token, {delivery_seq: seq}), 201), again = is(await answer(p.token, {delivery_seq: seq}), 200);
  assert.deepEqual([again.replayed, again.receipt], [true, first.receipt]);
  is(await answer(p.token, {delivery_seq: seq, answer: 'objected', comment: 'Changed my mind'}), 409);
  const review = is(await call('/api/review/' + p.token), 200);
  assert.deepEqual(review.ledger.entries.map(e => [e.kind, e.actor]), [['delivery', 'owner'], ['delivery_objected', 'client'], ['delivery_accepted', 'client']]);
  assert.equal(review.ledger.seal.state, 'valid');
  const money = is(await call(`/api/scopes/${p.id}/acceptance`, {cookie: owner}), 200);
  assert.deepEqual([money.acceptance.day, money.acceptance.basis], [day(), 'objection_removed']);
  is(await call(`/api/scopes/${p.id}/acceptance`, {cookie: stranger}), 404);

  // Two things handed over on one day are two deliveries; pressing the button twice is not.
  is(await entry(p.id, 1, 'delivery', {delivered: day(), note: 'Banner files'}), 201);
  assert.match(is(await entry(p.id, 1, 'delivery', {delivered: day(), note: 'Banner files'}), 400).error, /already on the record/);
});

test('AGR-05: what the creator says about an acceptance is labelled as their statement, and a required code covers the answer', async () => {
  const p = await agreed({}, 'ada.client@example.test');
  is(await call(`/api/scopes/${p.id}/acceptance`, {cookie: owner, body: {delivered_on: day(), accepted_on: day()}}), 201);
  const {describeEntry} = await import('../lib/ledger.ts');
  const entries = is(await call('/api/review/' + p.token), 200).ledger.entries;
  assert.match(describeEntry(entries.find(e => e.kind === 'delivery_accepted'), 'INR', []), /^The creator recorded that the client accepted/);
  is(await call('/api/scopes/' + p.id, {method: 'PATCH', cookie: owner, body: {require_otp: true}}), 200);
  const seq = entries.find(e => e.kind === 'delivery').seq;
  assert.equal(is(await answer(p.token, {delivery_seq: seq}), 403).code, 'otp_required');
  const log = process.env.SCOPEFLOW_OTP_DEV_LOG;
  assert.ok(log && process.env.SCOPEFLOW_OTP_DEV === '1', 'Run with the development code log, as in CI.');
  is(await call(`/api/review/${p.token}/otp`, {body: {action: 'send', purpose: 'delivery'}}), 200);
  const code = existsSync(log) && readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)).findLast(l => l.version_id === p.versionId).code;
  const {otp_session} = is(await call(`/api/review/${p.token}/otp`, {body: {action: 'verify', code}}), 200);
  is(await answer(p.token, {delivery_seq: seq, otp_session}), 201);
});

test('AGR-06: a retainer period cannot be opened further ahead than next month', async () => {
  const p = await agreed({items: [{id: 'post', title: 'Post', qty: 12, unit: 'posts', price: 10000, acceptance: ''}], engagement: 'retainer', retainer: {period: 'monthly', quotas: [{item_id: 'post', qty: 12}], renewal: 'auto', carry_over: 'none'}});
  const open = period => call(`/api/scopes/${p.id}/periods`, {cookie: owner, body: {action: 'open', baseline_version: 1, period}});
  const refused = is(await open('2099-01'), 400);
  assert.match(refused.error, /next month/);
  is(await open(day().slice(0, 7)), 201);
});

test('AGR-07: client material that arrived before the approval can be recorded', async () => {
  const p = await agreed();
  is(await entry(p.id, 1, 'client_input', {input_id: 'logo', received: day(-9), shift: false, note: ''}), 201);
});

test('AGR-08: the same change-order answer sent twice returns the first receipt', async () => {
  const p = await agreed();
  const seq = is(await entry(p.id, 1, 'change_order', co), 201).seq;
  const first = is(await settle(p.token, seq), 200), again = is(await settle(p.token, seq), 200);
  assert.deepEqual([again.replayed, again.receipt.hash], [true, first.receipt.hash]);
  is(await settle(p.token, seq, 'declined'), 409);
});
