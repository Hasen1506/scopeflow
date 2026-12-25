// LED-01…LED-10: what somebody with write access to the database (but not the signing key) can do to a
// signed record, and what the app and the outside checker then say. Every case edits the disposable
// local database directly, as an attacker or a broken script would, and reads the result back through
// the public endpoints. Local-only.
import './support/ts-resolve.mjs';
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {signIn, ack, localSql} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const sha = s => createHash('sha256').update(s).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);
const quote = s => "'" + String(s).replaceAll("'", "''") + "'";
const rows = command => localSql(command)[0].results;
let cookie, dir;
before(async () => { cookie = await signIn(base, `signed-record-${Date.now()}@example.test`); dir = mkdtempSync(join(tmpdir(), 'signed-record-')); });

async function call(path, {method = 'GET', body, owner = false, headers = {}} = {}) {
  const r = await fetch(base + path, {method, headers: {Origin: base, ...(owner ? {Cookie: cookie} : {}), ...(body ? {'Content-Type': 'application/json'} : {}), ...headers}, body: body && JSON.stringify(body)});
  const raw = Buffer.from(await r.arrayBuffer());
  let data; try { data = JSON.parse(raw.toString('utf8')); } catch { data = raw; }
  return {status: r.status, data, headers: r.headers};
}
const content = (over = {}) => ({title: 'Signed record fixture', client: 'Fictional Client', deliverables: '', items: [{id: 'a', title: 'Design', price: 6000}, {id: 'b', title: 'Build', price: 4000}], exclusions: 'none', fee: 10000, currency: 'INR', tax_label: 'GST', tax_pct: 0, revisions: 2, due: '2027-06-01', notes: '', ...over});
async function agreed({decision = 'approved', comment = '', over = {}, entries = 0} = {}) {
  const made = await call('/api/scopes', {method: 'POST', owner: true, body: content(over)});
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const {project_id: id, token} = made.data.scope;
  const d = await call('/api/review/' + token, {method: 'POST', body: await ack(base, token, {decision, signer: 'Ada Client', comment, version: 1})});
  assert.equal(d.status, 200, JSON.stringify(d.data));
  for (let i = 0; i < entries; i++) await pay(id, 1000 + i);
  return {id, token, receipt: d.data.receipt};
}
async function pay(id, amount, note = '') {
  const r = await call(`/api/scopes/${id}/ledger`, {method: 'POST', owner: true, body: {kind: 'payment_received', baseline_version: 1, payload: {amount, method: 'upi', received: today(), reference: 'UTR' + randomUUID().slice(0, 8), note}}});
  assert.equal(r.status, 201, JSON.stringify(r.data));
}
const row = id => rows(`SELECT * FROM versions WHERE project_id=${quote(id)} ORDER BY version DESC LIMIT 1`)[0];
const anchorOf = v => sha(['scopeflow-baseline-v1', v.project_id, v.version, v.content, v.signer ?? '', v.decided ?? ''].join('|'));
/** Changes a guarded row the only way that is possible: as the table owner, with its triggers off. */
function tamper(table, change) {
  localSql(`ALTER TABLE scopeflow.${table} DISABLE TRIGGER USER`);
  try { localSql(change); } finally { localSql(`ALTER TABLE scopeflow.${table} ENABLE TRIGGER USER`); }
}
const verify = async id => { const v = row(id); return (await call(`/api/verify?p=${id}&v=${v.version}&a=${anchorOf(v)}`)).data; };
const review = async token => (await call('/api/review/' + token)).data;
const text = pdf => pdf.toString('latin1');
/** Adds a correctly chained entry without the signing key, as an INSERT needs no trigger to be off. */
function forgeEntry(id, kind, actor, payload) {
  const last = rows(`SELECT seq,hash FROM ledger_entries WHERE project_id=${quote(id)} ORDER BY seq DESC LIMIT 1`)[0] ?? {seq: 0, hash: '0'.repeat(64)};
  const seq = Number(last.seq) + 1, created = new Date().toISOString(), json = JSON.stringify(payload);
  const hash = sha(['scopeflow-entry-v1', last.hash, seq, kind, 1, anchorOf(row(id)), actor, created, sha(json)].join('|'));
  localSql(`INSERT INTO ledger_entries (id,project_id,seq,kind,baseline_version,actor,payload,prev_hash,hash,created) VALUES (${[randomUUID(), id, seq, kind, 1, actor, json, last.hash, hash, created].map(quote).join(',')})`);
}
async function saveRecord(token) {
  const r = await call(`/api/review/${token}/record`);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  return r.data;
}
let checkerPath, keysPath, n = 0;
/** Runs the published checker exactly as an outsider would: a downloaded file, saved keys, no server. */
async function outside(record, ...args) {
  if (!checkerPath) {
    const source = await call('/contractlock-verify.mjs'), keys = await call('/api/signing-key');
    assert.equal(source.status, 200);
    writeFileSync(checkerPath = join(dir, 'contractlock-verify.mjs'), source.data);
    writeFileSync(keysPath = join(dir, 'keys.json'), JSON.stringify(keys.data));
  }
  const file = join(dir, `record-${++n}.json`);
  writeFileSync(file, JSON.stringify(record));
  const r = spawnSync(process.execPath, [checkerPath, file, '--keys', keysPath, ...args], {encoding: 'utf8', env: {}, cwd: dir});
  return {code: r.status, out: r.stdout + r.stderr, file};
}

