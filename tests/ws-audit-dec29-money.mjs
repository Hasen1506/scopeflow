// Audit of 29 December 2026, the money area: what only the server and the database can show (locks, replays,
// credentials, the signed copy of a TDS certificate, the evidence pack). Each test has its own fictional owner
// or project. Local-only. The arithmetic is in tests/property/audit-dec29-money.test.mjs.
import './support/ts-resolve.mjs';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {signIn, ack, localSql} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const {getConnection, getPool} = await import('../db/connection.mjs');
const hooks = await import('../lib/ledger-hooks.ts');
const {ownerInvoicing} = await import('../lib/invoice-api.ts');
after(() => getPool().end());

const sha = s => createHash('sha256').update(s).digest('hex');
const quote = s => "'" + String(s).replaceAll("'", "''") + "'";
const rows = command => localSql(command)[0].results;
const daysAgo = n => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10), today = () => daysAgo(0);
async function call(path, {method = 'GET', cookie, body, raw = false} = {}) {
  const r = await fetch(base + path, {method, headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body === undefined ? {} : {'Content-Type': 'application/json'})}, body: body === undefined ? undefined : JSON.stringify(body)});
  if (raw) return {status: r.status, bytes: Buffer.from(await r.arrayBuffer())};
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data};
}
const ok = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const refused = (r, status, code) => assert.deepEqual([r.status, r.data.code], [status, code], JSON.stringify(r.data));

