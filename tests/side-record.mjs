// The side record over HTTP: photos and messages kept before and after a yes, questions and answers from both
// sides, who may see and change what, and what survives deletion. Local fixtures only.
import {signIn, localSql, ack} from './support/local.mjs';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync, existsSync} from 'node:fs';
import {verifyRecordFile, findKeptFile} from '../public/contractlock-verify.mjs';
const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'This suite creates disposable LOCAL fixtures only.');
const cookie = await signIn(base, 'side-' + randomUUID() + '@example.test'), other = await signIn(base, 'side-other-' + randomUUID() + '@example.test');
async function call(path, method = 'GET', data, {auth = cookie, headers = {}, raw} = {}) {
  const r = await fetch(base + path, {method, headers: {...(auth ? {cookie: auth} : {}), Origin: base, ...(data !== undefined ? {'Content-Type': 'application/json'} : {}), ...headers}, body: raw ?? (data !== undefined ? JSON.stringify(data) : undefined)});
  const bytes = Buffer.from(await r.arrayBuffer()); let value; try { value = JSON.parse(bytes.toString()); } catch { value = bytes; }
  return {status: r.status, value, bytes, headers: r.headers};
}
let passed = 0;
const ok = (r, n) => { assert.equal(r.status, n, JSON.stringify(r.value).slice(0, 400)); passed++; return r.value; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); passed++; };
const sha = b => createHash('sha256').update(b).digest('hex');
const jpeg = (n, size = 900) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size, n), Buffer.from([0xff, 0xd9])]);
const scope = (over = {}) => ({title: 'Flat 4B ' + randomUUID().slice(0, 6), client: 'Fictional Landlord', deliverables: '', items: [{id: 'rent', title: 'Eleven months of rent', price: 1000}], client_inputs: [], exclusions: '', fee: 1000, currency: 'USD', revisions: 0, due: '2027-12-01', notes: '', ...over});
async function project(over) { const r = ok(await call('/api/scopes', 'POST', scope(over)), 201).scope; return {id: r.project_id, token: r.token, side: `/api/scopes/${r.project_id}/side`, link: `/api/review/${r.token}`}; }
async function upload(p, bytes, name = 'wall.jpg', o) { return call(`/api/side-files?project=${p.id}&name=${encodeURIComponent(name)}`, 'POST', undefined, {raw: bytes, headers: {'Content-Type': 'application/octet-stream'}, ...o}); }
const file = (f, original) => ({...f, sha256: sha(original)});
const client = {auth: null};

// ---- Before anyone has agreed: a photo is kept, and its original is on the phone, not here -----------------
const p = await project(), original = jpeg(1, 4000), copy = jpeg(1);
const f = ok(await upload(p, copy), 201).file;
eq([f.mime, f.size, f.copy_sha256], ['image/jpeg', copy.length, sha(copy)]);
const kept = {title: 'Wall by the window, first day', what: 'photo', note: '', happened: '2026-12-01', files: [file(f, original)]}, request_id = randomUUID();
let r = ok(await call(p.side, 'POST', {kind: 'kept', payload: kept, request_id}), 201);
eq([r.seq, r.side.count, r.side.state, r.side.items[0].strength], [1, 1, 'valid', 'kept']);
eq(ok(await call(p.side, 'POST', {kind: 'kept', payload: kept, request_id}), 200).replayed, true, 'the same press sent twice keeps it once');
ok(await call(p.side, 'POST', {kind: 'kept', payload: {...kept, title: 'Something else'}, request_id}), 409);
ok(await call(p.side, 'POST', {kind: 'kept', payload: {...kept, title: 'Same file again'}}), 409 /* a file belongs to one entry */ );

// ---- Uploads: only pictures and PDFs, only the owner, only within the limit; the type is read from the bytes
ok(await upload(p, Buffer.from('<script>alert(1)</script>'), 'x.jpg'), 415);
ok(await upload(p, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'x.svg'), 415);
ok(await upload(p, jpeg(2, 4_100_000)), 413);
eq(ok(await upload(p, jpeg(3, 2_600_000)), 201).file.size, 2_600_006, 'more than the 1 MB the proxy would pass');
ok(await upload(p, Buffer.alloc(0)), 400);
ok(await upload(p, copy, 'wall.jpg', {auth: other}), 404); ok(await upload(p, copy, 'wall.jpg', client), 401);
ok(await upload(p, copy, 'wall.jpg', {headers: {Origin: 'https://evil.example'}}), 403);
// What an entry says about a file must be what was stored, on this project.
const q = await project(), loose = ok(await upload(q, jpeg(4)), 201).file;
ok(await call(p.side, 'POST', {kind: 'kept', payload: {title: 'Not mine', what: 'photo', files: [file(loose, original)]}}), 409);
ok(await call(q.side, 'POST', {kind: 'kept', payload: {title: 'Wrong print', what: 'photo', files: [{...file(loose, original), copy_sha256: 'f'.repeat(64)}]}}), 409);