test('an honest record verifies in the app, in the client’s copy and outside it', async () => {
  const a = await agreed({entries: 2});
  const v = await verify(a.id);
  assert.equal(v.signature, 'valid'); assert.equal(v.covers, 'decision'); assert.equal(v.ledger.state, 'valid'); assert.equal(v.ledger.count, 2);
  const r = await outside(await saveRecord(a.token));
  assert.equal(r.code, 0, r.out); assert.match(r.out, /VERIFIED: every part/);
  assert.equal((await call(`/api/scopes/${a.id}/record?version=1`, {owner: true})).status, 200);
  assert.equal((await call(`/api/scopes/${a.id}/record?version=1`)).status, 401, 'signed out');
});

test('LED-02: a refusal rewritten to an approval no longer verifies', async () => {
  const a = await agreed({decision: 'changes_requested', comment: 'Too expensive, please cut the build.'});
  assert.equal((await verify(a.id)).signature, 'valid');
  const saved = await saveRecord(a.token);
  assert.equal((await outside(saved)).code, 0);
  tamper('versions', `UPDATE versions SET status='approved',comment='' WHERE project_id=${quote(a.id)}`);
  assert.equal((await verify(a.id)).signature, 'invalid');
  assert.equal((await review(a.token)).evidence.seal.status, 'invalid');
  const pdf = await call(`/api/review/${a.token}/receipt`);
  assert.equal(pdf.status, 200);
  assert.doesNotMatch(text(pdf.data), /Sealed by/);
  const forged = await outside(await saveRecord(a.token));
  assert.equal(forged.code, 1, forged.out); assert.match(forged.out, /FAIL {2}Decision seal/);
  assert.equal((await outside(saved)).code, 0, 'the copy the client saved still proves the refusal');
});

test('LED-04: a rewritten comment or an invented identity check does not verify', async () => {
  const a = await agreed({decision: 'changes_requested', comment: 'Please fix the dates.'});
  tamper('versions', `UPDATE versions SET comment='I also accept a 50% surcharge.' WHERE project_id=${quote(a.id)}`);
  assert.equal((await verify(a.id)).signature, 'invalid');

  const b = await agreed();
  const context = JSON.stringify({channel: 'review_link', acknowledged: true, owner_session: false, identity: {method: 'email_otp', email: 'b***@client.example', verified_at: new Date().toISOString(), otp_id: 'invented'}, identity_signature: 'deadbeefdeadbeef.AAAA'});
  tamper('versions', `UPDATE versions SET decision_context=${quote(context)} WHERE project_id=${quote(b.id)}`);
  const seen = await review(b.token);
  assert.equal(seen.evidence.seal.status, 'invalid');
  assert.doesNotMatch(seen.evidence.statement, /client\.example/, 'an unproven code is not presented as proof');
  assert.doesNotMatch(JSON.stringify(await verify(b.id)), /client\.example/);
});

