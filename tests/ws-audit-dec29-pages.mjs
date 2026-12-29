// The audit of 29 December 2026, area "pages": what only a running server can show. Local-only.
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import {signIn} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
let cookie;
before(async () => { cookie = await signIn(base, `pages-${Date.now()}@example.test`); });
const make = title => fetch(base + '/api/scopes', {method: 'POST', headers: {Origin: base, Cookie: cookie, 'Content-Type': 'application/json'}, body: JSON.stringify({title, client: 'Fictional Client', deliverables: '', items: [{id: 'a', title: 'Design', price: 6000}], exclusions: 'none', fee: 6000, currency: 'INR', revisions: 1, due: '', notes: ''})});
const report = async () => { const r = await fetch(base + '/api/audit/export?format=pdf', {headers: {Cookie: cookie}}); assert.equal(r.status, 200); return Buffer.from(await r.arrayBuffer()).toString('latin1'); };

test('PDF-01: the downloaded audit report shows a Hindi project title in Hindi', async () => {
  const made = await make('क्षत्रिय स्टूडियो'); assert.equal(made.status, 201, await made.clone().text());
  const pdf = await report();
  assert.match(pdf, /\/BaseFont \/NotoSansDevanagari-Regular/); assert.doesNotMatch(pdf, /\(\?{4}/); assert.doesNotMatch(pdf, /cannot be printed/);
});
test('PDF-01: a title no font has is told, not just printed as "?"', async () => {
  assert.equal((await make('漢字の仕事')).status, 201);
  assert.match(await report(), /cannot be printed in this PDF/);
});
