// The Dec 29 audit, the signed record: what the database keeps and refuses, what closing an account leaves for the
// client, and what a one-time code may back. Against `next start` and the disposable local database. Local-only.
import './support/ts-resolve.mjs';
import {test, before, beforeEach, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, createHmac, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {signIn, ack, coAck, requireLocalDatabase} from './support/local.mjs';
import {verifyRecordFile} from '../public/contractlock-verify.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173', LOG = process.env.SCOPEFLOW_OTP_DEV_LOG;
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
requireLocalDatabase();
const {getConnection} = await import('../db/connection.mjs');
const db = getConnection();
const S = await import('../lib/signing.ts'), {loadLedger, appendEntry, LedgerConflict} = await import('../lib/ledger-server.ts'), {recordPaidPayment} = await import('../lib/payment-record.ts');
const {loadSide, sideFileSection} = await import('../lib/side-record-server.ts'), {checkedTimestamps} = await import('../lib/record-proofs.ts');
const {digestOf, projectKey, keepPublishedHeads} = await import('../lib/heads.ts'), {housekeeping} = await import('../lib/jobs/housekeeping.ts');

const tag = randomUUID().slice(0, 8), hex = n => randomUUID().replaceAll('-', '').repeat(2).slice(0, n), now = () => new Date().toISOString();
const sha = s => createHash('sha256').update(s).digest('hex');
let owner, uid;
const one = async (q, ...v) => (await db.unsafe(q, v))[0];
const count = async (table, where, ...v) => Number((await one(`SELECT count(*)::int AS n FROM scopeflow.${table} WHERE ${where}`, ...v)).n);
const refused = (q, pattern, ...v) => assert.rejects(db.unsafe(q, v), pattern, q);
async function call(path, {method, body, cookie, headers = {}} = {}) {
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body ? {'Content-Type': 'application/json'} : {}), ...headers}, body: body && JSON.stringify(body)});
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data, headers: r.headers};
}
const is = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.data).slice(0, 400)); return r.data; };
const content = over => ({title: 'TEST record audit ' + tag, client: 'Fictional Client', deliverables: '', items: [{id: 'a', title: 'Design', qty: 1, unit: '', price: 10000, acceptance: ''}], client_inputs: [], exclusions: '', fee: 10000, currency: 'INR', tax_label: 'GST', tax_pct: 0, revisions: 1, due: '', notes: '', ...over});
const create = async (cookie = owner) => is(await call('/api/scopes', {cookie, body: content()}), 201).scope;
const patch = async (s, body, cookie = owner) => is(await call('/api/scopes/' + s.project_id, {method: 'PATCH', cookie, body}));
const decide = async (s, extra = {}, version = 1) => call('/api/review/' + s.token, {body: {...await ack(base, s.token, {decision: 'approved', signer: 'Ada Client', comment: '', version}), ...extra}});
const code = async s => JSON.parse(readFileSync(LOG, 'utf8').trim().split('\n').findLast(l => JSON.parse(l).version_id === s.id)).code;
const session = async (s, body = {}) => { is(await call(`/api/review/${s.token}/otp`, {body: {action: 'send', ...body}})); return is(await call(`/api/review/${s.token}/otp`, {body: {action: 'verify', code: await code(s)}})).otp_session; };
const entry = async (s, kind, payload) => is(await call(`/api/scopes/${s.project_id}/ledger`, {cookie: owner, body: {kind, baseline_version: 1, payload}}), 201);
const change = async (s, title) => entry(s, 'change_order', {title, reason: '', request_quote: '', add_items: [{id: 'c_' + hex(6), title, price: 500}], remove_item_ids: [], fee_delta: 500, days_delta: 0, revisions_delta: 0});
const keptByClient = async s => is(await call(`/api/review/${s.token}/side`, {body: {kind: 'point', payload: {topic: 'Guests', text: '240 now, not 200', name: 'Ada'}}}), 201);
/** Changes guarded rows the only way that is possible: as the table's owner, with its triggers off. */
async function tamper(table, q, ...v) {
  await db.unsafe(`ALTER TABLE scopeflow.${table} DISABLE TRIGGER USER`);
  try { await db.unsafe(q, v); } finally { await db.unsafe(`ALTER TABLE scopeflow.${table} ENABLE TRIGGER USER`); }
}
/** This process as a production server whose signing key is missing. */
async function withoutKey(work) {
  const {SCOPEFLOW_SIGNING_SECRET: secret, NODE_ENV: mode} = process.env;
  delete process.env.SCOPEFLOW_SIGNING_SECRET; process.env.NODE_ENV = 'production';
  const quiet = console.error; console.error = () => {};
  try { return await work(); } finally { process.env.SCOPEFLOW_SIGNING_SECRET = secret; if (mode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = mode; console.error = quiet; }
}
before(async () => { owner = await signIn(base, `record-audit-${tag}@example.test`); const s = await create(); uid = (await one('SELECT owner FROM scopeflow.projects WHERE id=$1', s.project_id)).owner; });
beforeEach(async () => { await db`DELETE FROM scopeflow.rate_limits`; });
after(async () => { await db.end({timeout: 1}); });

// ---- eSign ---------------------------------------------------------------------------------------------
test('REC-02: the fingerprint of a signed PDF is that of its bytes, also for rows saved before the fix', async () => {
  Object.assign(process.env, {SCOPEFLOW_ESIGN_PROVIDER: 'double', SCOPEFLOW_ESIGN_DOUBLE_SECRET: 'record-audit-esign'});
  const {POST} = await import('../app/api/esign/[provider]/callback/route.ts');
  const s = await create(); is(await decide(s));
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(Array.from({length: 512}, (_, i) => i % 256))]), id = 'dbl_' + hex(24);
  await db`INSERT INTO scopeflow.esign_records (id,project_id,version,provider,document_id,status,created) VALUES (${randomUUID()},${s.project_id},1,'double',${id},'requested',${now()})`;
  const raw = JSON.stringify({document_id: id, status: 'signed', signed_pdf: pdf.toString('base64')});
  const r = await POST(new Request(base + '/x', {method: 'POST', body: raw, headers: {'x-esign-signature': createHmac('sha256', 'record-audit-esign').update(raw).digest('hex')}}), {params: Promise.resolve({provider: 'double'})});
  assert.equal((await r.json()).signed_sha256, sha(pdf));
  assert.equal((await one('SELECT signed_sha256 AS h FROM scopeflow.esign_records WHERE document_id=$1', id)).h, sha(pdf));
  await tamper('esign_records', 'UPDATE scopeflow.esign_records SET signed_sha256=$1 WHERE document_id=$2', sha(pdf.toString('latin1')), id);
  const {receiptModel} = await import('../lib/receipt-server.ts');
  const model = await receiptModel(new Request(base + '/x', {headers: {host: new URL(base).host}}), await one('SELECT * FROM scopeflow.versions WHERE project_id=$1', s.project_id));
  assert.equal(model.esign.signed_sha256, sha(pdf));
});

