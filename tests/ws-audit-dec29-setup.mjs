// Audit of 29 December 2026, the setup area: what only the server, the database or the built app can show.
// Local-only, with fictional owners. The configuration checks are in tests/property/audit-dec29-setup.test.mjs.
import './support/ts-resolve.mjs';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {signIn, ack, localSql, firebase, firebaseToken, requireLocalDatabase} from './support/local.mjs';

requireLocalDatabase();
const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const {getPool} = await import('../db/connection.mjs');
after(() => getPool().end());

const quote = s => "'" + String(s).replaceAll("'", "''") + "'";
const rows = command => localSql(command)[0].results;
const day = n => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
async function call(path, {method = 'GET', cookie, body} = {}) {
  const r = await fetch(base + path, {method, headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body === undefined ? {} : {'Content-Type': 'application/json'})}, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data};
}
const ok = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
async function owner(profile = {}) {
  localSql('DELETE FROM rate_limits');
  const cookie = await signIn(base, `audit-setup-${randomUUID()}@example.test`), current = ok(await call('/api/profile', {cookie}), 200).profile;
  ok(await call('/api/profile', {method: 'PUT', cookie, body: {...current, business_name: 'TEST Studio', ...profile}}), 200);
  return cookie;
}
const content = over => ({title: 'TEST audit setup ' + randomUUID().slice(0, 6), client: 'Kaveri Foods', deliverables: 'Packaging design', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const approve = async (token, version) => ok(await call('/api/review/' + token, {method: 'POST', body: await ack(base, token, {decision: 'approved', signer: 'Meera', comment: '', version})}), 200);
async function approved(cookie, over = {}) {
  const {project_id: id, token} = ok(await call('/api/scopes', {method: 'POST', cookie, body: content(over)}), 201).scope;
  await approve(token, 1);
  return {cookie, id, P: `/api/scopes/${id}`, I: `/api/scopes/${id}/invoices`};
}
const revise = async (x, expected, over) => ok(await call(x.P, {method: 'POST', cookie: x.cookie, body: {content: content(over), expected_version: expected, supersede_agreement: true}}), 201).scope.token;
const add = async (x, kind, version, payload) => ok(await call(x.P + '/ledger', {method: 'POST', cookie: x.cookie, body: {kind, baseline_version: version, payload}}), 201).seq;
const pay = (x, amount, {version = 1, note = ''} = {}) => add(x, 'payment_received', version, {amount, method: 'upi', received: day(0), reference: 'UTR' + randomUUID().slice(0, 8), note});
const giveBack = (x, amount, refund_of, version = 1) => add(x, 'refund', version, {amount, method: 'upi', refunded: day(0), ...(refund_of ? {refund_of} : {})});

/** An invoice that fell due `late` days ago, written directly: the API cannot backdate one. Amounts in rupees. */
function oldInvoice(x, total, {late = 10, version = 1, tds = 0, currency = 'INR'} = {}) {
  const [{owner: who}] = rows(`SELECT owner FROM projects WHERE id=${quote(x.id)}`), seq = Number(rows(`SELECT coalesce(max(seq),0)+1 AS s FROM invoices WHERE owner=${quote(who)}`)[0].s);
  const snapshot = {number: `S-${seq}`, issued: day(-late - 30), due: day(-late), seller: {name: 'S', address: '', tax_id: '', payment_details: ''}, client: {name: 'Kaveri Foods', email: ''}, project: {id: x.id, title: 'TEST', version}, currency, line: {description: 'Work', amount: total}, tax: null, total, agreement: {total, paid_before: 0, balance_before: total, balance_after: 0}, payment_terms: '',
    gross_taxable: total * 100, breakdown: {taxable: total * 100, heads: [], round_off: 0, total: total * 100}, ...(tds ? {tds: {section_2025: 'other', legacy_label: null, rate_pct: 10, base: 'taxable_value', label: 'TDS', amount: tds * 100, net_receivable: (total - tds) * 100}} : {})};
  localSql(`INSERT INTO invoices (id,owner,project_id,seq,number,version,amount,currency,issued,content) VALUES (${quote(randomUUID())},${quote(who)},${quote(x.id)},${seq},${quote(snapshot.number)},${version},${total},${quote(currency)},${quote(new Date(Date.now() - (late + 30) * 86400_000).toISOString())},${quote(JSON.stringify(snapshot))})`);
  return seq;
}
const overdue = async cookie => ok(await call('/api/insights', {cookie}), 200).money.overdue;

test('LEFT-1: the overdue figure counts credit notes, TDS and money under other versions, as the client’s page does', async () => {
  const cookie = await owner(), x = await approved(cookie, {fee: 1000});
  const seq = oldInvoice(x, 1000);
  assert.deepEqual(await overdue(cookie), {INR: 1000});
  ok(await call(x.P + '/credit-notes', {method: 'POST', cookie, body: {invoice_seq: seq, amount: 400, reason: 'Fewer pages'}}), 201);
  assert.deepEqual(await overdue(cookie), {INR: 600}, 'what the credit note took off is not overdue');
  // Money that came under the first version still pays that version's invoice after a second one was agreed.
  await pay(x, 100);
  await approve(await revise(x, 1, {fee: 1200}), 2);
  await pay(x, 200, {version: 2});
  assert.deepEqual(await overdue(cookie), {INR: 300});

  const other = await owner(), y = await approved(other, {fee: 1000});
  oldInvoice(y, 1000, {tds: 100}); await pay(y, 900);
  assert.deepEqual(await overdue(other), {}, 'the TDS part is the client’s to deposit, not overdue');
});
test('LEFT-1: an advance that has its own receipt does not also pay the invoice for the rest', async () => {
  const cookie = await owner(), x = await approved(cookie, {fee: 1000});
  await pay(x, 400, {note: 'Advance'});
  assert.equal(ok(await call(x.P, {cookie}), 200).versions.length, 1);
  assert.equal(ok(await call(x.I, {method: 'GET', cookie}), 200).receipt_vouchers.length, 1);
  oldInvoice(x, 600);
  assert.deepEqual(await overdue(cookie), {INR: 600});
});

const gst = {business_address: 'Chennai', tax_id: '33ABCDE1234F1Z7', gst_state: '33', sac_code: '998314'};
test('LEFT-2: the last invoice does not deduct an advance that was given back, wholly or in part', async () => {
  for (const [back, named] of [[590, true], [590, false], [236, true]]) {
    const cookie = await owner(gst), x = await approved(cookie, {fee: 1000, tax_label: 'GST', tax_pct: 18});
    const advance = await pay(x, 590, {note: 'Advance'});
    assert.deepEqual(ok(await call(x.I, {cookie}), 200).receipt_vouchers.map(v => v.amount), [590]);
    await giveBack(x, back, named ? advance : undefined);
    const left = 590 - back, state = ok(await call(x.I, {cookie}), 200);
    assert.equal(state.invoiceable.total, 1180 - left, 'the money given back can be asked for again');
    const {invoice} = ok(await call(x.I, {method: 'POST', cookie, body: {amount: 1180, includes_tax: true}}), 201);
    assert.equal(invoice.amount, 1180 - left, `${back} given back`);
    const saved = JSON.parse(rows(`SELECT content FROM invoices WHERE project_id=${quote(x.id)}`)[0].content);
    assert.equal(saved.advance?.total ?? 0, left * 100);
    if (left) assert.deepEqual([saved.advance.taxable, saved.advance.tax], [30000, 5400], 'the tax follows the money');
    // Once the client pays it, nothing is left open and nothing was asked for twice.
    await pay(x, 1180 - left);
    const after = ok(await call(x.I, {cookie}), 200).invoices[0];
    assert.deepEqual([after.open, after.status], [0, 'paid']);
  }
});
test('LEFT-2: an advance paid again after a refund gets a receipt for the whole of it', async () => {
  const cookie = await owner(gst), x = await approved(cookie, {fee: 1000, tax_label: 'GST', tax_pct: 18});
  const first = await pay(x, 1180, {note: 'Advance'}); ok(await call(x.I, {cookie}), 200);
  await giveBack(x, 1180, first);
  await pay(x, 1180, {note: 'Advance'});
  assert.deepEqual(ok(await call(x.I, {cookie}), 200).receipt_vouchers.map(v => v.amount).sort(), [1180, 1180]);
});

test('LEFT-3: a client asked for a third agreement sees all the money that carries over', async () => {
  const cookie = await owner(), x = await approved(cookie, {fee: 1000});
  await pay(x, 300);
  await approve(await revise(x, 1, {fee: 1200}), 2);
  await pay(x, 200, {version: 2});
  const third = await revise(x, 2, {fee: 1500});
  const {replaces} = ok(await call('/api/review/' + third), 200);
  assert.deepEqual(replaces, {version: 2, currency: 'INR', paid: 500});
});

test('TST-01, OP-02: the deploy step migrates as the owner role, whatever the runtime role may do, and a second run changes nothing', () => {
  const good = process.env.DATABASE_URL, bad = (() => { const u = new URL(good); u.username = 'no_such_role_' + randomUUID().slice(0, 8); u.password = 'x'; return u.href; })();
  const run = env => spawnSync(process.execPath, ['scripts/migrate-deploy.mjs'], {encoding: 'utf8', env: {...process.env, DATABASE_MIGRATION_URL: '', ...env}});
  const asOwner = run({DATABASE_MIGRATION_URL: good, DATABASE_URL: bad});
  assert.equal(asOwner.status, 0, asOwner.stderr); assert.match(asOwner.stdout, /up to date/); assert.doesNotMatch(asOwner.stderr, /DATABASE_MIGRATION_URL/);
  assert.notEqual(run({DATABASE_MIGRATION_URL: bad, DATABASE_URL: good}).status, 0, 'it never falls back to the runtime role once the owner role is set');
  const single = run({DATABASE_URL: good});
  assert.equal(single.status, 0); assert.match(single.stderr, /DATABASE_MIGRATION_URL is not set/);
});

test('INF-04, INF-06: the standalone copy holds the files the server reads while it runs', {skip: !existsSync('.next/standalone') && 'needs a build (npm run build)'}, () => {
  for (const f of ['server.js', 'public/contractlock-logo.svg', 'public/contractlock-logo.jpg', 'public/contractlock-verify.mjs', 'assets/fonts', 'node_modules/harfbuzzjs']) assert.ok(existsSync('.next/standalone/' + f), f);
});

test('TST-02: the sign-in stand-in turns a disabled account away everywhere, like Firebase', async () => {
  const email = `audit-setup-off-${randomUUID()}@example.test`, idToken = await firebaseToken(email);
  assert.equal((await firebase('accounts:lookup', {idToken})).status, 200);
  await firebase('/__test/disable', {email});
  for (const [path, body] of [['accounts:signInWithPassword', {email, password: 'Fictional-password-123'}], ['accounts:lookup', {idToken}], ['accounts:update', {idToken, displayName: 'X'}]]) {
    const r = await firebase(path, body);
    assert.deepEqual([r.status, r.data.error?.message], [400, 'USER_DISABLED'], path);
  }
});
