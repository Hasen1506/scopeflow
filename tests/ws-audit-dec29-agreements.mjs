// Audit of 29 December 2026, the agreements area: what only the server and the database can show (locks, replays,
// what the client signed, one write or none). Local-only: fictional accounts on the disposable database.
// The rules themselves are in tests/property/audit-dec29-agreements.test.mjs.
import './support/ts-resolve.mjs';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {signIn, ack, localSql} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const {getConnection, getPool} = await import('../db/connection.mjs');
after(() => getPool().end());

const q = s => "'" + String(s).replaceAll("'", "''") + "'";
const rows = command => localSql(command)[0].results;
const day = (n = 0) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10), month = day().slice(0, 7);
const nextMonth = (() => { const [y, m] = month.split('-').map(Number); return `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`; })();
let cookie;
async function call(path, {method, body} = {}, as = cookie) {
  localSql('DELETE FROM rate_limits');
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {Origin: base, ...(as ? {Cookie: as} : {}), ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)});
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data};
}
const is = (r, status, code) => { assert.deepEqual([r.status, code && r.data.code], [status, code], JSON.stringify(r.data).slice(0, 400)); return r.data; };
const content = (over = {}) => ({title: 'TEST audit agreements ' + randomUUID().slice(0, 6), client: 'Kaveri Foods', deliverables: 'Packaging design', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const posts = over => content({items: [{id: 'post', title: 'Post', qty: 10, unit: 'posts', price: null, acceptance: '', unit_price: 100}], engagement: 'retainer', retainer: {period: 'monthly', quotas: [{item_id: 'post', qty: 10}], carry_over: 'cap', renewal: 'manual'}, ...over});
const approve = async (token, version = 1) => is(await call('/api/review/' + token, {body: await ack(base, token, {decision: 'approved', signer: 'Meera', comment: '', version})}, null), 200);
async function draft(over) {
  cookie ??= await signIn(base, `audit-agreements-${randomUUID()}@example.test`);
  const s = is(await call('/api/scopes', {body: over ?? content()}), 201).scope;
  return {id: s.project_id, token: s.token, versionId: s.id, P: '/api/scopes/' + s.project_id};
}
async function agreed(over) { const x = await draft(over); await approve(x.token); return x; }
const revise = (x, over, extra = {supersede_agreement: true}) => call(x.P, {body: {content: over, expected_version: 1, ...extra}});
async function replaced(x, over) { const s = is(await revise(x, over), 201).scope; await approve(s.token, 2); return s.token; }
const kinds = x => rows(`SELECT kind,actor FROM ledger_entries WHERE project_id=${q(x.id)} ORDER BY seq`).map(r => `${r.actor}:${r.kind}`);
const copies = x => rows(`SELECT delivered_on,accepted_on,objection_on,evidence FROM delivery_acceptances WHERE project_id=${q(x.id)} ORDER BY created`);
const answer = (x, body) => call(`/api/review/${x.token}/delivery`, {body: {answer: 'accepted', signer: 'Meera', comment: '', delivered: day(), ...body}}, null);
const deliverySeq = x => rows(`SELECT max(seq) AS seq FROM ledger_entries WHERE project_id=${q(x.id)} AND kind='delivery'`)[0].seq;

/** Holds the project lock, lets `request` reach it, runs `meanwhile` inside, then lets go and returns the answer. */
async function during(x, request, meanwhile) {
  let sent;
  await getConnection().begin(async tx => {
    await tx.unsafe('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['scopeflow:project:' + x.id]);
    sent = request();
    let waiting = 0;
    for (let i = 0; i < 100 && !waiting; i++) { await new Promise(r => setTimeout(r, 50)); [{n: waiting}] = await getConnection().unsafe("SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()"); }
    assert.ok(waiting, 'the request waits for the project lock');
    await meanwhile(tx);
  });
  return sent;
}
/** An entry somebody else wrote at that moment. */
const anotherEntry = x => async tx => {
  const [last] = await tx.unsafe('SELECT seq,hash FROM scopeflow.ledger_entries WHERE project_id=$1 ORDER BY seq DESC LIMIT 1', [x.id]);
  await tx.unsafe('INSERT INTO scopeflow.ledger_entries (id,project_id,seq,kind,baseline_version,actor,payload,prev_hash,hash,created) VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8,$9)',
    [randomUUID(), x.id, (last?.seq ?? 0) + 1, 'revision_round', 'owner', JSON.stringify({feedback_date: day(), note: ''}), last?.hash ?? '0'.repeat(64), randomUUID().replaceAll('-', '').repeat(2), new Date().toISOString()]);
};
/** Runs `fn` while the database refuses every insert into `table` that matches `when`. */
async function refusing(table, when, fn) {
  const name = 'test_refuse_' + randomUUID().slice(0, 8);
  await getConnection().unsafe(`CREATE FUNCTION scopeflow.${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test refusal'; END $$`);
  await getConnection().unsafe(`CREATE TRIGGER ${name} BEFORE INSERT ON scopeflow.${table} FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION scopeflow.${name}()`);
  try { return await fn(); } finally { await getConnection().unsafe(`DROP TRIGGER ${name} ON scopeflow.${table}`); await getConnection().unsafe(`DROP FUNCTION scopeflow.${name}()`); }
}

test('AGR-01: a retainer replaced by a new version keeps its months: the total, what can be invoiced, the client’s page and the statement', async () => {
  const x = await agreed(posts()), period = (v, body) => call(x.P + '/periods', {body: {baseline_version: v, ...body}});
  is(await period(1, {action: 'usage', item_id: 'post', qty: 4, date: day()}), 201);
  is(await period(1, {action: 'close', period: month}), 201);
  const token = await replaced(x, posts({fee: 1500}));
  is(await period(2, {action: 'open', period: month}), 409);
  is(await period(2, {action: 'usage', item_id: 'post', qty: 1, date: day()}), 409);
  is(await period(2, {action: 'open', period: nextMonth}), 201);
  const view = is(await call(x.P + '/periods'), 200);
  assert.deepEqual([view.retainer.periods[0].lines[0].carried, view.earlier_periods], [6, [{period: month, version: 1}]]);
  assert.deepEqual([is(await call(`${x.P}/periods?period=${month}`), 200).statement].map(s => [s.closed, s.retainer_fee_minor, s.lines[0].used]), [[true, 100000, 4]]);

  const total = 2500, project = is(await call('/api/overview'), 200).projects.find(p => p.project_id === x.id);
  assert.equal(project.agreed_fee, total);
  const profile = is(await call('/api/profile'), 200).profile;
  is(await call('/api/profile', {method: 'PUT', body: {...profile, business_name: 'TEST Studio'}}), 200);
  assert.equal(is(await call(x.P + '/invoices'), 200).invoiceable.total, total);
  is(await call(x.P + '/invoices', {body: {amount: total}}), 201);
  const page = is(await call('/api/review/' + token, {}, null), 200).ledger;
  assert.deepEqual([page.agreement.fee_to_date, page.earlier.months.length, page.invoices[0].open], [total, 1, total]);
  const insights = is(await call('/api/insights'), 200);
  assert.ok(JSON.stringify(insights).includes(String(total)), 'insights count the replaced months');
});

test('AGR-01: months agreed at another tax rate keep it, and are invoiced on their own first', async () => {
  const x = await agreed(posts()), period = (v, body) => call(x.P + '/periods', {body: {baseline_version: v, ...body}});
  is(await period(1, {action: 'open', period: month}), 201); is(await period(1, {action: 'close', period: month}), 201);
  const profile = is(await call('/api/profile'), 200).profile;
  is(await call('/api/profile', {method: 'PUT', body: {...profile, business_name: 'TEST Studio'}}), 200);
  const token = await replaced(x, posts({fee: 1500, tax_label: 'GST', tax_pct: 18}));
  is(await period(2, {action: 'open', period: nextMonth}), 201);
  // By hand: 1,000 with no tax, and 1,500 + 18% = 1,770. It used to say 2,500 + 18% = 2,950.
  let s = is(await call(x.P + '/invoices'), 200);
  assert.deepEqual([s.invoiceable.agreement_total, s.invoiceable.by_rate.map(r => [r.rate, r.total])], [2770, [[0, 1000], [18, 1770]]]);
  const project = is(await call('/api/overview'), 200).projects.find(p => p.project_id === x.id);
  assert.equal(project.balance, 2770, 'the projects page says the same');
  const over = is(await call(x.P + '/invoices', {body: {amount: 2770}}), 409);
  assert.match(over.error, /with no tax, as agreed for the earlier months/);
  const first = is(await call(x.P + '/invoices', {body: {amount: 1000}}), 201).invoice;
  const second = is(await call(x.P + '/invoices', {body: {amount: 1500}}), 201).invoice; // before tax, at the new rate
  s = is(await call(x.P + '/invoices'), 200);
  assert.deepEqual([first.amount, second.amount, s.invoiceable.total], [1000, 1770, 0]);
  assert.deepEqual(is(await call('/api/review/' + token, {}, null), 200).ledger.invoices.map(i => i.open).sort((a, b) => a - b), [1000, 1770], 'the client is asked for both');
});

test('AGR-01: a fixed price in place of a retainer says to both sides that the months are in it', async () => {
  const x = await agreed(posts());
  is(await call(x.P + '/periods', {body: {baseline_version: 1, action: 'open', period: month}}), 201);
  const body = {content: content({fee: 9000}), expected_version: 1};
  const refusal = is(await call(x.P, {body}), 409);
  assert.deepEqual([refusal.code, refusal.retainer_ends], ['agreement_has_ledger', true]);
  assert.match(refusal.error, /including months already started/);
  assert.equal(is(await call(x.P, {body: {...body, content: posts({fee: 1500})}}), 409).retainer_ends, undefined, 'a retainer after a retainer ends nothing');
  const token = is(await call(x.P, {body: {...body, supersede_agreement: true}}), 201).scope.token;
  assert.equal(is(await call('/api/review/' + token, {}, null), 200).replaces.months, true);
});

test('AGR-03: only the client takes back their objection; a repeated press never hides their answer', async () => {
  const x = await agreed(), record = body => call(x.P + '/acceptance', {body: {delivered_on: day(), ...body}});
  is(await record({}), 201);
  const seq = deliverySeq(x);
  is(await answer(x, {delivery_seq: seq, answer: 'objected', comment: 'The back label is missing'}), 201);
  for (const body of [{accepted_on: day()}, {objection_on: day(), objection_removed_on: day()}]) assert.match(is(await record(body), 409).error, /only they can accept it/);
  assert.match(is(await call(x.P + '/ledger', {body: {kind: 'delivery_accepted', baseline_version: 1, payload: {accepted: day(), delivery_seq: seq}}}), 400).error, /only they can accept it/);
  assert.equal(is(await call(x.P + '/acceptance'), 200).acceptance.basis, 'objection_open');
  assert.equal(copies(x).length, 2, 'nothing was added to the invoicing copy');

  // Handed over again, accepted by the client; then the creator presses the same button once more.
  is(await record({}), 201);
  is(await answer(x, {delivery_seq: deliverySeq(x)}), 201);
  const before = is(await call(x.P + '/acceptance'), 200).acceptance, entries = kinds(x);
  is(await record({}), 201);
  assert.deepEqual([is(await call(x.P + '/acceptance'), 200).acceptance, kinds(x)], [before, entries]);
  assert.match(is(await record({accepted_on: day()}), 409).error, /already accepted/);
});

test('AGR-03: a delivery’s signed entry and its dated copy are written together or not at all', async () => {
  const x = await agreed();
  await refusing('delivery_acceptances', `NEW.project_id = ${q(x.id)}`, async () => { is(await call(x.P + '/acceptance', {body: {delivered_on: day()}}), 500); });
  assert.deepEqual([kinds(x), copies(x)], [[], []]);
  is(await call(x.P + '/acceptance', {body: {delivered_on: day()}}), 201);
  await refusing('delivery_acceptances', `NEW.project_id = ${q(x.id)}`, async () => { is(await answer(x, {delivery_seq: 1}), 500); });
  assert.deepEqual([kinds(x), copies(x).length], [['owner:delivery'], 1]);
  is(await answer(x, {delivery_seq: 1}), 201);
  assert.deepEqual([kinds(x), copies(x)[1].accepted_on], [['owner:delivery', 'client:delivery_accepted'], day()]);
});

test('AGR-06: a retry is the same request only when everything is the same, also after a new version was approved', async () => {
  const x = await agreed(posts()), body = {action: 'usage', baseline_version: 1, item_id: 'post', qty: 2, date: day(), note: 'Launch week', request_id: randomUUID()}, usage = over => call(x.P + '/periods', {body: {...body, ...over}});
  const {entries} = is(await usage(), 201);
  assert.equal(is(await usage(), 200).seq, entries.at(-1).seq);
  is(await usage({note: 'Another note'}), 409);
  await replaced(x, posts());
  assert.deepEqual([is(await usage(), 200)].map(r => [r.replayed, r.seq]), [[true, entries.at(-1).seq]]);
  assert.match(is(await usage({baseline_version: 2}), 409).error, /already used/);
});

test('AGR-06: usage over the quota is numbered from the project’s own last entry, also when the note of a replaced version is missing', async () => {
  const x = await agreed(posts()), usage = v => call(x.P + '/periods', {body: {action: 'usage', baseline_version: v, item_id: 'post', qty: 12, date: day()}});
  is(await usage(1), 201);
  await refusing('ledger_entries', `NEW.project_id = ${q(x.id)} AND NEW.kind = 'baseline_superseded'`, () => replaced(x, posts()));
  assert.ok(!kinds(x).includes('system:baseline_superseded'));
  const r = is(await usage(2), 201), own = r.entries.find(e => e.kind === 'usage').seq;
  const co = JSON.parse(rows(`SELECT payload FROM ledger_entries WHERE project_id=${q(x.id)} AND kind='change_order' ORDER BY seq DESC LIMIT 1`)[0].payload);
  assert.deepEqual([own, co.overage.usage_seq, r.retainer.periods[0].overage_cos[0].usage_seq], [5, 5, 5]);
});

test('AGR-07: a link handed over from the owner’s own mail app or shared from the notifications fixes the contact and the roles', async () => {
  const locked = async x => { is(await call(x.P, {method: 'PATCH', body: {client_email: 'someone-else@example.test'}}), 409, 'contact_locked'); is(await call(x.P, {method: 'PATCH', body: {cosigners: [{id: 'fin', role: 'Finance'}]}}), 409, 'roles_frozen'); };
  const mailed = await draft();
  is(await call(mailed.P, {method: 'PATCH', body: {client_email: 'kaveri@example.test', require_otp: false}}), 200);
  assert.equal(is(await call(mailed.P + '/send', {body: {version: 1}}), 200).configured, false, 'this server has no mail provider, so the owner sends it');
  await locked(mailed);
  const shared = await draft();
  is(await call(shared.P + '/notifications', {body: {shared: 'whatsapp'}}), 200);
  assert.equal(rows(`SELECT sent_via FROM version_links WHERE project_id=${q(shared.id)}`)[0].sent_via, 'whatsapp');
  await locked(shared);
});

test('AGR-12: a new version sees an archive or an entry that landed while it waited', async () => {
  const x = await agreed();
  is(await during(x, () => revise(x, content(), {}), tx => tx.unsafe('UPDATE scopeflow.projects SET archived=$1 WHERE id=$2', [new Date().toISOString(), x.id])), 409, 'archived');
  localSql(`UPDATE projects SET archived=NULL WHERE id=${q(x.id)}`);
  is(await during(x, () => revise(x, content(), {}), anotherEntry(x)), 409, 'agreement_has_ledger');
  assert.equal(rows(`SELECT count(*)::int AS n FROM versions WHERE project_id=${q(x.id)}`)[0].n, 1, 'no version was saved');
  is(await revise(x, content()), 201);
});

test('AGR-12: a contact or roles changed while the link goes out are refused', async () => {
  const goesOut = x => tx => tx.unsafe("INSERT INTO scopeflow.version_links (project_id,version,first_sent,sent_via) VALUES ($1,1,$2,'copy')", [x.id, new Date().toISOString()]);
  const a = await draft();
  is(await during(a, () => call(a.P, {method: 'PATCH', body: {client_email: 'late@example.test', require_otp: false}}), goesOut(a)), 409, 'contact_locked');
  const b = await draft();
  is(await during(b, () => call(b.P, {method: 'PATCH', body: {cosigners: [{id: 'fin', role: 'Finance'}]}}), goesOut(b)), 409, 'roles_frozen');
  assert.deepEqual(rows(`SELECT client_email,cosigners FROM projects WHERE id IN (${q(a.id)},${q(b.id)})`), [{client_email: null, cosigners: null}, {client_email: null, cosigners: null}]);
});

test('AGR-15: an impossible date, a milestone of no agreement and an archived project are refused, not a crash', async () => {
  const x = await agreed(posts()), acceptance = body => call(x.P + '/acceptance', {body});
  is(await acceptance({delivered_on: '2026-02-31'}), 400);
  for (const date of ['2026-02-31', '2026-13-01']) is(await call(x.P + '/periods', {body: {action: 'usage', baseline_version: 1, item_id: 'post', qty: 1, date}}), 400);
  assert.match(is(await acceptance({delivered_on: day(), milestone_id: 'nope'}), 400).error, /milestone is not in the agreement/);
  is(await call(x.P, {method: 'PATCH', body: {archived: true}}), 200);
  is(await acceptance({delivered_on: day()}), 409, 'archived');
  assert.deepEqual(kinds(x), []);
});

test('AGR-21: a code confirmed for an answer that lost to another write can be used again for that answer, and only once', async () => {
  const log = process.env.SCOPEFLOW_OTP_DEV_LOG;
  assert.ok(log && process.env.SCOPEFLOW_OTP_DEV === '1', 'Run with the development code log, as in CI.');
  const x = await draft();
  is(await call(x.P, {method: 'PATCH', body: {client_email: 'kaveri.codes@example.test', require_otp: false}}), 200);
  await approve(x.token);
  is(await call(x.P, {method: 'PATCH', body: {require_otp: true}}), 200);
  is(await call(x.P + '/acceptance', {body: {delivered_on: day()}}), 201);
  const confirmed = async purpose => {
    is(await call(`/api/review/${x.token}/otp`, {body: {action: 'send', purpose}}, null), 200);
    const code = existsSync(log) && readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)).findLast(l => l.version_id === x.versionId).code;
    return is(await call(`/api/review/${x.token}/otp`, {body: {action: 'verify', code}}, null), 200).otp_session;
  };
  const otp_session = await confirmed('delivery'), say = () => answer(x, {delivery_seq: 1, otp_session});
  is(await during(x, say, anotherEntry(x)), 409);
  is(await say(), 201);
  is(await call(x.P + '/acceptance', {body: {delivered_on: day(), evidence: 'Second box'}}), 201);
  is(await answer(x, {delivery_seq: deliverySeq(x), otp_session}), 401, 'otp_required');
});
