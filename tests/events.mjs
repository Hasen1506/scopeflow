// Event collections and the AI advisor (SEC-02, SEC-03): one account can never read, overwrite or
// delete another's, whichever id it sends, and signed-out visitors cannot use the AI routes.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {localSql, requireLocalDatabase, signIn} from './support/local.mjs';

requireLocalDatabase();
const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost');
let passed = 0;
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); passed++; };
const call = async (path, {method = 'GET', cookie, body, headers = {}} = {}) => {
  const r = await fetch(base + path, {method, headers: {...(cookie ? {Cookie: cookie} : {}), ...(method === 'GET' ? {} : {Origin: base}), ...(body ? {'Content-Type': 'application/json'} : {}), ...headers}, body: body && (typeof body === 'string' ? body : JSON.stringify(body))});
  return {status: r.status, data: await r.json().catch(() => null)};
};
const A = await signIn(base, 'events-a-' + randomUUID() + '@example.test'), B = await signIn(base, 'events-b-' + randomUUID() + '@example.test');
const id = 'col-' + randomUUID(), sub = 'sub-' + randomUUID(), vendor = 'ven-' + randomUUID();
const event = (over = {}) => ({id, kind: 'marriage', title: 'Asha’s wedding', city: 'Pune', subEvents: [{id: sub, title: 'Reception', guestCount: 120}],
  vendors: [{id: vendor, subEventId: sub, category: 'catering', vendorName: 'Fictional Caterers', agreedFee: 240000, advancePaid: 60000}], ...over});
const mine = async cookie => (await call('/api/events', {cookie})).data.collections;

// ---- Owner's round trip ----
eq((await call('/api/events', {method: 'POST', cookie: A, body: event()})).status, 201);
const saved = (await mine(A)).find(c => c.id === id);
eq([saved.title, saved.subEvents[0].guestCount, saved.vendors[0].agreedFee, saved.vendors[0].subEventId], ['Asha’s wedding', 120, 240000, sub]);

// ---- Another account ----
eq(await mine(B), []);
for (const [method, path] of [['PUT', '/api/events/' + id], ['POST', '/api/events']])
  eq((await call(path, {method, cookie: B, body: event({title: 'Taken over', vendors: []})})).status, 404, method + ' with someone else’s id');
// Their sub-event and vendor ids inside an own event change nothing either.
eq((await call('/api/events', {method: 'POST', cookie: B, body: event({id: 'col-' + randomUUID(), title: 'Mine'})})).status, 404);
eq(await mine(B), [], 'nothing was half-written');
eq((await call('/api/events/' + id, {method: 'DELETE', cookie: B})).status, 404);
eq((await mine(A)).find(c => c.id === id), saved, 'A’s event is untouched');

// ---- Signed out, cross-site, wrong account ----
for (const method of ['GET', 'POST']) eq((await call('/api/events', {method, body: method === 'POST' ? event() : undefined})).status, 401);
eq((await call('/api/events/' + id, {method: 'DELETE'})).status, 401);
eq((await call('/api/events', {method: 'POST', cookie: A, body: event(), headers: {Origin: 'https://evil.example'}})).status, 403);
eq((await call('/api/events', {method: 'POST', cookie: A, body: event(), headers: {'X-ContractLock-Account': '0'.repeat(24)}})).status, 409, 'a tab left open under another account cannot write into this one');
eq((await call('/api/events', {method: 'POST', cookie: A, body: '{"id":'})).status, 400);
eq((await call('/api/events', {method: 'POST', cookie: A, body: event({title: 'NUL \u0000 byte'})})).status, 400, 'a NUL byte is a bad request, not a server error');

// ---- AI routes: only signed in, and never the server's configuration ----
for (const [path, body] of [['/api/ai/chat', {messages: [{role: 'user', content: 'hi'}]}], ['/api/ai/extract', {text: 'Deposit 50000'}]]) {
  const out = await call(path, {method: 'POST', body});
  eq([out.status, out.data.code], [401, 'sign_in'], path);
  const on = await call(path, {method: 'POST', cookie: A, body});
  eq(/GEMINI|key|Settings/i.test(JSON.stringify(on.data)), false, 'no setup details in the answer: ' + JSON.stringify(on.data));
}

// ---- Mail only from a confirmed address (SEC-04) ----
{
  const cookie = await signIn(base, 'unconfirmed-' + randomUUID() + '@example.test', undefined, {verified: false});
  const scope = {title: 'Unconfirmed sender', client: 'Client', deliverables: 'A logo', exclusions: '', fee: 100, currency: 'USD', revisions: 1, due: '', notes: ''};
  const made = await call('/api/scopes', {method: 'POST', cookie, body: scope});
  eq(made.status, 201);
  const sent = await call(`/api/scopes/${made.data.scope.project_id}/send`, {method: 'POST', cookie, body: {version: 1, email: 'client@example.test'}});
  eq([sent.status, sent.data.code], [403, 'email_unverified']);
  assert.ok(sent.data.review_url.includes('/review/') && sent.data.mailto.startsWith('mailto:'), 'the link can still be sent by hand');
}

// ---- Deleting the account removes its events ----
eq((await call('/api/events/' + id, {method: 'DELETE', cookie: A})).status, 200);
eq((await call('/api/events', {method: 'POST', cookie: A, body: event()})).status, 201);
eq((await call('/api/account', {method: 'DELETE', cookie: A, body: {confirmation: 'DELETE'}})).status, 200);
eq(localSql(`SELECT COUNT(*)::int AS n FROM scopeflow.event_vendors WHERE id='${vendor}'`)[0].results[0].n, 0);
console.log(JSON.stringify({passed, suite: 'events'}));