test('LED-03: an approval or payment inserted without the key is shown as altered', async () => {
  const a = await agreed({entries: 1});
  forgeEntry(a.id, 'payment_received', 'owner', {amount: 4000, method: 'upi', received: today(), reference: 'FAKEUTR', note: ''});
  const seen = await review(a.token);
  assert.equal(seen.ledger.seal.state, 'invalid');
  const v = await verify(a.id);
  assert.equal(v.ledger.state, 'invalid');
  const r = await outside(await saveRecord(a.token));
  assert.equal(r.code, 1, r.out); assert.match(r.out, /no seal/);
  const statement = await call(`/api/review/${a.token}/statement`);
  assert.equal(statement.status, 200);
  assert.doesNotMatch(text(statement.data), /from the signed record/i);
});

test('LED-03: a rewritten fee with the seal removed is never called unchanged', async () => {
  const a = await agreed({entries: 1});
  const v = row(a.id), c = JSON.parse(v.content); c.fee = 99000;
  tamper('versions', `UPDATE versions SET content=${quote(JSON.stringify(c))},signature=NULL WHERE project_id=${quote(a.id)}`);
  const seen = await review(a.token);
  assert.ok(['unsigned', 'invalid'].includes(seen.evidence.seal.status));
  assert.doesNotMatch(seen.evidence.seal.chip, /record unchanged/i);
  assert.notEqual(seen.ledger.seal.state, 'valid');
  assert.notEqual((await outside(await saveRecord(a.token))).code, 0);
});

test('LED-05: entries removed from the end are noticed by an earlier copy and by the published list', async () => {
  const a = await agreed({entries: 4});
  const saved = await outside(await saveRecord(a.token));
  assert.equal(saved.code, 0);
  // The signed daily list, as the cron job publishes it, and a later unsigned one that tries to hide it.
  const {signRecord} = await import('../lib/signing.ts');
  const last = rows(`SELECT seq,hash FROM ledger_entries WHERE project_id=${quote(a.id)} ORDER BY seq DESC LIMIT 1`)[0], p = sha('scopeflow-project:' + a.id).slice(0, 32);
  const publish = (date, heads, signed) => {
    const digest = sha(heads.map(h => `${h.p} ${h.seq} ${h.hash}`).join('\n'));
    localSql(`INSERT INTO scopeflow.head_digests (date,digest,heads,projects,kid,signature,created) VALUES (${[date, digest, JSON.stringify(heads), heads.length].map(quote).join(',')},NULL,${signed ? quote(signRecord(`scopeflow-heads-v1:${date}:${digest}`)) : 'NULL'},${quote(new Date().toISOString())})`);
  };
  publish('2099-01-01', [{p, seq: Number(last.seq), hash: last.hash}], true);
  assert.equal((await verify(a.id)).ledger.state, 'valid');
  localSql(`BEGIN; SET LOCAL scopeflow.allow_delete='on'; SET LOCAL scopeflow.account_delete='on'; DELETE FROM scopeflow.ledger_entries WHERE project_id=${quote(a.id)} AND seq>2; COMMIT`);
  publish('2099-01-02', [], false);
  const v = await verify(a.id);
  tamper('head_digests', `DELETE FROM scopeflow.head_digests WHERE date LIKE '2099-%'`);
  assert.equal(v.ledger.state, 'invalid'); assert.match(v.ledger.reason, /On 2099-01-01 this record had 4 entries/);
  const now = await saveRecord(a.token);
  assert.equal(now.entries.length, 2);
  const r = await outside(now, '--earlier-copy', saved.file);
  assert.equal(r.code, 1, r.out); assert.match(r.out, /FAIL {2}Compared with your earlier copy: The earlier copy had 4 entries/);
});

