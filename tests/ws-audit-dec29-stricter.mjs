// The three stricter rules the owner chose after the audit of 29 December 2026: LEFT-4 (retainer months from before the
// approval), SEC-10 (what an API key may not do) and REC-23 (a yes to a change needs proof of what was shown).
// Local-only: fictional accounts on the disposable database.
import './support/ts-resolve.mjs';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {signIn, ack, coAck, localSql, requireLocalDatabase} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
requireLocalDatabase();
const {getPool} = await import('../db/connection.mjs');
after(() => getPool().end());

const q = s => "'" + String(s).replaceAll("'", "''") + "'";
const rows = command => localSql(command)[0].results;
const cookie = await signIn(base, `audit-stricter-${randomUUID()}@example.test`);
/** `as`: the owner's website session, their API key, or nobody (the client's link). */
async function call(path, {method, body, as = 'site'} = {}) {
  localSql('DELETE FROM rate_limits');
  const headers = {Origin: base, ...(as === 'site' ? {Cookie: cookie} : as === 'key' ? {Authorization: 'Bearer ' + key} : {}), ...(body ? {'Content-Type': 'application/json'} : {})};
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers, body: body && JSON.stringify(body)});
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data};
}
const is = (r, status, code) => { assert.deepEqual([r.status, code && r.data.code], [status, code], JSON.stringify(r.data).slice(0, 400)); return r.data; };
const key = is(await call('/api/key', {method: 'POST'}), 200).token;