const gstSeller = {business_name: 'TEST Ada Studio', business_address: 'Chennai', tax_id: '33ABCDE1234F1Z7', gst_state: '33', sac_code: '998314'};
async function owner(profile = {}) {
  localSql('DELETE FROM rate_limits');
  const cookie = await signIn(base, `audit-money-${randomUUID()}@example.test`), current = ok(await call('/api/profile', {cookie}), 200).profile;
  ok(await call('/api/profile', {method: 'PUT', cookie, body: {...current, business_name: 'TEST Studio', ...profile}}), 200);
  return cookie;
}
const content = over => ({title: 'TEST audit money ' + randomUUID().slice(0, 6), client: 'Kaveri Foods', deliverables: 'Packaging design', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
async function approved(cookie, over = {}) {
  const {project_id: id, token} = ok(await call('/api/scopes', {method: 'POST', cookie, body: content(over)}), 201).scope;
  await approve(token, 1);
  return {cookie, id, token, P: `/api/scopes/${id}`, I: `/api/scopes/${id}/invoices`, CN: `/api/scopes/${id}/credit-notes`};
}
const approve = async (token, version) => ok(await call('/api/review/' + token, {method: 'POST', body: await ack(base, token, {decision: 'approved', signer: 'Meera', comment: '', version})}), 200);
async function newVersion(x, over) {
  const v = ok(await call(x.P, {method: 'POST', cookie: x.cookie, body: {content: content(over), expected_version: 1, supersede_agreement: true}}), 201);
  await approve(v.scope.token, 2);
  return v.scope.token;
}
const invoice = (x, body) => call(x.I, {method: 'POST', cookie: x.cookie, body});
const ledger = (x, kind) => rows(`SELECT payload,ref FROM ledger_entries WHERE project_id=${quote(x.id)} AND kind=${quote(kind)} ORDER BY seq`).map(r => ({ref: r.ref, ...JSON.parse(r.payload)}));

test('MON-02: a payment that came in another currency is not an advance, and is said so', async () => {
  const x = await approved(await owner(), {fee: 1000});
  const paid = await hooks.appendMoneyEntry({baseline: {project_id: x.id, version: 1}, kind: 'payment', actor: 'system', ref: 'payment:TEST-' + x.id, payload: {provider: 'stripe', purpose: 'deposit', order_id: 'o1', payment_id: 'p1', amount: 100, currency: 'USD'}});
  const s = ok(await call(x.I, {cookie: x.cookie}), 200);
  assert.deepEqual([s.receipt_vouchers, s.invoiceable.total], [[], 1000]);
  refused(await call(x.I + '/receipt-vouchers', {method: 'POST', cookie: x.cookie, body: {ledger_seq: paid.seq}}), 409, 'other_currency');
  const home = ok(await call('/api/overview', {cookie: x.cookie}), 200).projects.find(p => p.project_id === x.id);
  assert.deepEqual([home.paid, home.balance], [0, 1000]);
  const refund = await call(x.P + '/ledger', {method: 'POST', cookie: x.cookie, body: {kind: 'refund', baseline_version: 1, payload: {amount: 50, method: 'upi', refunded: today()}}});
  refused(refund, 400, 'refund_exceeds_paid');
  // And what a new version carries forward leaves it out.
  await newVersion(x, {fee: 1200});
  assert.equal(ledger(x, 'baseline_superseded')[0].paid_minor, 0);
});

test('MON-05: an invoice waiting for the project’s lock is issued on what is true when it gets it', async () => {
  const x = await approved(await owner(), {fee: 1000});
  let sent;
  // Hold the lock, let the request reach it, put a payment on the record, then let go.
  await getConnection().begin(async tx => {
    await tx.unsafe('SELECT id FROM scopeflow.projects WHERE id=$1 FOR UPDATE', [x.id]);
    sent = invoice(x, {amount: 1000});
    for (let i = 0; i < 100; i++) { const [w] = await getConnection().unsafe("SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FOR UPDATE%'"); if (w.n) break; await new Promise(r => setTimeout(r, 50)); }
    const [v] = await tx.unsafe('SELECT * FROM scopeflow.versions WHERE project_id=$1', [x.id]);
    const anchor = sha(['scopeflow-baseline-v1', v.project_id, v.version, v.content, v.signer ?? '', v.decided ?? ''].join('|'));
    const created = new Date().toISOString(), zero = '0'.repeat(64), json = JSON.stringify({amount: 400, method: 'upi', received: today(), reference: 'UTR400400', note: ''});
    const hash = sha(['scopeflow-entry-v1', zero, 1, 'payment_received', 1, anchor, 'owner', created, sha(json)].join('|'));
    await tx.unsafe('INSERT INTO scopeflow.ledger_entries (id,project_id,seq,kind,baseline_version,actor,payload,prev_hash,hash,created) VALUES ($1,$2,1,$3,1,$4,$5,$6,$7,$8)', [randomUUID(), x.id, 'payment_received', 'owner', json, zero, hash, created]);
  });
  const made = ok(await sent, 201).invoice;
  assert.deepEqual([made.amount, made.advance_adjusted.length], [600, 1], 'the ₹400 that arrived meanwhile is adjusted');
});

test('MON-06: a TDS certificate is checked in the invoice’s own decimals and goes on the signed record once', async () => {
  const x = await approved(await owner(), {fee: 100.125, currency: 'KWD'});
  const tds = {section_2025: 'other', rate_pct: 10};
  const inv = ok(await invoice(x, {amount: 100.125, tds}), 201).invoice; // TDS 10.0125 → 10.013
  assert.equal(inv.tds.amount, 10.013);
  const T = `${x.I}/${inv.seq}/tds-credit`, send = body => call(T, {method: 'POST', cookie: x.cookie, body: {amount: 10.013, certificate_no: 'cert-1a', quarter: 'Q3 FY 2026-27', received: today(), ...body}});
  refused(await send({amount: 10.014}), 400, 'tds_exceeds');
  refused(await send({amount: 1.0005}), 400, 'invalid_amount');
  assert.equal((await send({received: '2026-02-30'})).status, 400);
  assert.equal(ok(await send({amount: 4.001}), 201).invoice.tds.credited, 4.001);
  refused(await send({amount: 4.001, certificate_no: ' CERT-1A '}), 409, 'duplicate');
  assert.deepEqual(ledger(x, 'tds_credit').map(e => [e.amount_minor, e.currency, e.certificate, e.invoice_number]), [[4001, 'KWD', 'CERT-1A', inv.number]]);
  refused(await send({certificate_no: 'cert-2', amount: 6.013}), 400, 'tds_exceeds');
  assert.equal(ok(await send({certificate_no: 'cert-2', amount: 6.012}), 201).invoice.tds.credited, 10.013);
  refused(await send({certificate_no: 'cert-3', amount: 0.001}), 409, 'tds_already_credited');
});

test('MON-06: a certificate whose signed copy failed is completed by sending it again; a cancelled invoice or an archived project takes none', async () => {
  const x = await approved(await owner(), {fee: 2000}), tds = {section_2025: 'other', rate_pct: 10};
  const [a, b] = [ok(await invoice(x, {amount: 1000, tds}), 201).invoice, ok(await invoice(x, {amount: 1000, tds}), 201).invoice];
  const send = (seq, body = {}) => call(`${x.I}/${seq}/tds-credit`, {method: 'POST', cookie: x.cookie, body: {amount: 100, certificate_no: 'CERT-9', quarter: 'Q3 FY 2026-27', received: today(), ...body}});
  // The row without its ledger entry: what the old route left behind every time.
  const [{owner: who}] = rows(`SELECT owner FROM projects WHERE id=${quote(x.id)}`);
  localSql(`INSERT INTO scopeflow.tds_credits (id,owner,project_id,invoice_seq,amount_minor,currency,certificate_no,form,quarter,received,created) VALUES (${[randomUUID(), who, x.id, a.seq, 10000, 'INR', 'cert-9', '16A', 'Q3 FY 2026-27', today(), new Date().toISOString()].map(quote).join(',')})`);
  assert.equal(ledger(x, 'tds_credit').length, 0);
  assert.equal(ok(await send(a.seq), 201).invoice.tds.credited, 100);
  assert.equal(ledger(x, 'tds_credit').length, 1);
  refused(await send(a.seq), 409, 'duplicate');
  assert.equal(ledger(x, 'tds_credit').length, 1, 'and only once');
  ok(await call(x.CN, {method: 'POST', cookie: x.cookie, body: {invoice_seq: b.seq, reason: 'Raised twice'}}), 201);
  refused(await send(b.seq), 409, 'cancelled');
  ok(await call(x.P, {method: 'PATCH', cookie: x.cookie, body: {archived: true}}), 200);
  refused(await send(a.seq, {certificate_no: 'CERT-10'}), 409, 'archived');
});

test('LEFT-2: an advance given back before it was invoiced gets a refund voucher, once, and it cannot be changed', async () => {
  const x = await approved(await owner(gstSeller), {fee: 1000, tax_label: 'GST', tax_pct: 18});
  const entry = (kind, payload) => call(x.P + '/ledger', {method: 'POST', cookie: x.cookie, body: {kind, baseline_version: 1, payload}});
  ok(await entry('payment_received', {amount: 590, method: 'upi', received: today(), note: 'Deposit'}), 201);
  let s = ok(await call(x.I, {cookie: x.cookie}), 200);
  assert.deepEqual([s.receipt_vouchers.map(v => v.amount), s.refund_vouchers], [[590], []]);
  ok(await entry('refund', {amount: 236, method: 'upi', refunded: today(), reference: 'BACK-1'}), 201);
  const reads = await Promise.all([1, 2, 3].map(() => call(x.I, {cookie: x.cookie})));
  for (const r of reads) assert.deepEqual(ok(r, 200).refund_vouchers.map(v => [v.number, v.receipt_voucher, v.amount]), [['RF-0001', 'RV-0001', 236]]);
  const [row] = rows(`SELECT taxable_minor::int AS taxable,content FROM scopeflow.refund_vouchers WHERE project_id=${quote(x.id)}`), c = JSON.parse(row.content);
  assert.deepEqual([row.taxable, c.breakdown.heads.map(h => [h.name, h.amount]), c.refund.reference], [20000, [['CGST', 1800], ['SGST', 1800]], 'BACK-1']);
  const pdf = await call(x.I + '/refund-vouchers/1', {cookie: x.cookie, raw: true});
  assert.deepEqual([pdf.status, pdf.bytes.subarray(0, 5).toString()], [200, '%PDF-']);
  assert.equal((await call(x.I + '/refund-vouchers/1', {cookie: await owner(), raw: true})).status, 404, 'nobody else reads it');
  for (const change of ['UPDATE scopeflow.refund_vouchers SET amount_minor=1', 'DELETE FROM scopeflow.refund_vouchers', 'TRUNCATE scopeflow.refund_vouchers']) await assert.rejects(getConnection().unsafe(change + (change.startsWith('T') ? '' : ` WHERE project_id=${quote(x.id)}`)));
  ok(await entry('refund', {amount: 354, method: 'upi', refunded: today()}), 201);
  s = ok(await call(x.I, {cookie: x.cookie}), 200);
  assert.deepEqual(s.refund_vouchers.map(v => v.amount), [236, 354]);
});

test('MON-04: the owner says how a client abroad pays, and the invoice follows', async () => {
  const x = await approved(await owner(gstSeller), {fee: 1000, tax_label: 'GST', tax_pct: 18}), tax = async () => ok(await call(x.I, {cookie: x.cookie}), 200).tax;
  const bill = body => call(x.P, {method: 'PATCH', cookie: x.cookie, body});
  assert.equal(ok(await bill({client_state: '96'}), 200).project.client_pays_foreign, null);
  let t = await tax();
  assert.deepEqual([t.kind, t.place, t.warnings.length], ['inter', '96', 1]);
  assert.equal(ok(await bill({client_pays_foreign: true}), 200).project.client_pays_foreign, true);
  t = await tax();
  assert.equal(t.kind, 'export'); assert.match(t.warnings[0], /LUT/);
  const {invoice: i} = ok(await invoice(x, {amount: 100}), 201);
  assert.equal(JSON.parse(rows(`SELECT content FROM invoices WHERE project_id=${quote(x.id)} AND seq=${i.seq}`)[0].content).gst.kind, 'export');
  assert.equal((await bill({client_pays_foreign: 'yes'})).status, 400);
  ok(await bill({client_pays_foreign: false}), 200);
  assert.equal((await tax()).kind, 'inter');
});

test('MON-10: reading with a read-only credential issues no receipt voucher', async () => {
  const x = await approved(await owner(), {fee: 1000});
  ok(await call(x.P + '/ledger', {method: 'POST', cookie: x.cookie, body: {kind: 'payment_received', baseline_version: 1, payload: {amount: 200, method: 'upi', received: today(), note: 'Deposit'}}}), 201);
  const [row] = await getConnection().unsafe('SELECT id,owner,archived,client_email,timezone,client_gstin,client_state,client_address FROM scopeflow.projects WHERE id=$1', [x.id]);
  const count = () => rows(`SELECT count(*)::int AS n FROM scopeflow.receipt_vouchers WHERE project_id=${quote(x.id)}`)[0].n;
  assert.equal((await ownerInvoicing(row, ['scopes:read'])).s.docs.vouchers.length, 0);
  assert.equal(count(), 0);
  assert.equal((await ownerInvoicing(row, ['scopes:read', 'scopes:write'])).s.docs.vouchers.length, 1);
  assert.equal(count(), 1);
});

test('MON-11: a request_id answers for its own project only, and the same request sent twice at once is one document', async () => {
  const cookie = await owner(), [x, y] = [await approved(cookie), await approved(cookie)], request_id = 'audit-' + randomUUID();
  const twice = await Promise.all([1, 2, 3].map(() => invoice(x, {amount: 1000, request_id})));
  assert.deepEqual(twice.map(r => r.status).sort(), [200, 200, 201], JSON.stringify(twice.map(r => r.data)));
  assert.equal(new Set(twice.map(r => r.data.invoice.seq)).size, 1);
  refused(await invoice(y, {amount: 1000, request_id}), 409, 'request_id_reused');
  assert.equal(ok(await call(y.I, {cookie}), 200).invoices.length, 0);
  const other = ok(await invoice(y, {amount: 1000}), 201).invoice, body = {invoice_seq: twice[0].data.invoice.seq, amount: 300, reason: 'Price lowered', request_id: 'cn-' + request_id};
  const notes = await Promise.all([1, 2, 3].map(() => call(x.CN, {method: 'POST', cookie, body})));
  assert.deepEqual(notes.map(r => r.status).sort(), [200, 200, 201], JSON.stringify(notes.map(r => r.data)));
  assert.equal(ok(await call(x.CN, {cookie}), 200).credit_notes.length, 1);
  refused(await call(y.CN, {method: 'POST', cookie, body: {...body, invoice_seq: other.seq}}), 409, 'request_id_reused');
});

test('MON-09: a refusal names the amount with the currency’s own decimals', async () => {
  const x = await approved(await owner(), {fee: 10.125, currency: 'KWD', milestones: [{id: 'm1', title: 'Start', pct: 50, due: ''}, {id: 'm2', title: 'End', pct: 50, due: ''}]});
  const over = await invoice(x, {milestone_id: 'm1', amount: 6});
  refused(over, 409, 'exceeds_uninvoiced'); assert.match(over.data.error, /5\.063/);
  const inv = ok(await invoice(x, {milestone_id: 'm1'}), 201).invoice;
  const cn = await call(x.CN, {method: 'POST', cookie: x.cookie, body: {invoice_seq: inv.seq, amount: 5.064, reason: 'Too much'}});
  refused(cn, 400, 'exceeds_invoice'); assert.match(cn.data.error, /5\.063/);
});

test('MON-17: a new version carries forward what the invoices still ask for, without the cancelled one', async () => {
  const x = await approved(await owner(), {fee: 3000});
  const [a, b] = [ok(await invoice(x, {amount: 1000}), 201).invoice, ok(await invoice(x, {amount: 1500}), 201).invoice];
  ok(await call(x.CN, {method: 'POST', cookie: x.cookie, body: {invoice_seq: a.seq, reason: 'Raised twice'}}), 201);
  ok(await call(x.CN, {method: 'POST', cookie: x.cookie, body: {invoice_seq: b.seq, amount: 200, reason: 'Discount'}}), 201);
  await newVersion(x, {fee: 3500});
  assert.equal(ledger(x, 'baseline_superseded')[0].invoiced_minor, 130000);
});

test('MON-03: after a version in another currency, every document still reads in its own', async () => {
  const x = await approved(await owner(), {fee: 1.234, currency: 'KWD'});
  ok(await invoice(x, {amount: 1.234}), 201);
  const token = await newVersion(x, {fee: 5000, currency: 'JPY'});
  ok(await invoice(x, {amount: 5000}), 201);
  const s = ok(await call(x.I, {cookie: x.cookie}), 200);
  assert.deepEqual(s.invoices.map(i => [i.currency, i.amount, i.open]), [['KWD', 1.234, 1.234], ['JPY', 5000, 5000]]);
  assert.deepEqual([s.invoiceable.agreement_total, s.invoiceable.total], [5000, 0]);
  const client = ok(await call('/api/review/' + token), 200).ledger.invoices;
  assert.deepEqual(client.map(i => [i.currency, i.open]), [['JPY', 5000]]);
  const home = ok(await call('/api/overview', {cookie: x.cookie}), 200).projects.find(p => p.project_id === x.id);
  assert.equal(home.balance, 5000);
});

test('MON-18: claims in two currencies are both there, and an invoice is late by the project’s own calendar', async () => {
  const x = await approved(await owner(), {fee: 1000});
  const claim = (currency, amount) => localSql(`INSERT INTO scopeflow.payment_claims (id,project_id,version,purpose,amount_minor,currency,method,utr,created) VALUES (${[randomUUID(), x.id, 1, 'balance', amount, currency, 'upi', 'UTR' + randomUUID().slice(0, 9), new Date().toISOString()].map(quote).join(',')})`);
  claim('INR', 40000); claim('USD', 700); claim('AED', 900);
  const inv = ok(await invoice(x, {amount: 1000, due_days: 0}), 201).invoice;
  const home = async () => ok(await call('/api/overview', {cookie: x.cookie}), 200).projects.find(p => p.project_id === x.id);
  assert.deepEqual((await home()).claims, {count: 1, amount: 400, currency: 'INR', more: [{count: 1, amount: 9, currency: 'AED'}, {count: 1, amount: 7, currency: 'USD'}]});
  // One of these zones is always on another day than UTC, or on both sides of the due date.
  for (const timezone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata']) {
    ok(await call(x.P, {method: 'PATCH', cookie: x.cookie, body: {timezone}}), 200);
    const there = new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
    assert.equal(!!(await home()).late, there > inv.due, `${timezone}: ${there} against ${inv.due}`);
  }
});

test('MON-19: a prefix that no longer fits the next number is refused when it is saved', async () => {
  const cookie = await owner(), profile = ok(await call('/api/profile', {cookie}), 200).profile;
  const save = invoice_prefix => call('/api/profile', {method: 'PUT', cookie, body: {...profile, invoice_prefix}});
  ok(await save('ABCDEFGHIJK-'), 200);
  const x = await approved(cookie);
  const [{owner: who}] = rows(`SELECT owner FROM projects WHERE id=${quote(x.id)}`);
  localSql(`UPDATE scopeflow.business_profiles SET next_invoice=10000 WHERE owner=${quote(who)}`);
  ok(await save('ABCDEFGHIJK-'), 200); // the prefix already there does not block saving the rest
  refused(await invoice(x, {amount: 10}), 400, 'invoice_number_too_long');
  refused(await save('LMNOPQRSTUV-'), 400, 'invoice_number_too_long');
  ok(await save('LMNOPQRSTU-'), 200);
  refused(await save('AB_'), 400, 'invoice_prefix'); // GST allows no "_" in an invoice number
  localSql(`UPDATE scopeflow.business_profiles SET invoice_prefix='AB_' WHERE owner=${quote(who)}`);
  ok(await save('AB_'), 200); // one saved long ago keeps working
  ok(await save('LMNOPQRSTU-'), 200);
  assert.equal(ok(await invoice(x, {amount: 10}), 201).invoice.number, 'LMNOPQRSTU-10000');
});

test('MON-04: the workspace names the tax by the client’s country, and warns when nothing places the client', async () => {
  const cookie = await owner(gstSeller), gst = {currency: 'USD', tax_label: 'GST', tax_pct: 18};
  const tax = async over => ok(await call((await approved(cookie, {...gst, ...over})).I, {cookie}), 200).tax;
  const abroad = await tax({client_country: 'US'});
  assert.deepEqual([abroad.kind, abroad.warnings.length], ['export', 1]); assert.match(abroad.warnings[0], /LUT/); // no LUT on file: the owner is told what an export needs
  const unknown = await tax({});
  assert.equal(unknown.kind, 'intra'); assert.match(unknown.warnings[0], /invoice currency doesn't decide/);
});

test('AGR-10: the MSMED pack claims exactly what its invoices add up to, each from its own acceptance', async () => {
  const x = await approved(await owner(), {fee: 30.003, currency: 'KWD', milestones: [{id: 'm1', title: 'Start', pct: 50, due: ''}, {id: 'm2', title: 'End', pct: 50, due: ''}]});
  ok(await call(x.I + '/terms', {method: 'PUT', cookie: x.cookie, body: {msme_profile: {udyam_number: 'UDYAM-TN-02-0012345', registered_on: '2024-01-01', category: 'micro'}, msmed: {agreed_days: 0}}}), 200);
  for (const [m, days] of [['m1', 200], ['m2', 90]]) {
    ok(await invoice(x, {milestone_id: m}), 201);
    ok(await call(x.P + '/acceptance', {method: 'POST', cookie: x.cookie, body: {delivered_on: daysAgo(days), accepted_on: daysAgo(days), milestone_id: m}}), 201);
  }
  const shown = ok(await call(x.I, {cookie: x.cookie}), 200).msmed;
  assert.deepEqual(shown.invoices.map(i => i.pay_by), [daysAgo(200), daysAgo(90)]);
  const pack = await call(`${x.P}/dispute-pack?variant=msmed`, {cookie: x.cookie, raw: true}); assert.equal(pack.status, 200);
  const dir = mkdtempSync(join(tmpdir(), 'audit-money-')); writeFileSync(join(dir, 'p.zip'), pack.bytes); execFileSync('unzip', ['-q', join(dir, 'p.zip'), '-d', dir]);
  const file = JSON.parse(readFileSync(join(dir, 'msmed-interest.json'), 'utf8')), acceptance = JSON.parse(readFileSync(join(dir, 'acceptance.json'), 'utf8'));
  assert.equal(file.interest_total, shown.interest_total);
  assert.equal(file.invoices.reduce((t, i) => t + i.computation.interest, 0), Math.round(shown.interest_total * 1000));
  assert.deepEqual(file.invoices.map(i => [i.acceptance.milestone_id, i.pay_by]), [['m1', daysAgo(200)], ['m2', daysAgo(90)]]);
  assert.equal(acceptance.current.delivered_on, shown.acceptance.delivered_on);
  const csv = readFileSync(join(dir, 'msmed-interest.csv'), 'utf8');
  assert.equal(csv.match(/^invoice,/gm).length, 2); assert.equal(csv.match(/^total,/gm).length, 2);
});

test('AGR-13: payment on acceptance can be saved, and an impossible date cannot', async () => {
  const x = await approved(await owner());
  const saved = ok(await call(x.I + '/terms', {method: 'PUT', cookie: x.cookie, body: {msme_profile: {udyam_number: 'UDYAM-TN-02-0012345', registered_on: '2024-01-01', category: 'micro'}, msmed: {agreed_days: 0}}}), 200);
  assert.equal(saved.msmed.agreed_days, 0); assert.match(saved.msmed.clause, /payment on acceptance/);
  assert.equal((await call(x.I + '/terms', {method: 'PUT', cookie: x.cookie, body: {msmed: {agreed_days: 46}}})).status, 400);
  assert.equal((await call(x.I + '/terms', {method: 'PUT', cookie: x.cookie, body: {msme_profile: {udyam_number: 'UDYAM-TN-02-0012345', registered_on: '2024-02-30', category: 'micro'}}})).status, 400);
  assert.equal((await call(x.P + '/acceptance', {method: 'POST', cookie: x.cookie, body: {delivered_on: '2026-02-30'}})).status, 400);
  assert.equal((await call(x.P + '/acceptance', {method: 'POST', cookie: x.cookie, body: {delivered_on: daysAgo(3), objection_on: daysAgo(4)}})).status, 400, 'an objection before the delivery');
  assert.equal(ok(await call(x.P + '/acceptance', {method: 'POST', cookie: x.cookie, body: {delivered_on: daysAgo(3), accepted_on: daysAgo(2)}}), 201).pay_by, daysAgo(2));
});

test('AGR-14: overage is priced to the paisa and usage too small to count is refused', async () => {
  const x = await approved(await owner(), {fee: 100, engagement: 'retainer', deliverables: '', items: [{id: 'hr', title: 'Support hours', qty: 100, unit: 'h', unit_price: 1, price: 100}], retainer: {period: 'monthly', quotas: [{item_id: 'hr', qty: 1}], carry_over: 'none'}});
  const usage = qty => call(x.P + '/periods', {method: 'POST', cookie: x.cookie, body: {action: 'usage', baseline_version: 1, item_id: 'hr', qty, date: today()}});
  const small = await usage(0.00004); assert.equal(small.status, 400); assert.match(small.data.error, /at most 4 decimals/);
  ok(await usage(1), 201);
  assert.deepEqual(ok(await usage(0.145), 201).overage, {qty: 0.145, priced: 'scope'});
  assert.equal(ledger(x, 'change_order')[0].fee_delta, 0.15);
});