// ---- The other side sees it on their link, without an account, and says it is right -----------------------
const own = await call(`${p.side}/files/${f.id}`); ok(own, 200); eq(sha(own.bytes), f.copy_sha256);
eq([own.headers.get('content-type'), own.headers.get('x-content-type-options'), own.headers.get('cache-control')], ['image/jpeg', 'nosniff', 'private, no-store']);
ok(await call(`${p.side}/files/${f.id}`, 'GET', undefined, {auth: other}), 404); ok(await call(p.side, 'GET', undefined, {auth: other}), 404); ok(await call(p.side, 'GET', undefined, client), 401);
ok(await call(`${q.link}/side/files/${f.id}`, 'GET', undefined, client), 404 /* another agreement's link opens nothing here */);
await new Promise(r => setTimeout(r, 5));
let seen = ok(await call(p.link, 'GET', undefined, client), 200).side;
eq([seen.items.length, seen.items[0].title], [1, kept.title]);
eq(ok(await call(p.side), 200).items[0].strength, 'seen');
eq(sha((await call(`${p.link}/side/files/${f.id}`, 'GET', undefined, client)).bytes), f.copy_sha256);
const right = {kind: 'kept_answer', payload: {ref_seq: 1, answer: 'right', signer: 'Asha Rao'}};
ok(await call(p.link + '/side', 'POST', right), 403 /* not from the owner's own browser */);
ok(await call(p.link + '/side', 'POST', {...right, payload: {...right.payload, answer: 'wrong'}}, client), 400 /* say what is wrong */);
r = ok(await call(p.link + '/side', 'POST', right, client), 201); assert.ok(r.receipt.signature); passed++;
eq(ok(await call(p.side), 200).items[0].strength, 'agreed');
ok(await call(p.link + '/side', 'POST', {kind: 'kept', payload: {title: 'Mine', what: 'note', note: 'Hello there'}}, client), 400 /* they answer, they do not write the owner's part */);

// ---- A private note is only a fingerprint to them, until it is shown --------------------------------------
const g = ok(await upload(p, jpeg(5), 'secret.jpg'), 201).file;
ok(await call(p.side, 'POST', {kind: 'kept', payload: {title: 'He shouted on the phone', what: 'photo', note: 'Kept for myself', visible: false, files: [file(g, original)]}}), 201);
let page = await call(p.link, 'GET', undefined, client); ok(page, 200);
eq(page.value.side.private_entries, 1); assert.ok(!page.bytes.toString().includes('shouted') && !page.bytes.toString().includes(g.id)); passed++;
ok(await call(`${p.link}/side/files/${g.id}`, 'GET', undefined, client), 404);
ok(await call(p.link + '/side', 'POST', {kind: 'kept_answer', payload: {ref_seq: 3, answer: 'right', signer: 'Asha Rao'}}, client), 409);
ok(await call(p.side, 'POST', {kind: 'shown', payload: {ref_seq: 3}}), 201);
eq(ok(await call(p.link, 'GET', undefined, client), 200).side.items.length, 2); ok(await call(`${p.link}/side/files/${g.id}`, 'GET', undefined, client), 200);

// ---- Back and forth on one point; two answers at once do not both land ------------------------------------
ok(await call(p.side, 'POST', {kind: 'point', payload: {topic: 'Deposit', text: 'It comes back within 7 days', amount: 500, amount_is: 'total'}}), 201);
let point = ok(await call(p.link, 'GET', undefined, client), 200).side.points[0]; eq([point.turn, point.state], ['client', 'open']);
ok(await call(p.link + '/side', 'POST', {kind: 'point_reply', payload: {ref_seq: point.seq, to_seq: point.last.seq, reply: 'agree'}}, client), 400 /* a name is needed */);
const reply = text => call(p.link + '/side', 'POST', {kind: 'point_reply', payload: {ref_seq: point.seq, to_seq: point.last.seq, reply: 'offer', text, name: 'Asha Rao'}}, client);
const both = await Promise.all([reply('30 days'), reply('45 days')]); eq(both.map(x => x.status).sort(), [201, 409]);
point = ok(await call(p.side), 200).points[0]; eq(point.turn, 'owner');
ok(await call(p.side, 'POST', {kind: 'point_reply', payload: {ref_seq: point.seq, to_seq: point.seq, reply: 'agree'}}), 409 /* those words were overtaken */);
point = ok(await call(p.side, 'POST', {kind: 'point_reply', payload: {ref_seq: point.seq, to_seq: point.last.seq, reply: 'agree'}}), 201).side.points[0];
eq(point.state, 'settled'); assert.match(point.outcome.text, /days$/); passed++;

