// A stronger yes: the one-time code turns on with the client's address, one code backs one answer without
// waiting between answers, and the person who is paid says whether the money arrived. Fictional data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {signIn, localSql, ack, coAck} from './support/local.mjs';
const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173', LOG = process.env.SCOPEFLOW_OTP_DEV_LOG;
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
assert.ok(LOG && process.env.SCOPEFLOW_OTP_DEV === '1', 'Run with the development code log, as in CI.');
const owner = await signIn(base, `yes-${Date.now()}@example.test`), day = () => new Date().toISOString().slice(0, 10);
async function call(path, {method, body, cookie} = {}) {
  localSql('DELETE FROM rate_limits');
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)});
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data};
}
const is = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data).slice(0, 400)); return r.data; };
const content = over => ({title: 'TEST stronger yes ' + randomUUID().slice(0, 8), client: 'Fictional Client', deliverables: '', items: [{id: 'a', title: 'Design', qty: 1, unit: '', price: 10000, acceptance: ''}], client_inputs: [], exclusions: '', fee: 10000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const create = async over => is(await call('/api/scopes', {cookie: owner, body: content(over)}), 201).scope;
const patch = (s, body) => call('/api/scopes/' + s.project_id, {method: 'PATCH', cookie: owner, body});
const settings = async s => is(await call('/api/scopes/' + s.project_id, {cookie: owner}), 200).project;
const decide = async (s, extra = {}) => call('/api/review/' + s.token, {body: {...await ack(base, s.token, {decision: 'approved', signer: 'Ada Client', comment: '', version: 1}), ...extra}});
const code = async (s, body = {}) => {
  is(await call(`/api/review/${s.token}/otp`, {body: {action: 'send', ...body}}), 200);
  const sent = readFileSync(LOG, 'utf8').trim().split('\n').map(l => JSON.parse(l)).findLast(l => l.version_id === s.id).code;
  return is(await call(`/api/review/${s.token}/otp`, {body: {action: 'verify', code: sent}}), 200).otp_session;
};
const entry = (s, kind, payload) => call(`/api/scopes/${s.project_id}/ledger`, {cookie: owner, body: {kind, baseline_version: 1, payload}});
const pay = async (s, amount, reference = '') => is(await entry(s, 'payment_received', {amount, method: 'upi', received: day(), reference, note: ''}), 201).seq;
const say = (s, body) => call(`/api/review/${s.token}/payment-answer`, {body: {signer: 'Ada Client', note: '', ...body}});

test('the code turns on with the client’s address, off again without it, and stays where the owner puts it', async () => {
  const s = await create();
  assert.equal((await settings(s)).require_otp, false);
  assert.equal(is(await patch(s, {client_email: 'ada@example.test'}), 200).project.require_otp, true);
  assert.equal(is(await decide(s), 403).code, 'otp_required');
  assert.equal(is(await patch(s, {client_email: ''}), 200).project.require_otp, false);
  is(await patch(s, {client_email: 'ada@example.test', require_otp: false}), 200);
  assert.equal(is(await patch(s, {client_email: 'ada.new@example.test'}), 200).project.require_otp, false, 'the owner’s own choice is kept');
  is(await decide(s), 200);
});

test('a setting that has nothing to do with the code is saved also while an address is still missing', async () => {
  const s = await create();
  localSql(`UPDATE scopeflow.projects SET require_otp=true, otp_chosen=true WHERE id='${s.project_id}'`); // as Enterprise accounts start
  assert.equal(is(await patch(s, {timezone: 'Asia/Kolkata'}), 200).project.timezone, 'Asia/Kolkata');
});

test('one code backs one answer, and a client with several answers does not wait between them', async () => {
  const s = await create(), seqs = [];
  is(await patch(s, {client_email: `ada-${randomUUID()}@example.test`}), 200);
  const first = await code(s);
  is(await decide(s, {otp_session: first}), 200);
  for (const title of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) seqs.push(is(await entry(s, 'change_order', {title, reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 100, days_delta: 0, revisions_delta: 0}), 201).seq);
  const answer = async (seq, otp_session) => call(`/api/review/${s.token}/change-order`, {body: await coAck(base, s.token, {seq, decision: 'approved', signer: 'Ada Client', comment: '', ...(otp_session ? {otp_session} : {})})});
  assert.equal((await answer(seqs[0], first)).data.code, 'otp_required', 'a used code is spent');
  for (const seq of seqs) is(await answer(seq, await code(s, {target: seq})), 200);
  // Codes nobody types back still make the next one wait.
  is(await entry(s, 'change_order', {title: 'Seven', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 100, days_delta: 0, revisions_delta: 0}), 201);
  is(await call(`/api/review/${s.token}/otp`, {body: {action: 'send'}}), 200);
  assert.equal(is(await call(`/api/review/${s.token}/otp`, {body: {action: 'send'}}), 429).code, 'otp_cooldown');
});

test('the person who is paid says whether the money arrived; it changes no amount and cannot be said for them', async () => {
  const s = await create({payer: 'sender'});
  is(await decide(s), 200);
  const a = await pay(s, 4000, 'UTR-TEST-1'), b = await pay(s, 6000);
  const before = is(await call('/api/review/' + s.token), 200).ledger.agreement;
  is(await say(s, {payment_seq: a, answer: 'missing', amount: 4000, note: 'Nothing in the bank yet'}), 201);
  const r = is(await say(s, {payment_seq: a, answer: 'arrived', amount: 4000}), 201);
  assert.ok(r.receipt.signature, 'the answer is sealed');
  assert.equal(is(await say(s, {payment_seq: a, answer: 'arrived', amount: 4000}), 200).receipt.entry_seq, r.receipt.entry_seq, 'pressed twice: the first receipt');
  assert.match(is(await say(s, {payment_seq: a, answer: 'missing', amount: 4000}), 409).error, /already confirmed/);
  assert.equal(is(await say(s, {payment_seq: b, answer: 'arrived', amount: 5999}), 409).code, 'payment_changed');
  is(await say(s, {payment_seq: 999, answer: 'arrived', amount: 1}), 409);
  assert.ok((await entry(s, 'payment_answer', {payment_seq: b, answer: 'arrived', on: day(), note: '', signer: 'Ada Client'})).status >= 400, 'the owner cannot answer');
  const {ledger} = is(await call('/api/review/' + s.token), 200);
  assert.deepEqual([ledger.agreement.fee, ledger.agreement.paid], [before.fee, before.paid]);
  assert.deepEqual(ledger.entries.filter(e => e.kind === 'payment_answer').map(e => [e.actor, e.payload.answer]), [['client', 'missing'], ['client', 'arrived']]);
  is(await say(s, {payment_seq: b, answer: 'missing', amount: 6000, note: ''}), 201);
  const card = is(await call('/api/overview', {cookie: owner}), 200).projects.find(p => p.project_id === s.project_id);
  assert.equal(card.payment_missing, true, 'the owner sees it on the project');
});

test('where the client pays, there is nothing for them to confirm', async () => {
  const s = await create();
  is(await decide(s), 200);
  const seq = await pay(s, 4000);
  assert.match(is(await say(s, {payment_seq: seq, answer: 'arrived', amount: 4000}), 400).error, /the client pays/);
});
