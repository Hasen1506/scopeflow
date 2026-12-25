// Sign-in, sessions and account separation (SEC): the exchange of a Firebase sign-in for the app's own
// session, what a stolen, forged, expired or signed-out credential can do, and two accounts on one device.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {createConnection} from '../db/connection.mjs';
import {cookiesOf, exchange, firebase, firebaseToken, requireLocalDatabase, signIn} from './support/local.mjs';

requireLocalDatabase();
const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost');
let passed = 0;
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); passed++; };
const ok = (value, message) => { assert.ok(value, message); passed++; };
const sql = createConnection(process.env.DATABASE_URL);
const rows = async (text, params) => sql.unsafe(text, params);
const call = async (path, {method = 'GET', cookie, body, headers = {}} = {}) => {
  const r = await fetch(base + path, {method, headers: {...(cookie ? {Cookie: cookie} : {}), ...(method === 'GET' ? {} : {Origin: base}), ...(body ? {'Content-Type': 'application/json'} : {}), ...headers}, body: body && JSON.stringify(body), redirect: 'manual'});
  return {status: r.status, data: await r.json().catch(() => null), headers: r.headers};
};
const jwt = (claims, header = {alg: 'none', typ: 'JWT'}) => [header, claims].map(v => Buffer.from(JSON.stringify(v)).toString('base64url')).join('.') + '.';
const claimsOf = token => JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));

const A = 'qa-a-' + randomUUID() + '@example.test', B = 'qa-b-' + randomUUID() + '@example.test';

// ---- The exchange ---------------------------------------------------------------------------
const token = await firebaseToken(A, undefined, {name: 'Fictional User'});
const response = await exchange(base, token);
eq(response.status, 200);
const set = response.headers.getSetCookie(), sessionCookie = set.find(c => c.startsWith('__Host-contractlock_session='));
for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) ok(sessionCookie.includes(flag), flag);
ok(!/domain=/i.test(sessionCookie), 'bound to this host only');
const cookie = cookiesOf(response), {user} = await response.json();
eq([user.email, user.displayName, user.emailVerified], [A, 'Fictional User', true]);
ok(/^[0-9a-f]{24}$/.test(user.account), 'the browser sees an opaque account key, not the user id');
ok(!JSON.stringify(user).includes(claimsOf(token).sub));
// The secret itself is never stored.
const secret = /__Host-contractlock_session=([^;]+)/.exec(cookie)[1];
const [stored] = await rows('SELECT * FROM scopeflow.web_sessions WHERE owner=$1', [claimsOf(token).sub]);
ok(!JSON.stringify(stored).includes(secret)); eq(stored.hash, createHash('sha256').update('web-session:' + secret).digest('hex'));

const me = await call('/api/me', {cookie});
eq([me.status, me.data.signedIn, me.data.account], [200, true, user.account]);