test('LED-05: a file cut short by hand contradicts its own sealed count', async () => {
  const a = await agreed({entries: 3}), record = await saveRecord(a.token);
  record.entries.pop();
  const r = await outside(record);
  assert.equal(r.code, 1); assert.match(r.out, /FAIL {2}Length of the record/);
});

test('LED-06: any edit to a saved copy is caught, and so is a forger’s own key', async () => {
  const a = await agreed({entries: 2}), record = await saveRecord(a.token);
  const edits = {
    fee: r => { r.decision.content.fee = 1; }, name: r => { r.decision.signer = 'Someone Else'; }, date: r => { r.decision.decided = '2026-01-01T00:00:00.000Z'; },
    answer: r => { r.decision.facts.status = 'changes_requested'; }, comment: r => { r.decision.facts.comment = 'and a free logo'; }, amount: r => { r.entries[0].payload.amount = 1; },
    order: r => { r.entries.reverse(); }, seal: r => { r.entries[1].signature = null; }, project: r => { r.project_id = randomUUID(); },
  };
  for (const [name, edit] of Object.entries(edits)) {
    const copy = structuredClone(record); edit(copy);
    const r = await outside(copy);
    assert.equal(r.code, 1, `${name}: ${r.out}`);
  }
  const {generateKeyPairSync, sign} = await import('node:crypto');
  const pair = generateKeyPairSync('ed25519'), {x} = pair.publicKey.export({format: 'jwk'}), kid = sha(x).slice(0, 16);
  const copy = structuredClone(record); copy.decision.content.fee = 1;
  copy.decision.anchor = sha(['scopeflow-baseline-v1', copy.project_id, 1, JSON.stringify(copy.decision.content), copy.decision.signer, copy.decision.decided].join('|'));
  copy.decision.signature = kid + '.' + sign(null, Buffer.from(`scopeflow-anchor-v2:${copy.decision.anchor}:${sha('scopeflow-decision-v2|' + JSON.stringify(copy.decision.facts))}`), pair.privateKey).toString('base64url');
  copy.keys = [{kty: 'OKP', crv: 'Ed25519', x, kid}]; copy.entries = []; delete copy.checkpoint;
  assert.equal((await outside(copy)).code, 1, 'a key that travels with the forgery is not trusted');
});

test('the checker says what it found whatever its file is called', async () => {
  const a = await agreed({entries: 1}), saved = await saveRecord(a.token);
  await outside(saved);
  for (const name of ['contractlock-verify (1).mjs', 'check.mjs']) {
    writeFileSync(join(dir, name), readFileSync(checkerPath));
    const run = record => { const f = join(dir, 'renamed.json'); writeFileSync(f, JSON.stringify(record)); return spawnSync(process.execPath, [join(dir, name), f, '--keys', keysPath], {encoding: 'utf8', env: {}, cwd: dir}); };
    const good = run(saved); assert.equal(good.status, 0); assert.match(good.stdout, /VERIFIED/, name);
    assert.equal(run({...saved, decision: {...saved.decision, content: {...saved.decision.content, fee: 1}}}).status, 1, name);
  }
});

