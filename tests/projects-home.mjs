// The Projects home on a real account: every project is listed however many there are, and what a client
// did (reported a payment, refused a delivery) is known there. Local-only: fictional accounts.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {signIn, ack, localSql} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
async function call(path, {method, body, cookie} = {}) {
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)});
  return {status: r.status, data: await r.json().catch(() => null)};
}
const is = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data).slice(0, 400)); return r.data; };
const scope = (over = {}) => ({title: 'Projects home fixture', client: 'Fictional Foods', deliverables: 'Packaging design', exclusions: '', fee: 1000, currency: 'INR', revisions: 1, due: '', notes: '', ...over});
const agreed = async cookie => {
  const s = is(await call('/api/scopes', {cookie, body: scope()}), 201).scope;
  is(await call('/api/review/' + s.token, {body: await ack(base, s.token, {decision: 'approved', signer: 'Ada Client', comment: '', version: 1})}), 200);
  return s;
};

test('an account with more than 100 projects can reach every one of them, once', async () => {
  const cookie = await signIn(base, `home-${randomUUID()}@example.test`), first = is(await call('/api/scopes', {cookie, body: scope()}), 201).scope, tag = randomUUID().slice(0, 8);
  // 204 copies of one real project; three of them share a creation time, so the order needs its tie-break.
  localSql(`INSERT INTO scopeflow.projects SELECT (jsonb_populate_record(p,jsonb_build_object('id','${tag}-'||n,'created',to_char(timestamp '2026-01-01' + (n/3)*interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))).* FROM scopeflow.projects p,generate_series(1,204) n WHERE p.id='${first.project_id}'`);
  localSql(`INSERT INTO scopeflow.versions SELECT (jsonb_populate_record(v,jsonb_build_object('id','${tag}-v'||n,'project_id','${tag}-'||n,'token',md5('${tag}'||n)||md5(n::text)))).* FROM scopeflow.versions v,generate_series(1,204) n WHERE v.project_id='${first.project_id}'`);
  const seen = [];
  for (let before = null, page = 0; page < 5; page++) {
    const r = is(await call('/api/scopes' + (before ? '?before=' + encodeURIComponent(before) : ''), {cookie}), 200);
    assert.ok(r.scopes.length <= 100);
    seen.push(...r.scopes.map(s => s.project_id));
    before = r.next;
    if (!before) break;
  }
  assert.equal(seen.length, 205);
  assert.equal(new Set(seen).size, 205, 'none is listed twice');
  assert.equal(is(await call('/api/overview', {cookie}), 200).projects.length, 205, 'the totals cover them all');
  // The cursor is looked up among the caller's own projects: another account's id gives nothing away.
  const other = await signIn(base, `home-${randomUUID()}@example.test`);
  assert.deepEqual(is(await call('/api/scopes?before=' + first.project_id, {cookie: other}), 200).scopes, []);
});

test('the overview carries the payment a client reported and the delivery they refused, until each is settled', async () => {
  const cookie = await signIn(base, `home-${randomUUID()}@example.test`), s = await agreed(cookie);
  const mine = async () => is(await call('/api/overview', {cookie}), 200).projects.find(p => p.project_id === s.project_id);
  let p = await mine();
  assert.equal(p.claims, null); assert.equal(!!p.delivery_objected, false);
  const claim = is(await call(`/api/review/${s.token}/payment-claim`, {body: {purpose: 'balance', amount_minor: 100000, method: 'upi', utr: '412356789012', payer_name: 'Ada Client'}}), 201);
  const day = new Date().toISOString().slice(0, 10), ledger = `/api/scopes/${s.project_id}/ledger`;
  const d = is(await call(ledger, {cookie, body: {kind: 'delivery', baseline_version: 1, payload: {delivered: day, note: ''}}}), 201);
  is(await call(`/api/review/${s.token}/delivery`, {body: {delivery_seq: d.seq, answer: 'objected', signer: 'Ada Client', comment: 'Two sizes are missing', delivered: day}}), 201);
  p = await mine();
  assert.equal(p.claims.count, 1); assert.equal(p.claims.amount, 1000); assert.equal(p.claims.currency, 'INR');
  assert.equal(!!p.delivery_objected, true);
  is(await call(ledger, {cookie, body: {kind: 'delivery', baseline_version: 1, payload: {delivered: day, note: 'With the two sizes'}}}), 201);
  assert.equal(!!(await mine()).delivery_objected, false, 'delivered again: it waits for the client now');
  assert.ok(claim);
});

test('the overview says whose turn an open question is, and what is late', async () => {
  const cookie = await signIn(base, `home-${randomUUID()}@example.test`), s = await agreed(cookie), quiet = await agreed(cookie);
  const find = async id => is(await call('/api/overview', {cookie}), 200).projects.find(p => p.project_id === id);
  const ask = topic => call(`/api/scopes/${s.project_id}/side`, {cookie, body: {kind: 'point', payload: {topic, text: 'Is that all right?', wants_price: false, options: []}}});
  is(await ask('Paper'), 201); is(await ask('Ink'), 201);
  let p = await find(s.project_id);
  assert.deepEqual([p.points_you, p.points_them], [0, 2], 'asked: it waits for the client');
  p = await find(quiet.project_id);
  assert.deepEqual([p.points_you, p.points_them, p.late], [undefined, undefined, undefined], 'another agreement is not touched by it');

  // An invoice whose date passed nine days ago, inserted directly: one cannot be backdated through the API.
  const ago = n => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10), q = v => `'${String(v).replaceAll("'", "''")}'`;
  const content = {number: 'OLD-1', issued: ago(39), due: ago(9), seller: {name: 'Ada', address: '', tax_id: '', payment_details: ''}, client: {name: 'Fictional Foods', email: ''}, project: {id: s.project_id, title: 'Projects home fixture', version: 1}, currency: 'INR', line: {description: 'Work', amount: 1000}, tax: null, total: 1000, agreement: {total: 1000, paid_before: 0, balance_before: 1000, balance_after: 0}, payment_terms: ''};
  localSql(`INSERT INTO scopeflow.invoices (id,owner,project_id,seq,number,version,amount,currency,issued,content) SELECT ${q(randomUUID())},owner,id,1,'OLD-1',1,1000,'INR',${q(ago(39) + 'T10:00:00Z')},${q(JSON.stringify(content))} FROM scopeflow.projects WHERE id=${q(s.project_id)}`);
  assert.deepEqual((await find(s.project_id)).late, {amount: 1000, days: 9});
  const ledger = `/api/scopes/${s.project_id}/ledger`, today = new Date().toISOString().slice(0, 10);
  is(await call(ledger, {cookie, body: {kind: 'payment_received', baseline_version: 1, payload: {amount: 1000, method: 'upi', received: today, reference: '412356789013', note: ''}}}), 201);
  assert.equal((await find(s.project_id)).late, undefined, 'paid: nothing is late');
});