// ---- Closing an account, deleting a draft ----------------------------------------------------------------
test('REC-03, VER-01, SEC-02, MON-PAY-02: closing an account keeps the client’s part and leaves nothing of the owner’s', async () => {
  const cookie = await signIn(base, `record-closing-${tag}@example.test`);
  const answered = await create(cookie), moved = await create(cookie), agreed = await create(cookie);
  const who = (await one('SELECT owner FROM scopeflow.projects WHERE id=$1', answered.project_id)).owner;
  is(await call('/api/review/' + answered.token)); await keptByClient(answered);
  // A second version the client was never sent stays the owner's draft.
  await db`INSERT INTO scopeflow.versions (id,project_id,version,token,content,status,created) VALUES (${randomUUID()},${answered.project_id},2,${hex(64)},${JSON.stringify(content({title: 'Never sent'}))},'pending',${now()})`;
  await db`UPDATE scopeflow.projects SET latest=2 WHERE id=${answered.project_id}`;
  // The contact of a draft that was sent but never answered was changed.
  await patch(moved, {client_email: `a-${tag}@example.test`}, cookie);
  is(await call(`/api/scopes/${moved.project_id}/review-link`, {cookie, body: {action: 'sent', via: 'copy'}}).then(r => r.status === 400 ? {...r, status: 200} : r));
  await db`INSERT INTO scopeflow.version_links (project_id,version,first_sent,sent_via) VALUES (${moved.project_id},1,${now()},'copy') ON CONFLICT DO NOTHING`;
  is(await call(`/api/scopes/${moved.project_id}/contact-change`, {cookie, body: {email: `b-${tag}@example.test`, reason: 'TEST moved', confirm: true}}));
  assert.equal(await count('contact_history', 'project_id=$1', moved.project_id), 1);
  is(await decide(agreed));
  // A payment begun just now on one account, an old one on another.
  const account = async (kind, made) => { const id = 'pa_' + hex(20); await db`INSERT INTO scopeflow.payment_accounts (id,owner,kind,status,created,updated) VALUES (${id},${who},${kind},'active',${now()},${now()})`;
    await db`INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,created,account_id) VALUES (${randomUUID()},${agreed.project_id},1,'razorpay',${'order_' + hex(12)},10000,'INR','created',${made},${id})`; return id; };
  const open = await account('razorpay_keys', now()), idle = await account('stripe_keys', '2026-01-01T00:00:00.000Z');
  await db`INSERT INTO scopeflow.oauth_grants (id,owner,client_id,client_name,domain,scope,resource,created) VALUES (${'g' + tag},${who},'c','C','x.test','s','r',${now()})`;
  await db`INSERT INTO scopeflow.otp_spend (id,owner,project_id,version_id,channel,destination_hash,units,day,created) VALUES (${randomUUID()},${who},'p','v','email','h',1,'2026-12-29',${now()})`;
  await db`INSERT INTO scopeflow.inbound_quarantine (id,project_id,received,sender,body,reason) VALUES (${randomUUID()},${agreed.project_id},${now()},'x@example.test','private words','unknown_sender')`;
  await db`INSERT INTO scopeflow.inbound_allow (project_id,address,created) VALUES (${agreed.project_id},'x@example.test',${now()})`;
  await db`INSERT INTO scopeflow.review_otps (id,version_id,email,code_hash,expires,created) VALUES (${randomUUID()},${agreed.id},'client.address@example.test','x',${now()},${now()})`;

  const closed = is(await call('/api/account', {method: 'DELETE', cookie, body: {confirmation: 'DELETE'}}));
  assert.equal(closed.projects_kept, 2);
  assert.equal(await count('projects', 'id=$1', moved.project_id), 0, 'a contact change does not keep a draft, nor block the closing');
  // The client still finds what they wrote, read-only, through the link they were sent.
  assert.equal(await count('side_entries', 'project_id=$1', answered.project_id), 1);
  assert.equal(await count('versions', 'project_id=$1 AND version=2', answered.project_id), 0, 'the unsent version went');
  const page = is(await call('/api/review/' + answered.token));
  assert.equal(page.readonly, true); assert.equal(page.side.count, 1); assert.equal(page.side.state, 'valid');
  is(await call(`/api/review/${answered.token}/side`, {body: {kind: 'point', payload: {topic: 'More', text: 'One more thing'}}}), 403);
  is(await decide(answered), 403);
  const keys = is(await call('/api/signing-key')).keys;
  assert.equal((await verifyRecordFile(is(await call(`/api/review/${answered.token}/record`)), {keys})).verdict, 'verified');
  is(await call('/api/review/' + agreed.token));
  for (const [table, where] of [['oauth_grants', 'owner=$1'], ['otp_spend', 'owner=$1'], ['inbound_quarantine', 'project_id IN (SELECT id FROM scopeflow.projects WHERE owner=$1)'], ['inbound_allow', 'project_id IN (SELECT id FROM scopeflow.projects WHERE owner=$1)'], ['review_otps', 'version_id IN (SELECT v.id FROM scopeflow.versions v JOIN scopeflow.projects p ON p.id=v.project_id WHERE p.owner=$1)']]) assert.equal(await count(table, where, who), 0, table);
  // The account a client may be paying into right now is switched off, and goes a week later at the earliest.
  assert.equal(await count('payments', 'project_id=$1', agreed.project_id), 2);
  assert.equal((await one('SELECT status FROM scopeflow.payment_accounts WHERE id=$1', open))?.status, 'disconnected');
  assert.equal(await count('payment_accounts', 'id=$1', idle), 0);
  await housekeeping(); assert.equal(await count('payment_accounts', 'id=$1', open), 1);
  await db`UPDATE scopeflow.payment_accounts SET disconnected_at='2026-01-01T00:00:00.000Z' WHERE id=${open}`;
  // Migration 0043: past that week it still stays while the order begun on it could be paid, for 30 days in all.
  await housekeeping(); assert.equal(await count('payment_accounts', 'id=$1', open), 1);
  await tamper('payments', "UPDATE scopeflow.payments SET created='2026-01-01T00:00:00.000Z' WHERE account_id=$1", open);
  await housekeeping(); assert.equal(await count('payment_accounts', 'id=$1', open), 0);
  // REC-13: nothing can be added to a closed record in any of its tables.
  for (const q of ["INSERT INTO scopeflow.contact_history (id,project_id,field,reason,at) VALUES ('x',$1,'email','r','t')", "INSERT INTO scopeflow.version_link_aliases (token,project_id,version,reason,created) VALUES ('x',$1,1,'r','t')",
    "INSERT INTO scopeflow.esign_records (id,project_id,version,provider,document_id,status,created) VALUES ('x',$1,1,'double','x','requested','t')", "INSERT INTO scopeflow.version_links (project_id,version) VALUES ($1,7)",
    "INSERT INTO scopeflow.side_files (id,project_id,owner,name,mime,size,copy_sha256,encrypted,data,created) VALUES ('x',$1,'o','n','image/png',1,'s',false,'x','t')",
    "INSERT INTO scopeflow.payment_claims (id,project_id,version,purpose,amount_minor,currency,utr,created) VALUES ('x',$1,1,'balance',1,'INR','UTR123456789','t')"]) await refused(q, /closed this account/, agreed.project_id);
  await db.unsafe("INSERT INTO scopeflow.cosign_invites (id,project_id,version,cosigner_id,role,token,created) VALUES ('x',$1,1,'c','r','t','t') ON CONFLICT DO NOTHING", [agreed.project_id]);
  assert.equal(await count('cosign_invites', 'project_id=$1', agreed.project_id), 0, 'left out quietly: the client’s own page asks for these');
});
test('VER-01, VER-04: a draft whose contact was changed can be deleted; one the client wrote on cannot', async () => {
  const s = await create();
  await patch(s, {client_email: `c-${tag}@example.test`});
  await db`INSERT INTO scopeflow.version_links (project_id,version,first_sent,sent_via) VALUES (${s.project_id},1,${now()},'copy') ON CONFLICT DO NOTHING`;
  is(await call(`/api/scopes/${s.project_id}/contact-change`, {cookie: owner, body: {email: `d-${tag}@example.test`, reason: 'TEST moved', confirm: true}}));
  is(await call('/api/scopes/' + s.project_id, {method: 'DELETE', cookie: owner, body: {confirmation: 'DELETE'}}));
  const kept = await create(); await keptByClient(kept);
  assert.equal(is(await call('/api/scopes/' + kept.project_id, {method: 'DELETE', cookie: owner, body: {confirmation: 'DELETE'}}), 409).code, 'has_client_evidence');
  assert.equal((await one('SELECT scopeflow.delete_project_tombstone($1,$2) AS r', kept.project_id, uid)).r, 'refused_ledger');
  const other = await create();
  await db`INSERT INTO scopeflow.contact_history (id,project_id,field,reason,at) VALUES (${randomUUID()},${other.project_id},'email','TEST',${now()})`;
  assert.equal((await one('SELECT scopeflow.delete_project_tombstone($1,$2) AS r', other.project_id, uid)).r, 'deleted');
});