const day = (n = 0) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10), month = day().slice(0, 7);
const shift = (period, n) => { const [y, m] = period.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const content = (over = {}) => ({title: 'TEST stricter ' + randomUUID().slice(0, 6), client: 'Kaveri Foods', deliverables: 'Packaging design', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const posts = (over = {}) => content({items: [{id: 'post', title: 'Post', qty: 10, unit: 'posts', price: null, acceptance: '', unit_price: 100}], engagement: 'retainer', retainer: {period: 'monthly', quotas: [{item_id: 'post', qty: 10}], carry_over: 'none', renewal: 'manual', ...over}});
const approve = async (token, version = 1) => is(await call('/api/review/' + token, {as: null, body: await ack(base, token, {decision: 'approved', signer: 'Meera', comment: '', version})}), 200);
async function agreed(over) {
  const s = is(await call('/api/scopes', {body: over ?? content()}), 201).scope;
  await approve(s.token);
  return {id: s.project_id, token: s.token, P: '/api/scopes/' + s.project_id};
}
/** Moves an approval into the past, as if the client had said yes then (the signature is not what is tested here). */
const approvedOn = (x, version, at) => localSql(`BEGIN; SET LOCAL session_replication_role=replica; UPDATE versions SET decided=${q(at)} WHERE project_id=${q(x.id)} AND version=${version}; COMMIT`);
const period = (x, version, body) => call(x.P + '/periods', {body: {baseline_version: version, ...body}});
const months = x => rows(`SELECT payload::jsonb->>'period' AS period FROM ledger_entries WHERE project_id=${q(x.id)} AND kind='period_open' ORDER BY seq`).map(r => r.period);

// ---- LEFT-4 -----------------------------------------------------------------------------------------------------
test('LEFT-4: a month before the client approved the retainer cannot be started, and adds no fee', async () => {
  const x = await agreed(posts()), before = shift(month, -1);
  const refused = is(await period(x, 1, {action: 'open', period: before}), 400, 'before_retainer');
  assert.match(refused.error, new RegExp(`approved this retainer in ${month}, so ${before} cannot be started`));
  is(await period(x, 1, {action: 'open', period: shift(month, -14)}), 400, 'before_retainer');
  assert.deepEqual(months(x), []);
  is(await period(x, 1, {action: 'open', period: month}), 201);
  assert.equal(is(await call(x.P + '/ledger'), 200).agreement.fee, 1000, 'one month, one fee');
});

test('LEFT-4: work dated just before the approval does not start the month before it', async () => {
  const x = await agreed(posts());
  // Approved on the 1st: the day of slack for time zones reaches into the month before.
  approvedOn(x, 1, month + '-01T09:00:00.000Z');
  const last = new Date(Date.parse(month + '-01T00:00:00Z') - 86400_000).toISOString().slice(0, 10);
  const r = await period(x, 1, {action: 'usage', item_id: 'post', qty: 1, date: last, note: ''});
  assert.equal(r.status, 400, JSON.stringify(r.data)); assert.deepEqual(months(x), []);
});

test('LEFT-4: the first retainer the client approved counts, also after a newer version', async () => {
  const x = await agreed(posts()), two = shift(month, -2);
  approvedOn(x, 1, two + '-10T09:00:00.000Z');
  const s = is(await call(x.P, {body: {content: posts(), expected_version: 1}}), 201).scope; await approve(s.token, 2);
  is(await period(x, 2, {action: 'open', period: shift(month, -3)}), 400, 'before_retainer');
  is(await period(x, 2, {action: 'open', period: two}), 201);
});

test('LEFT-4: the month is read in the project’s time zone', async () => {
  const x = await agreed(posts());
  is(await call(x.P, {method: 'PATCH', body: {timezone: 'Asia/Kolkata'}}), 200);
  approvedOn(x, 1, shift(month, -1) + '-01T20:00:00.000Z'); // the 2nd in India, same month
  is(await period(x, 1, {action: 'open', period: shift(month, -1)}), 201);
  const y = await agreed(posts());
  is(await call(y.P, {method: 'PATCH', body: {timezone: 'Asia/Kolkata'}}), 200);
  const end = new Date(Date.parse(month + '-01T00:00:00Z') - 3 * 3600_000).toISOString(); // 21:00 UTC on the last day is the 1st in India
  approvedOn(y, 1, end);
  is(await period(y, 1, {action: 'open', period: shift(month, -1)}), 400, 'before_retainer');
});

test('LEFT-4: an early month already on the record stays, and can still be closed', async () => {
  const x = await agreed(posts({renewal: 'auto'})), early = shift(month, -3);
  // As the app wrote it before this rule.
  const {loadLedger, appendEntry} = await import('../lib/ledger-server.ts'), {periodBounds} = await import('../lib/retainer.ts'), old = await loadLedger(x.id);
  await appendEntry({baseline: old.baseline, expectedHead: old.head, kind: 'period_open', payload: {period: early, ...periodBounds(early), quotas: [{item_id: 'post', qty: 10, carried: 0}]}, actor: 'owner', ref: `period_open:1:${early}`});
  is(await period(x, 1, {action: 'close', period: early}), 201);
  assert.deepEqual(months(x), [early], 'renewal does not start another month from before the approval');
  const view = is(await call(x.P + '/ledger'), 200);
  assert.deepEqual([view.chain.intact, view.seal.state, view.agreement.retainer.periods.length], [true, 'valid', 1]);
  is(await period(x, 1, {action: 'open', period: month}), 201);
});

// ---- SEC-10 -----------------------------------------------------------------------------------------------------
const patch = (x, as, body) => call(x.P, {method: 'PATCH', as, body});
test('SEC-10: an API key may place a legal hold, never lift one', async () => {
  const x = await agreed();
  assert.equal(is(await patch(x, 'key', {legal_hold: false}), 200).project.legal_hold, false, 'nothing to lift');
  assert.equal(is(await patch(x, 'key', {legal_hold: true, legal_hold_reason: 'Dispute'}), 200).project.legal_hold, true);
  const refused = is(await patch(x, 'key', {legal_hold: false}), 403, 'session_required');
  assert.match(refused.error, /cannot lift a legal hold/);
  is(await patch(x, 'key', {legal_hold: false, archived: true}), 403, 'session_required');
  const now = is(await call(x.P), 200).project;
  assert.deepEqual([now.legal_hold, now.legal_hold_reason, now.archived], [true, 'Dispute', null], 'nothing of the refused call was done');
  assert.equal(is(await patch(x, 'site', {legal_hold: false}), 200).project.legal_hold, false, 'the owner lifts it on the website');
});

test('SEC-10: an API key may keep a project’s records longer, never for less time', async () => {
  const x = await agreed(); // no period of its own: the account's or the server's applies (180 days here)
  is(await patch(x, 'key', {retention_days: 30}), 403, 'session_required');
  assert.equal(is(await patch(x, 'key', {retention_days: 400}), 200).project.retention_days, 400);
  is(await patch(x, 'key', {retention_days: 399}), 403, 'session_required');
  is(await patch(x, 'key', {retention_days: null}), 403, 'session_required');
  is(await patch(x, 'key', {retention_days: 400, archived: false}), 200);
  assert.equal(is(await call(x.P), 200).project.retention_days, 400);
  assert.equal(is(await patch(x, 'site', {retention_days: 30}), 200).project.retention_days, 30);
});

test('SEC-10: an API key cannot shorten the account’s periods, and no address is removed by trying', async () => {
  const x = await agreed(), ip = () => JSON.parse(rows(`SELECT decision_context FROM versions WHERE project_id=${q(x.id)}`)[0].decision_context).ip;
  approvedOn(x, 1, new Date(Date.now() - 20 * 86400_000).toISOString());
  const before = ip(); assert.notEqual(before, 'redacted');
  const settings = is(await call('/api/settings'), 200).settings, put = (as, over) => call('/api/settings', {method: 'PUT', as, body: {...settings, ...over}});
  is(await put('key', {context_retention_days: 1}), 403, 'session_required');
  is(await put('key', {draft_expiry_days: 7}), 403, 'session_required');
  assert.equal(ip(), before);
  assert.deepEqual(is(await call('/api/settings'), 200).settings, settings, 'nothing was saved');
  // Wording and longer periods are still an API key's to change; then the longer ones are what counts.
  assert.equal(is(await put('key', {context_retention_days: 900, default_exclusions: 'Print'}), 200).settings.context_retention_days, 900);
  is(await put('key', {context_retention_days: null}), 403, 'session_required');
  is(await put('site', {context_retention_days: 900, draft_expiry_days: 60}), 200);
  is(await put('key', {context_retention_days: 900, draft_expiry_days: 30}), 403, 'session_required');
  is(await put('key', {context_retention_days: 900, draft_expiry_days: 90}), 200);
  is(await put('site', {context_retention_days: 10}), 200);
  assert.equal(ip(), 'redacted', 'the owner’s own shorter period works at once');
});

// ---- REC-23 -----------------------------------------------------------------------------------------------------
const change = async x => is(await call(x.P + '/ledger', {body: {kind: 'change_order', baseline_version: 1, payload: {title: 'Extra page', fee_delta: 500}}}), 201).seq;
const answer = (x, body) => call(`/api/review/${x.token}/change-order`, {as: null, body: {signer: 'Meera', comment: '', ...body}});
const ledger = async x => is(await call(x.P + '/ledger'), 200);
test('REC-23: a yes to a change counts only with proof of what the client saw', async () => {
  const x = await agreed(), seq = await change(x), yes = {seq, decision: 'approved'};
  is(await answer(x, yes), 400, 'co_proof_required');
  is(await answer(x, {...yes, acknowledged: true}), 400, 'co_proof_required');
  is(await answer(x, {...yes, co_sha256: 'a'.repeat(64)}), 400, 'co_proof_required');
  is(await answer(x, {...yes, acknowledged: true, co_sha256: 'a'.repeat(64)}), 409, 'co_changed');
  assert.deepEqual([(await ledger(x)).agreement.fee, (await ledger(x)).agreement.pending], [1000, 1], 'nothing was agreed');
  const receipt = is(await answer(x, await coAck(base, x.token, yes)), 200).receipt;
  assert.equal(receipt.proof_recorded, true);
  assert.equal((await ledger(x)).agreement.fee, 1500);
});

test('REC-23: a no may come without proof', async () => {
  const x = await agreed(), seq = await change(x);
  assert.equal(is(await answer(x, {seq, decision: 'declined', comment: 'Too much'}), 200).receipt.proof_recorded, false);
  const now = await ledger(x);
  assert.deepEqual([now.agreement.fee, now.agreement.change_orders[0].status], [1000, 'declined']);
});

test('REC-23: a yes recorded before the rule still stands and verifies', async () => {
  const x = await agreed(), seq = await change(x);
  const {loadLedger, appendEntry} = await import('../lib/ledger-server.ts'), old = await loadLedger(x.id);
  await appendEntry({baseline: old.baseline, expectedHead: old.head, kind: 'settle', payload: {ref_seq: seq, outcome: 'approved', signer: 'Meera', comment: ''}, actor: 'client', ref: 'settle:' + seq, context: '{"channel":"review_link"}'});
  const now = await ledger(x);
  assert.deepEqual([now.agreement.fee, now.agreement.change_orders[0].status, now.chain.intact, now.seal.state], [1500, 'approved', true, 'valid']);
  is(await answer(x, await coAck(base, x.token, {seq, decision: 'approved'})), 409);
});