// ---- What must not work ---------------------------------------------------------------------
const c = claimsOf(token), nowS = Math.floor(Date.now() / 1000);
for (const [why, bad] of Object.entries({
  'not a token': 'x'.repeat(60),
  'another Firebase project': jwt({...c, aud: 'someone-else', iss: 'https://securetoken.google.com/someone-else'}),
  'expired': jwt({...c, iat: nowS - 7200, exp: nowS - 3600}),
  'an old sign-in replayed (the login itself is over ten minutes ago)': jwt({...c, auth_time: nowS - 1200}),
  'no email': jwt({...c, email: undefined}),
})) eq((await exchange(base, bad)).status, 401, why);
eq((await exchange(base, token, {Origin: 'https://untrusted.example'})).status, 403, 'login CSRF from another site');
eq((await fetch(base + '/api/auth/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({idToken: token})})).status, 403, 'no Origin header');
// The token itself is not a credential for the API, in either place an attacker might put it.
eq((await call('/api/scopes', {headers: {Authorization: 'Bearer ' + token}})).status, 401);
for (const forged of ['forged', 'A'.repeat(43), stored.hash]) eq((await call('/api/scopes', {cookie: '__Host-contractlock_session=' + forged})).status, 401);
eq((await call('/api/scopes', {cookie: 'contractlock_in=1', headers: {'oai-authenticated-user-email': A}})).status, 401);

// ---- Plain links and server-rendered pages work with the same sign-in --------------------------
const scope = {title: 'TEST session ' + randomUUID(), client: 'Fictional Client', deliverables: '', items: [{id: 'i1', title: 'Logo', qty: 1, unit: '', price: 500, acceptance: ''}], client_inputs: [], exclusions: '', fee: 500, currency: 'USD', revisions: 1, due: '', notes: ''};
const made = await call('/api/scopes', {method: 'POST', cookie, body: scope}); eq(made.status, 201);
for (const path of ['/api/account', '/api/insights', `/api/scopes/${made.data.scope.project_id}/export`, `/api/scopes/${made.data.scope.project_id}/send`]) eq((await call(path, {cookie})).status, 200, path);

// ---- Two accounts on one device ---------------------------------------------------------------
const cookieB = await signIn(base, B), meB = (await call('/api/me', {cookie: cookieB})).data;
ok(meB.account !== user.account);
eq((await call('/api/scopes/' + made.data.scope.project_id, {cookie: cookieB})).status, 404);
// A tab opened as A keeps naming A; once the browser holds B's session its requests are refused.
const stale = {'X-ContractLock-Account': user.account};
const write = await call('/api/scopes', {method: 'POST', cookie: cookieB, headers: stale, body: scope});
eq([write.status, write.data.code], [409, 'account_changed']);
eq((await call('/api/scopes', {cookie: cookieB, headers: stale})).status, 409);
eq((await call('/api/scopes', {cookie: cookieB})).data.scopes.length, 0, 'nothing was written to B');
// Signing in as B over A's session ends A's session instead of leaving it alive.
const again = cookiesOf(await exchange(base, await firebaseToken(A)));
await exchange(base, await firebaseToken(B), {Cookie: again});
eq((await call('/api/scopes', {cookie: again})).status, 401);

// ---- Sign-out ends the session on the server -----------------------------------------------------
const out = await call('/api/auth/session', {method: 'DELETE', cookie}); eq(out.status, 200);
ok(out.headers.getSetCookie().every(v => /Max-Age=0/.test(v)));
eq((await call('/api/scopes', {cookie})).status, 401, 'a copied cookie is dead for reads');
eq((await call('/api/scopes', {method: 'POST', cookie, body: scope})).status, 401, 'and for writes');
const one = await signIn(base, B), two = await signIn(base, B);
eq((await call('/api/auth/session?everywhere=1', {method: 'DELETE', cookie: one})).status, 200);
eq([(await call('/api/scopes', {cookie: two})).status, (await call('/api/scopes', {cookie: cookieB})).status], [401, 401], 'signed out on every device');
eq((await call('/api/auth/session', {method: 'DELETE', headers: {Origin: 'https://untrusted.example'}})).status, 403);

// ---- Expiry ---------------------------------------------------------------------------------------
const late = await signIn(base, B);
await sql.unsafe('UPDATE scopeflow.web_sessions SET expires=$2 WHERE owner=(SELECT uid FROM scopeflow.users WHERE email=$1)', [B, new Date(Date.now() - 1000).toISOString()]);
eq((await call('/api/scopes', {cookie: late})).status, 401);

// ---- Unverified addresses are marked as such ---------------------------------------------------------
const C = 'qa-c-' + randomUUID() + '@example.test';
eq((await (await exchange(base, await firebaseToken(C, undefined, {verified: false}))).json()).user.emailVerified, false);
eq((await firebase('accounts:signInWithPassword', {email: C, password: 'Wrong-password-123'})).status, 400);

// ---- One network cannot try sign-ins without end, and does not shut out another ---------------------
const attempt = from => call('/api/auth/session', {method: 'POST', body: {idToken: 'not-a-token-at-all-0123456789'}, headers: {'X-Forwarded-For': from}});
const tries = []; for (let i = 0; i < 40; i++) tries.push((await attempt('203.0.113.7')).status);
ok(tries.includes(429) && tries.indexOf(429) >= 25, 'stopped after about 30: ' + tries.join(','));
eq((await attempt('203.0.113.8')).status, 401, 'another network is not affected');

const page = await fetch(base + '/auth/sign-in?return_to=https://untrusted.example');
const html = await page.text(); eq(page.status, 200); ok(html.includes('Welcome back')); ok(!html.includes('untrusted.example/') && !/href="https:\/\/untrusted/.test(html));
await sql.end();
console.log(JSON.stringify({passed, suite: 'auth'}));