// ---- The same thing photographed again stands beside the first photo, on both pages ------------------------
{
  const o = await project(), one = ok(await upload(o, jpeg(21)), 201).file, two = ok(await upload(o, jpeg(22)), 201).file;
  ok(await call(o.side, 'POST', {kind: 'kept', payload: {title: 'Hall', what: 'photo', files: [file(one, original)]}}), 201);
  ok(await call(o.side, 'POST', {kind: 'kept', payload: {title: 'Hall, again', what: 'photo', files: [file(two, original)], again_of: 7}}), 409);
  ok(await call(o.side, 'POST', {kind: 'kept', payload: {title: 'Hall, again', what: 'photo', files: [file(two, original)], again_of: 1}}), 201);
  eq(ok(await call(o.link, 'GET', undefined, client), 200).side.items.map(i => i.again_of ?? null), [null, 1]);
}

// ---- Different things said at the same moment are all kept, in one unbroken chain --------------------------
const many = await Promise.all(Array.from({length: 4}, (_, i) => call(p.side, 'POST', {kind: 'kept', payload: {title: 'Note ' + i, what: 'note', note: 'Said at the same time'}})));
eq(many.map(x => x.status), [201, 201, 201, 201]);
r = ok(await call(p.side), 200); eq([r.state, r.count], ['valid', 11]);

// ---- A copy made before there is a yes checks out outside the app, and finds the photo ----------------------
const keys = ok(await call('/api/signing-key', 'GET', undefined, client), 200), trusted = keys.keys ?? [keys.key ?? keys];
let copyFile = await call(p.link + '/record', 'GET', undefined, client); ok(copyFile, 200);
eq(copyFile.value.format, 'contractlock-side-v1');
let verdict = await verifyRecordFile(copyFile.value, {keys: trusted}); eq(verdict.verdict, 'verified', JSON.stringify(verdict.checks));
eq((await findKeptFile(copyFile.value, original)).entry, 1);
ok(await call(`/api/scopes/${p.id}/record`), 200);

// ---- After the yes, both chains are in the one file, and an entry on it changes nothing agreed --------------
ok(await call(p.link, 'POST', await ack(base, p.token, {decision: 'approved', signer: 'Asha Rao', comment: '', version: 1}), client), 200);
ok(await call(p.side, 'POST', {kind: 'point', payload: {topic: 'Painting', text: 'Who pays for paint at the end?', wants_price: true}}), 201);
const full = ok(await call(p.link + '/record', 'GET', undefined, client), 200); eq([full.format, full.side.entries.length, full.entries.length], ['contractlock-record-v1', 12, 0]);
verdict = await verifyRecordFile(full, {keys: trusted, expect_side: copyFile.value.side.checkpoint}); eq(verdict.verdict, 'verified', JSON.stringify(verdict.checks));
// Taking the last entry away, or editing one in the database, shows.
full.side.entries.pop(); eq((await verifyRecordFile(full, {keys: trusted})).verdict, 'failed');

// ---- The dispute pack, the project export and the audit trail carry it too ---------------------------------
{
  const pack = await fetch(base + p.side.replace(/side$/, 'dispute-pack'), {headers: {cookie}});
  eq(pack.status, 200);
  const zip = Buffer.from(await pack.arrayBuffer());
  for (const name of ['kept/001-1.jpg', 'kept/list.csv', 'kept/timeline.txt']) { assert.ok(zip.includes(name), name + ' is in the pack'); passed++; }
  const data = ok(await call(p.side.replace(/side$/, 'export')), 200); eq(data.side.entries.length > 0, true); eq((await verifyRecordFile({format: 'contractlock-side-v1', project_id: p.id, side: data.side}, {keys: trusted})).verdict, 'verified');
  const audit = await fetch(base + '/api/audit/export', {headers: {cookie}}); eq((await audit.text()).includes('"type":"side_entry"'), true);
}

// ---- A stored copy can be taken away; its fingerprint stays -----------------------------------------------
ok(await call(p.side, 'POST', {kind: 'file_removed', payload: {ref_seq: 1, file_id: f.id, copy_sha256: f.copy_sha256}}), 201);
ok(await call(`${p.side}/files/${f.id}`), 404); eq((await findKeptFile(ok(await call(p.link + '/record', 'GET', undefined, client), 200), original)).entry, 1);