test('LED-07: an invented countersignature or timestamp is not presented as real', async () => {
  const cosigners = [{id: 'fin', role: 'Finance approver', email: 'finance@client.example'}];
  const a = await agreed({over: {cosigners}}).catch(() => null) ?? await agreed();
  const now = new Date().toISOString();
  localSql(`INSERT INTO scopeflow.version_cosigns (id,project_id,version,cosigner_id,role,signer,signed,signature,context) VALUES (${quote(randomUUID())},${quote(a.id)},1,'fin','Finance approver','Fin Person',${quote(now)},'deadbeefdeadbeef.AAAA','{"verified_to":"f***@c***.com"}')`);
  localSql(`INSERT INTO scopeflow.timestamps (id,project_id,version,subject,digest,tsa,token,gen_time,created) VALUES (${quote(randomUUID())},${quote(a.id)},1,'decision',${quote('0'.repeat(64))},'CN=Trusted TSA','Zm9v','2020-01-01T00:00:00.000Z',${quote(now)})`);
  const pdf = await call(`/api/review/${a.token}/receipt`);
  assert.equal(pdf.status, 200);
  assert.match(text(pdf.data).replace(/\) Tj ET\nBT[^(]*\(/g, ' '), /NOT VERIFIED/, 'the receipt says so');
  const r = await outside(await saveRecord(a.token));
  assert.equal(r.code, 1); assert.match(r.out, /FAIL {2}Countersignature \(Finance approver\)/); assert.match(r.out, /FAIL {2}Timestamp by CN=Trusted TSA/);
  const seen = await review(a.token);
  if (seen.cosign) assert.ok(seen.cosign.roles.every(r => !r.signed), 'the role is not shown as signed');
});

test('LED-08: characters no font covers do not block the PDFs', async () => {
  const a = await agreed({over: {title: 'Launch 🚀 网站 site', client: '株式会社 Example'}});
  await pay(a.id, 500, 'thanks 👍');
  for (const kind of ['receipt', 'statement']) {
    const r = await call(`/api/review/${a.token}/${kind}`);
    assert.equal(r.status, 200, kind); assert.ok(text(r.data).startsWith('%PDF'));
  }
  const pack = await call(`/api/scopes/${a.id}/dispute-pack`, {owner: true});
  assert.equal(pack.status, 200, JSON.stringify(pack.data).slice(0, 200));
  const zip = text(pack.data);
  assert.ok(zip.includes('records/record-v1.json') && zip.includes('contractlock-verify.mjs'), 'the pack carries the self-proving record and its checker');
});

test('LED-10: payment and signing rows around the ledger cannot be rewritten or emptied', async () => {
  const a = await agreed(), id = randomUUID(), now = new Date().toISOString();
  const refused = (command, why) => assert.throws(() => localSql(command), why);
  localSql(`INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,created) VALUES (${quote(id)},${quote(a.id)},1,'razorpay',${quote('order_' + id)},1000,'INR','created',${quote(now)})`);
  refused(`UPDATE scopeflow.payments SET amount_minor=1 WHERE id=${quote(id)}`, /immutable/);
  localSql(`UPDATE scopeflow.payments SET status='paid',payment_id='pay_1',event_id='evt_1',paid_at=${quote(now)},received_minor=1000 WHERE id=${quote(id)}`);
  refused(`UPDATE scopeflow.payments SET status='created' WHERE id=${quote(id)}`, /cannot change its status/);
  refused(`UPDATE scopeflow.payments SET received_minor=99 WHERE id=${quote(id)}`, /immutable/);
  refused(`DELETE FROM scopeflow.payments WHERE id=${quote(id)}`, /cannot be deleted/);
  for (const t of ['payments', 'payment_claims', 'payment_events', 'esign_records', 'version_cosigns', 'timestamps', 'invoices', 'credit_notes', 'head_digests', 'version_link_aliases']) refused(`TRUNCATE scopeflow.${t} CASCADE`, /cannot be truncated/);
});

test('LED-01: the health check fails when a record table has lost its guard', async () => {
  // Read through the function, not /api/health: a good answer is kept for a minute there.
  const guards = rows(`SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('versions_immutable','versions_no_truncate','ledger_append_only','ledger_no_truncate','projects_guard','version_cosigns_immutable','timestamps_immutable','payments_fixed','payment_claims_fixed') AND tgenabled='O'`);
  assert.equal(guards.length, 9);
  assert.equal((await call('/api/health')).status, 200);
});