// ---- Two writers ------------------------------------------------------------------------------------------
test('ARC-05: an entry written against an older end of the record is refused, and a private note reaches the client by fingerprint only', async () => {
  const s = await create(); is(await decide(s));
  const before = await loadLedger(s.project_id), write = (l, kind, payload) => appendEntry({baseline: l.baseline, expectedHead: l.head, kind, payload, actor: 'owner'});
  const first = await write(before, 'payment_received', {amount: 5, method: 'upi', received: '2026-12-01', reference: 'x', note: ''});
  await assert.rejects(write(before, 'payment_received', {amount: 6, method: 'upi', received: '2026-12-01', reference: 'y', note: ''}), e => e instanceof LedgerConflict);
  assert.equal(await count('ledger_entries', 'project_id=$1', s.project_id), 1);
  const now = await loadLedger(s.project_id); assert.equal(now.head, first.hash);
  assert.equal((await write(now, 'goodwill', {title: 'Private', value: 10, hours: 0, visible: false, note: ''})).seq, 2);
  const client = await loadLedger(s.project_id, {forClient: true});
  assert.deepEqual([client.entries[1].payload, client.agreement.goodwill_value], [null, 0]);
});

// ---- No seal, no entry -------------------------------------------------------------------------------------
test('REC-04: without the signing key no entry is written, a code is not spent, and a payment waits for its repeat', async () => {
  const s = await create(); is(await decide(s));
  const order = 'order_' + hex(14), event = {order_id: order, payment_id: 'pay_' + hex(14), event_id: 'e_' + hex(8), amount_minor: 100000, currency: 'INR'};
  await db`INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,created) VALUES (${randomUUID()},${s.project_id},1,'razorpay',${order},100000,'INR','created',${now()})`;
  const l = await loadLedger(s.project_id), payload = {amount: 5, method: 'upi', received: '2026-12-01', reference: 'x', note: ''};
  await withoutKey(async () => {
    await assert.rejects(appendEntry({baseline: l.baseline, expectedHead: l.head, kind: 'payment_received', payload, actor: 'owner'}), {name: 'SigningFailed'});
    await assert.rejects(recordPaidPayment(event, 'webhook'), /Signing is unavailable/);
    const {failure} = await import('../lib/server.ts'), {SigningFailed} = S;
    assert.equal(failure(new SigningFailed()).status, 503);
    const {checkDecisionProof} = await import('../lib/identity.ts');
    await assert.rejects(checkDecisionProof({versionId: s.id, requireOtp: true, otpSession: 'a'.repeat(64)}), {name: 'SigningFailed'});
  });
  assert.equal(await count('ledger_entries', 'project_id=$1', s.project_id), 0);
  assert.equal((await recordPaidPayment(event, 'webhook')).ledger, true, 'the provider’s next try records it');
  assert.equal((await loadLedger(s.project_id)).seal.state, 'valid');
});