// ---- One change, asked of everyone at once: each on their own agreement ------------------------------------
const v1 = await project({client: 'Fictional Caterer'}), v2 = await project({client: 'Fictional Hall'}), group = 'ab12'.repeat(4);
const ask = {projects: [v1.id, v2.id, 'not-a-project'], group, question: {topic: 'Guests', text: '240 guests now, not 200', wants_price: true}};
r = ok(await call('/api/side-ask', 'POST', ask), 201); eq(r.asked.map(a => [a.project_id, !!a.seq]), [[v1.id, true], [v2.id, true], ['not-a-project', false]]);
ok(await call('/api/side-ask', 'POST', ask), 201); eq(ok(await call(v1.side), 200).points.length, 1, 'the same question never goes out twice');
eq(ok(await call('/api/side-ask', 'POST', ask, {auth: other}), 409).asked.every(a => a.error === 'Not found.'), true);
ok(await call(v1.link + '/side', 'POST', {kind: 'point_reply', payload: {ref_seq: 1, to_seq: 1, reply: 'offer', text: 'Yes, for 1,400 more', amount: 1400, name: 'Ravi K'}}, client), 201);
r = ok(await call(`/api/side-ask?projects=${v1.id},${v2.id}`), 200).agreements; eq(r.map(a => [a.client, a.points[0].turn]).sort(), [['Fictional Caterer', 'owner'], ['Fictional Hall', 'client']]);
eq(ok(await call(`/api/side-ask?projects=${v1.id}`, 'GET', undefined, {auth: other}), 200).agreements, []);

// ---- Deleting: my own photos go with my own draft; what the other side answered does not -------------------
const d = await project(); ok(await call(d.side, 'POST', {kind: 'kept', payload: {title: 'Only mine', what: 'note', note: 'A note to myself'}}), 201);
const wait = async (sql, want) => { for (let i = 0; i < 40; i++) { if (JSON.stringify(localSql(sql)).includes(want)) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(sql); };
if (process.env.SCOPEFLOW_TSA_URL) await wait(`SELECT subject FROM scopeflow.timestamps WHERE project_id='${d.id}'`, 'side:1');
ok(await call('/api/scopes/' + d.id, 'DELETE', {confirmation: 'DELETE'}), 200);
r = await call('/api/scopes/' + v1.id, 'DELETE', {confirmation: 'DELETE'}); eq([r.status, r.value.code], [409, 'has_client_evidence']);
for (const change of [`UPDATE scopeflow.side_entries SET payload='{}' WHERE project_id='${v1.id}'`, `DELETE FROM scopeflow.side_entries WHERE project_id='${v1.id}'`]) { assert.throws(() => localSql(change), /append-only/); passed++; }

// ---- With a one-time code asked for, "that is right" needs the code; talking does not ----------------------
if (existsSync(process.env.SCOPEFLOW_OTP_DEV_LOG ?? '')) {
  const o = await project();
  ok(await call('/api/scopes/' + o.id, 'PATCH', {client_email: 'landlord@example.test', require_otp: true}), 200);
  ok(await call(o.side, 'POST', {kind: 'kept', payload: {title: 'Keys', what: 'note', note: 'Two sets of keys handed over'}}), 201);
  const yes = {kind: 'kept_answer', payload: {ref_seq: 1, answer: 'right', signer: 'Asha Rao'}};
  eq(ok(await call(o.link + '/side', 'POST', yes, client), 403).code, 'otp_required');
  ok(await call(o.link + '/side', 'POST', {kind: 'point', payload: {topic: 'Water', text: 'Who pays for water?', name: 'Asha Rao'}}, client), 201);
  ok(await call(o.link + '/otp', 'POST', {action: 'send', purpose: 'kept', target: 1}, client), 200);
  const code = JSON.parse(readFileSync(process.env.SCOPEFLOW_OTP_DEV_LOG, 'utf8').trim().split('\n').at(-1)).code;
  const session = ok(await call(o.link + '/otp', 'POST', {action: 'verify', code}, client), 200).otp_session;
  // A code for this photo is not a code for the agreement.
  ok(await call(o.link, 'POST', {...await ack(base, o.token, {decision: 'approved', signer: 'Asha Rao', comment: '', version: 1}), otp_session: session}, client), 401);
}
// ---- Going through a dozen photos one by one, as a tenant does on the first day, is not "too many attempts" ------
{
  const d = await project();
  for (let i = 1; i <= 12; i++) { const bytes = jpeg(60 + i), up = ok(await upload(d, bytes, `room-${i}.jpg`), 201).file; ok(await call(d.side, 'POST', {kind: 'kept', payload: {title: `Room ${i}`, what: 'photo', note: '', happened: '2026-12-01', files: [file(up, bytes)]}}), 201); }
  for (let i = 1; i <= 12; i++) ok(await call(d.link + '/side', 'POST', {kind: 'kept_answer', payload: {ref_seq: i, answer: 'right', signer: 'Asha Rao'}}, client), 201);
}
console.log(`side-record: ${passed} checks passed`);
