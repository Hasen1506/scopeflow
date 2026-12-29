// The client's own requests over HTTP: who may ask, who may answer, replays, the cap, a closed link, and the
// file check that runs without ContractLock. Disposable local data only.
import {signIn, ack, coAck} from './support/local.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'This suite creates disposable LOCAL fixtures only.');
const mine = await signIn(base, `ask-${randomUUID()}@example.test`), other = await signIn(base, `ask-other-${randomUUID()}@example.test`);
let passed = 0;
async function call(path, method = 'GET', data, {auth = mine, origin = base} = {}) {
  const r = await fetch(base + path, {method, headers: {...(auth ? {cookie: auth} : {}), Origin: origin, ...(data !== undefined ? {'Content-Type': 'application/json'} : {})}, body: data !== undefined ? JSON.stringify(data) : undefined});
  const text = await r.text(); let value; try { value = JSON.parse(text); } catch { value = text; }
  return {status: r.status, value};
}
const is = (r, n) => { assert.equal(r.status, n, JSON.stringify(r.value).slice(0, 400)); passed++; return r.value; };
const eq = (a, b) => { assert.deepEqual(a, b); passed++; };
async function project(approve = true) {
  const s = is(await call('/api/scopes', 'POST', {title: 'Requests ' + randomUUID().slice(0, 6), client: 'Priya', deliverables: '', items: [{id: 'a', title: 'Website', price: 1000}], client_inputs: [], exclusions: 'Print', fee: 1000, currency: 'USD', revisions: 1, due: '2030-01-10', notes: ''}), 201).scope;
  if (approve) is(await call('/api/review/' + s.token, 'POST', await ack(base, s.token, {decision: 'approved', signer: 'Priya Nair', comment: '', version: 1}), {auth: null}), 200);
  return {id: s.project_id, token: s.token};
}
const ask = (p, text = 'Could you add a booking form?', opts = {}) => call(`/api/review/${p.token}/request`, 'POST', {text, name: 'Priya Nair', ...opts.body}, {auth: null, ...opts});
const entry = (p, kind, payload, auth = mine) => call(`/api/scopes/${p.id}/ledger`, 'POST', {kind, baseline_version: 1, payload, request_id: randomUUID()}, {auth});
const co = over => ({title: 'Booking form', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 200, days_delta: 0, revisions_delta: 0, ...over});

const draft = await project(false);
is(await ask(draft), 409); // nothing agreed yet: they ask for changes to the scope itself
const p = await project();
is(await ask(p, 'x'), 400);
is(await ask(p, 'More please', {body: {name: ''}}), 400);
is(await ask(p, 'More please', {origin: 'https://evil.example'}), 403);
is(await ask({token: 'f'.repeat(64)}), 404);
const first = is(await ask(p), 201); assert.ok(first.receipt.signature); passed++;
eq(is(await ask(p), 200), {replayed: true, seq: first.seq, receipt: {entry_seq: first.seq, hash: first.receipt.hash}});

// Only the owner of this project answers, and nobody writes the client's words for them.
is(await entry(p, 'request_answer', {request_seq: first.seq, answer: 'included', note: ''}, other), 404);
is(await entry(p, 'change_request', {text: 'forged', name: 'Priya Nair'}), 400);
is(await call(`/api/scopes/${p.id}/ledger`, 'POST', {kind: 'request_answer', baseline_version: 1, payload: {request_seq: first.seq, answer: 'included', note: ''}, request_id: randomUUID()}, {auth: null}), 401);
is(await entry(p, 'change_order', co({request_seq: 99})), 400);
const priced = is(await entry(p, 'change_order', co({request_seq: first.seq})), 201);
is(await entry(p, 'request_answer', {request_seq: first.seq, answer: 'included', note: ''}), 409);
is(await entry(p, 'change_order', co({request_seq: first.seq, fee_delta: 300})), 400);
const revised = is(await entry(p, 'change_order', co({request_seq: first.seq, fee_delta: 300, revises: priced.seq})), 201);
is(await call(`/api/review/${p.token}/change-order`, 'POST', await coAck(base, p.token, {seq: revised.seq, decision: 'approved', signer: 'Priya Nair', comment: ''}), {auth: null}), 200);
const seen = is(await call('/api/review/' + p.token, 'GET', undefined, {auth: null}), 200).ledger;
eq(seen.agreement.fee, 1300);
eq(is(await call(`/api/scopes/${p.id}/ledger`), 200).chain.intact, true);

// Two answers at once: one is recorded.
const second = is(await ask(p, 'And a map?'), 201);
const race = await Promise.all([entry(p, 'request_answer', {request_seq: second.seq, answer: 'included', note: ''}), entry(p, 'request_answer', {request_seq: second.seq, answer: 'declined', note: 'No room'})]);
eq(race.map(r => r.status).sort(), [201, 409]);

// The home list counts what waits, and the file check outside the app accepts the new entries.
is(await ask(p, 'A newsletter form as well?'), 201);
eq(is(await call('/api/overview'), 200).projects.find(x => x.project_id === p.id).open_requests, 1);
const dir = mkdtempSync(join(tmpdir(), 'ask-')), at = name => join(dir, name);
writeFileSync(at('check.mjs'), await (await fetch(base + '/contractlock-verify.mjs')).text());
writeFileSync(at('keys.json'), JSON.stringify((await call('/api/signing-key', 'GET', undefined, {auth: null})).value));
const outside = record => { writeFileSync(at('record.json'), JSON.stringify(record)); return spawnSync(process.execPath, [at('check.mjs'), at('record.json'), '--keys', at('keys.json')], {encoding: 'utf8', env: {}, cwd: dir}); };
const file = is(await call(`/api/review/${p.token}/record`, 'GET', undefined, {auth: null}), 200);
const honest = outside(file); eq(honest.status, 0); assert.match(honest.stdout, /VERIFIED: every part/); passed++;
const text = JSON.stringify(file); assert.ok(text.includes('And a map?')); passed++;
eq(outside(JSON.parse(text.replace('And a map?', 'And a shop?'))).status, 1);

// A link the creator closed takes no more requests, and the record stays readable.
const closed = await project();
is(await call(`/api/scopes/${closed.id}/review-link`, 'POST', {version: 1, action: 'revoke'}), 200);
eq(is(await ask(closed), 403).code, 'link_readonly');
is(await call('/api/review/' + closed.token, 'GET', undefined, {auth: null}), 200);
console.log(JSON.stringify({ok: true, checks: passed}));
