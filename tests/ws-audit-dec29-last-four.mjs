// MON-02, the last rule the owner chose after the audit of 29 December 2026: once money is recorded, a new version
// keeps the agreement's currency. (MON-PAY-17m, INF-02 and INF-05 need no database: tests/property/audit-dec29-last-four.test.mjs;
// the switch of plans against a stand-in Razorpay is in tests/money-rules.mjs.)
// Local-only: fictional accounts on the disposable database.
import './support/ts-resolve.mjs';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {signIn, ack, localSql, requireLocalDatabase} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
requireLocalDatabase();
const {getConnection, getPool} = await import('../db/connection.mjs');
const {appendMoneyEntry} = await import('../lib/ledger-hooks.ts');
after(() => getPool().end());

const cookie = await signIn(base, `audit-last-${randomUUID()}@example.test`);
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
const today = new Date().toISOString().slice(0, 10);
const content = (over = {}) => ({title: 'TEST last four ' + randomUUID().slice(0, 6), client: 'Kaveri Foods', deliverables: 'Packaging design', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const answer = async (token, version, decision = 'approved', comment = '') => call('/api/review/' + token, {as: null, body: await ack(base, token, {decision, signer: 'Meera', comment, version})});
async function agreed(over) {
  const s = is(await call('/api/scopes', {body: content(over)}), 201).scope;
  is(await answer(s.token, 1), 200);
  return {id: s.project_id, token: s.token, P: '/api/scopes/' + s.project_id};
}
const revise = (x, version, over, as) => call(x.P, {as, body: {content: content(over), expected_version: version, supersede_agreement: true}});
const pay = (x, version, amount = 400) => call(x.P + '/ledger', {body: {kind: 'payment_received', baseline_version: version, payload: {amount, method: 'upi', received: today, note: ''}}});
const project = async x => is(await call(x.P), 200).project;

test('MON-02: until money is recorded, a new version may change the currency', async () => {
  const x = await agreed();
  assert.equal((await project(x)).currency_fixed, null);
  is(await call(x.P + '/invoices', {body: {amount: 100}}), 409); // no business name yet: nothing issued, nothing fixed
  const v2 = is(await revise(x, 1, {currency: 'USD', fee: 50}), 201).scope;
  is(await answer(v2.token, 2), 200);
  is(await pay(x, 2, 20), 201);
  assert.equal((await project(x)).currency_fixed, 'USD', 'the currency of the agreement in force, not of version 1');
});

test('MON-02: once money is recorded, a new version in another currency is refused, by the website and by an API key', async () => {
  const x = await agreed();
  is(await pay(x, 1), 201);
  assert.equal((await project(x)).currency_fixed, 'INR');
  for (const as of ['site', 'key']) {
    const refused = is(await revise(x, 1, {currency: 'USD'}, as), 409, 'currency_fixed');
    assert.equal(refused.currency, 'INR'); assert.match(refused.error, /already recorded on this project in INR/);
  }
  assert.equal(is(await call(x.P), 200).versions.length, 1, 'nothing was saved');
  const v2 = is(await revise(x, 1, {fee: 1200}), 201).scope;
  is(await answer(v2.token, 2), 200);
  is(await revise(x, 2, {currency: 'EUR'}), 409, 'currency_fixed');
  assert.equal(is(await call('/api/overview'), 200).projects.find(p => p.project_id === x.id).paid, 400, 'and the money still counts');
});

test('MON-02: every kind of recorded money fixes the currency', async () => {
  const tds = {amount_minor: 1000, currency: 'INR', credited: today};
  for (const [kind, payload] of [
    ['payment', {provider: 'razorpay', purpose: 'deposit', order_id: 'o1', payment_id: 'p-' + randomUUID(), amount: 100, currency: 'INR'}],
    ['payment_claim_confirmed', {claim_id: 'c1', method: 'upi', reference: 'UTR123456', received: today, amount_minor: 10000, currency: 'INR', note: ''}],
    ['tds_credit', tds]]) {
    const x = await agreed();
    try { await appendMoneyEntry({baseline: {project_id: x.id, version: 1}, kind, actor: kind === 'payment' ? 'system' : 'owner', ref: kind + ':TEST-' + x.id, payload}); }
    catch (e) { assert.fail(kind + ': ' + (e.message ?? e) + ' ' + JSON.stringify(e.issues ?? e.detail ?? '')); }
    is(await revise(x, 1, {currency: 'USD'}), 409, 'currency_fixed');
  }
});

test('MON-02: a version sent before the money came in cannot be approved, but can be sent back', async () => {
  const x = await agreed(), v2 = is(await revise(x, 1, {currency: 'USD', fee: 20}), 201).scope;
  assert.equal(is(await call('/api/review/' + v2.token, {as: null}), 200).currency_fixed, undefined);
  is(await pay(x, 1), 201);
  assert.equal(is(await call('/api/review/' + v2.token, {as: null}), 200).currency_fixed, 'INR', 'the client’s page says so before they fill anything in');
  const refused = is(await answer(v2.token, 2), 409, 'currency_fixed');
  assert.match(refused.error, /Request changes to get it in INR/);
  assert.deepEqual(is(await call(x.P), 200).versions.map(v => v.status), ['pending', 'approved'], 'version 1 stays the agreement');
  is(await answer(v2.token, 2, 'changes_requested', 'In rupees, please'), 200);
  const v3 = is(await revise(x, 2, {fee: 1500}), 201).scope;
  is(await answer(v3.token, 3), 200);
  const view = is(await call(x.P + '/ledger'), 200);
  assert.deepEqual([view.chain.intact, view.seal.state, view.agreement.currency], [true, 'valid', 'INR']);
});

test('MON-02: a payment written while the client’s yes waits for the project’s lock counts', async () => {
  const x = await agreed(), v2 = is(await revise(x, 1, {currency: 'USD', fee: 20}), 201).scope;
  let sent;
  await getConnection().begin(async tx => {
    await tx.unsafe('SELECT id FROM scopeflow.projects WHERE id=$1 FOR UPDATE', [x.id]);
    await tx.unsafe('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['scopeflow:project:' + x.id]);
    const body = await ack(base, v2.token, {decision: 'approved', signer: 'Meera', comment: '', version: 2});
    sent = call('/api/review/' + v2.token, {as: null, body});
    for (let i = 0; i < 100; i++) { const [w] = await getConnection().unsafe("SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock'"); if (w.n) break; await new Promise(r => setTimeout(r, 50)); }
    // Written straight into the table: only that a row for money is there matters here.
    await tx.unsafe("INSERT INTO scopeflow.ledger_entries (id,project_id,seq,kind,baseline_version,actor,payload,prev_hash,hash,created) VALUES ($1,$2,1,'payment_received',1,'owner','{\"amount\":400,\"method\":\"upi\",\"received\":\"2026-12-29\",\"reference\":\"\",\"note\":\"\"}','TEST','TEST',$3)", [randomUUID(), x.id, new Date().toISOString()]);
  });
  is(await sent, 409, 'currency_fixed');
  assert.deepEqual(is(await call(x.P), 200).versions.map(v => v.status), ['pending', 'approved']);
});

test('MON-02: a project whose versions changed currency before the rule goes on in the one it has', async () => {
  const x = await agreed();
  is(await pay(x, 1), 201);
  // As the app allowed it before: version 2 in dollars, approved over a payment in rupees.
  const v2 = is(await revise(x, 1, {fee: 1200}), 201).scope;
  is(await answer(v2.token, 2), 200);
  localSql(`BEGIN; SET LOCAL session_replication_role=replica; UPDATE versions SET content=(content::jsonb || '{"currency":"USD"}')::text WHERE project_id='${x.id}' AND version=2; COMMIT`);
  assert.equal((await project(x)).currency_fixed, 'USD');
  is(await call('/api/review/' + v2.token, {as: null}), 200);
  is(await revise(x, 2, {currency: 'USD', fee: 60}), 201);
});