// ---- One-time codes ------------------------------------------------------------------------------------------
test('REC-05: a code backs only the change order it was asked for', async () => {
  const s = await create(); await patch(s, {client_email: `e-${tag}@example.test`, require_otp: true}); is(await decide(s, {otp_session: await session(s)}));
  await db`UPDATE scopeflow.review_otps SET created='2026-01-01T00:00:00.000Z' WHERE version_id=${s.id}`;
  const settle = async (seq, otp_session) => call(`/api/review/${s.token}/change-order`, {body: await coAck(base, s.token, {seq, decision: 'approved', signer: 'Ada Client', comment: '', otp_session})});
  const first = (await change(s, 'First')).seq ?? 1;
  const alone = await session(s);
  assert.equal((await one('SELECT target FROM scopeflow.review_otps WHERE version_id=$1 ORDER BY created DESC LIMIT 1', s.id)).target, String(first), 'one is waiting, so the code is for that one');
  const second = (await change(s, 'Second')).seq ?? 2;
  assert.equal(is(await settle(second, alone), 401).code, 'otp_required');
  is(await settle(first, alone));
  // A code for something else on the same link does not say yes to money.
  const set = (action, target) => db`UPDATE scopeflow.review_otps SET action=${action},target=${target},consumed=NULL WHERE version_id=${s.id}`;
  for (const [action, target] of [['kept', '1'], ['delivery', null], ['payment', null], ['decision', null]]) { await set(action, target); is(await settle(second, alone), 401); }
  await set('change_order', String(second)); is(await settle(second, alone));
});
test('AGR-05: a changed contact ends the old one’s codes, and only the address that codes go to is "on file since"', async () => {
  const s = await create(); await patch(s, {client_email: `f-${tag}@example.test`, require_otp: true});
  await db`INSERT INTO scopeflow.version_links (project_id,version,first_sent,sent_via) VALUES (${s.project_id},1,${now()},'copy') ON CONFLICT DO NOTHING`;
  const old = await session(s);
  const moved = body => call(`/api/scopes/${s.project_id}/contact-change`, {cookie: owner, body: {reason: 'TEST moved', confirm: true, ...body}});
  const at = is(await moved({email: `g-${tag}@example.test`})).contact_since;
  assert.ok(at);
  assert.equal(is(await decide(s, {otp_session: old}), 401).code, 'otp_required');
  // Whatever still slips through is refused for not being the address on file.
  await db`UPDATE scopeflow.review_otps SET consumed=NULL WHERE version_id=${s.id}`;
  assert.equal(is(await decide(s, {otp_session: old}), 403).code, 'otp_required');
  // An open code of the old address is over too.
  await db`UPDATE scopeflow.review_otps SET created='2026-01-01T00:00:00.000Z' WHERE version_id=${s.id}`;
  is(await call(`/api/review/${s.token}/otp`, {body: {action: 'send'}})); const waiting = await code(s);
  is(await moved({email: `h-${tag}@example.test`}));
  assert.equal(is(await call(`/api/review/${s.token}/otp`, {body: {action: 'verify', code: waiting}}), 410).code, 'otp_expired');
  const emailSince = (await one('SELECT contact_since AS c FROM scopeflow.projects WHERE id=$1', s.project_id)).c;
  is(await moved({phone: '+919876543210'})); is(await moved({phone: ''}).then(r => r.status === 400 ? moved({phone: '+919876543211'}) : r));
  assert.equal((await one('SELECT contact_since AS c FROM scopeflow.projects WHERE id=$1', s.project_id)).c, emailSince, 'a change of the phone says nothing about the email');
  await db`UPDATE scopeflow.review_otps SET created='2026-01-01T00:00:00.000Z' WHERE version_id=${s.id}`;
  const done = is(await decide(s, {otp_session: await session(s)}));
  assert.equal(done.receipt.decision.contact_since, emailSince);
});
test('REC-12: a rewritten change of contact is shown with a broken seal', async () => {
  const s = await create(); await patch(s, {client_email: `i-${tag}@example.test`, require_otp: false});
  await db`INSERT INTO scopeflow.version_links (project_id,version,first_sent,sent_via) VALUES (${s.project_id},1,${now()},'copy') ON CONFLICT DO NOTHING`;
  is(await call(`/api/scopes/${s.project_id}/contact-change`, {cookie: owner, body: {email: `j-${tag}@example.test`, reason: 'TEST moved', confirm: true}}));
  const seal = async () => is(await call('/api/review/' + s.token)).contact_history[0].seal;
  assert.equal(await seal(), 'valid');
  await tamper('contact_history', "UPDATE scopeflow.contact_history SET from_masked='x***@y.test' WHERE project_id=$1", s.project_id);
  assert.equal(await seal(), 'invalid');
});
test('AGR-04: a countersignature that waited while a newer version was approved is not saved on the old one', async () => {
  const s = await create();
  await patch(s, {cosigners: [{id: 'finance', role: 'Finance approver'}]}); is(await decide(s));
  const link = is(await call('/api/scopes/' + s.project_id, {cookie: owner})).cosign_links[0].cosign_path, content_sha256 = (await ack(base, s.token, {})).content_sha256;
  let answer;
  await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'scopeflow:project:' + s.project_id}, 0))`;
    answer = call('/api' + link, {body: {signer: 'Fin Ance', acknowledged: true, content_sha256}});
    await new Promise(r => setTimeout(r, 1500));
    await tx`INSERT INTO scopeflow.versions (id,project_id,version,token,content,status,created,signer,decided) VALUES (${randomUUID()},${s.project_id},2,${hex(64)},${JSON.stringify(content())},'approved',${now()},'Ada',${now()})`;
    await tx`UPDATE scopeflow.projects SET latest=2 WHERE id=${s.project_id}`;
  });
  assert.equal(is(await answer, 409).code, 'not_approved');
  assert.equal(await count('version_cosigns', 'project_id=$1', s.project_id), 0);
});

// ---- Proofs --------------------------------------------------------------------------------------------------
test('REC-08, REC-11: a stored timestamp counts only for the entry it names, and a bad one is not handed out', async () => {
  const s = await create(); is(await decide(s));
  await entry(s, 'payment_received', {amount: 100, method: 'upi', received: '2026-12-01', reference: '', note: ''});
  await entry(s, 'payment_received', {amount: 200, method: 'upi', received: '2026-12-01', reference: '', note: ''});
  await keptByClient(s);
  const {timestampRecord} = await import('../lib/timestamps.ts'), l = await loadLedger(s.project_id), row = l.baseline;
  const honest = await timestampRecord(s.project_id, 1, 'ledger:2', l.head); assert.ok(honest);
  await db`INSERT INTO scopeflow.timestamps (id,project_id,version,subject,digest,tsa,token,gen_time,created) VALUES (${randomUUID()},${s.project_id},1,'ledger:999',${l.head},'x',${honest.token},${honest.gen_time},'t')`;
  const {anchorOf} = await import('../lib/ledger-server.ts');
  const states = Object.fromEntries((await checkedTimestamps(s.project_id, 1, await anchorOf(row), row)).map(t => [t.subject, t.state]));
  assert.equal(states['ledger:2'], 'valid'); assert.equal(states['ledger:999'], 'invalid');
  // The side record: the page's own rule (a token that holds) now also decides what goes into the file.
  const [e] = (await loadSide(s.project_id)).entries;
  await tamper('timestamps', 'DELETE FROM scopeflow.timestamps WHERE project_id=$1 AND subject=$2', s.project_id, 'side:1');
  await db`INSERT INTO scopeflow.timestamps (id,project_id,version,subject,digest,tsa,token,gen_time,created) VALUES (${randomUUID()},${s.project_id},0,'side:1',${e.hash},'x','GARBAGE',${now()},'t')`;
  assert.deepEqual((await sideFileSection(s.project_id, {forClient: true})).timestamps, []);
});
test('REC-11, REC-19: a published list that does not verify, or a head found in the wrong chain, is not accepted', async () => {
  const s = await create(); is(await decide(s)); await keptByClient(s);
  await entry(s, 'payment_received', {amount: 100, method: 'upi', received: '2026-12-01', reference: '', note: ''});
  const side = await loadSide(s.project_id), {sideKey} = await import('../lib/heads.ts'), date = '2998-01-01';
  const put = async (heads, digest, tsa = null) => { await tamper('head_digests', 'DELETE FROM scopeflow.head_digests WHERE date=$1', date);
    await db`INSERT INTO scopeflow.head_digests (date,digest,heads,projects,signature,tsa_token,created) VALUES (${date},${digest},${JSON.stringify(heads)},1,${S.signRecord(`scopeflow-heads-v1:${date}:${digest}`)},${tsa},'t')`; };
  try {
    const heads = [{p: sideKey(s.project_id), seq: 1, hash: side.head}];
    await put(heads, digestOf(heads));
    assert.equal((await loadSide(s.project_id)).state, 'valid');
    await put(heads, 'f'.repeat(64));
    const bad = await loadSide(s.project_id);
    assert.equal(bad.state, 'invalid'); assert.match(bad.reason, /does not verify/);
    // The agreement's published head, now only to be found in the side chain, is missing from its own.
    const crossed = [{p: projectKey(s.project_id), seq: 1, hash: side.head}];
    await put(crossed, digestOf(crossed));
    assert.deepEqual((await keepPublishedHeads('2999-01-01', [])).missing, crossed);
    // REC-21: only a late timestamp may be added to a published list.
    await refused('UPDATE scopeflow.head_digests SET projects=9 WHERE date=$1', /immutable/, date);
    await refused("UPDATE scopeflow.head_digests SET created='x' WHERE date=$1", /immutable/, date);
    await db`UPDATE scopeflow.head_digests SET tsa='x',tsa_token='x',tsa_gen_time='x' WHERE date=${date}`;
    // REC-19: until it has its timestamp, a list is not cached for good.
    const past = '2001-01-01';
    await db`INSERT INTO scopeflow.head_digests (date,digest,heads,projects,created) VALUES (${past},${digestOf([])},'[]',0,'t') ON CONFLICT DO NOTHING`;
    assert.doesNotMatch((await call('/api/heads/' + past)).headers.get('cache-control'), /immutable/);
    await db`UPDATE scopeflow.head_digests SET tsa_token='x' WHERE date=${past} AND tsa_token IS NULL`;
    assert.match((await call('/api/heads/' + past)).headers.get('cache-control'), /immutable/);
  } finally { await tamper('head_digests', "DELETE FROM scopeflow.head_digests WHERE date IN ('2998-01-01','2001-01-01')"); }
});

// ---- The database refuses --------------------------------------------------------------------------------------
test('REC-13: a kept file goes only with the entry that says so; what was never kept is still cleared', async () => {
  const s = await create();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const upload = async () => { const form = new FormData(); form.set('project', s.project_id); form.set('project_id', s.project_id); form.set('file', new File([png], 'wall.png', {type: 'image/png'}));
    const r = await fetch(`${base}/api/side-files?project=${s.project_id}&name=wall.png`, {method: 'POST', headers: {Origin: base, Cookie: owner, 'Content-Type': 'image/png'}, body: png}); return {status: r.status, data: await r.json()}; };
  const f = is(await upload(), 201).file, file = {...f, sha256: sha(png)};
  is(await call(`/api/scopes/${s.project_id}/side`, {cookie: owner, body: {kind: 'kept', payload: {title: 'The wall', what: 'photo', files: [file]}}}), 201);
  await refused('DELETE FROM scopeflow.side_files WHERE id=$1', /removed only with an entry/, f.id);
  await refused('TRUNCATE scopeflow.side_files', /truncated/);
  is(await call(`/api/scopes/${s.project_id}/side`, {cookie: owner, body: {kind: 'file_removed', payload: {ref_seq: 1, file_id: f.id, copy_sha256: f.copy_sha256}}}), 201);
  assert.equal(await count('side_files', 'id=$1', f.id), 0);
  const loose = is(await upload(), 201).file.id;
  await db`UPDATE scopeflow.side_files SET created='2026-01-01T00:00:00.000Z' WHERE id=${loose}`.catch(() => tamper('side_files', "UPDATE scopeflow.side_files SET created='2026-01-01T00:00:00.000Z' WHERE id=$1", loose));
  await housekeeping();
  assert.equal(await count('side_files', 'id=$1', loose), 0);
});
test('VER-05: ContractLock’s own invoices and billing events cannot be rewritten or emptied', async () => {
  const id = randomUUID(), seq = 900_000_000 + Math.floor(Math.random() * 1e6);
  try {
    await db`INSERT INTO scopeflow.billing_invoices (id,owner,seq,number,provider,provider_payment,amount_minor,currency,issued,content) VALUES (${id},'x',${seq},${'T-' + seq},'stripe',${id},100,'INR','t','{}')`;
    await db`INSERT INTO scopeflow.billing_superseded (provider,subscription,owner,replaced_by,superseded_at) VALUES ('stripe',${id},'x','y','t')`;
    await db`INSERT INTO scopeflow.billing_events (provider,event_id,owner,kind,received) VALUES ('stripe',${id},'x','k','t')`;
    const no = async (q, pattern = /immutable|cannot be/) => { await refused(q, pattern); };
    await no(`UPDATE scopeflow.billing_invoices SET amount_minor=1 WHERE id='${id}'`); await no(`DELETE FROM scopeflow.billing_invoices WHERE id='${id}'`);
    await no(`UPDATE scopeflow.billing_superseded SET owner='z' WHERE subscription='${id}'`); await no(`DELETE FROM scopeflow.billing_superseded WHERE subscription='${id}'`);
    await db`UPDATE scopeflow.billing_superseded SET cancelled_at='t' WHERE subscription=${id}`;
    await no(`UPDATE scopeflow.billing_events SET kind='z' WHERE event_id='${id}'`);
    await db`DELETE FROM scopeflow.billing_events WHERE event_id=${id}`;
    for (const t of ['billing_invoices', 'billing_events', 'billing_superseded']) await no('TRUNCATE scopeflow.' + t, /truncated/);
  } finally { await tamper('billing_invoices', 'DELETE FROM scopeflow.billing_invoices WHERE id=$1', id); await tamper('billing_superseded', 'DELETE FROM scopeflow.billing_superseded WHERE subscription=$1', id); }
});
test('REC-21: nothing on a project under legal hold is redacted, whoever asks', async () => {
  const s = await create(); is(await decide(s));
  const redact = () => db.begin(async tx => { await tx`SELECT set_config('scopeflow.redact','on',true)`; await tx`UPDATE scopeflow.versions SET decision_context=(decision_context::jsonb || '{"ip":"redacted","user_agent":"redacted"}'::jsonb)::text WHERE project_id=${s.project_id}`; });
  await patch(s, {legal_hold: true, legal_hold_reason: 'TEST'});
  await assert.rejects(redact(), /legal hold/);
  await patch(s, {legal_hold: false}); await redact();
  assert.equal((await loadLedger(s.project_id)).seal.state, 'valid', 'a redacted decision still verifies');
});
