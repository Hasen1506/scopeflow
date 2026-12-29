import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

export function requireLocalDatabase() {
  assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL to a disposable local PostgreSQL database');
  const destination = new URL(process.env.DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(destination.hostname), 'Tests must not modify a remote database');
  assert.equal(destination.pathname, '/scopeflow_test', 'Use the dedicated scopeflow_test database');
}
/** The local Firebase Auth double (tests/support/firebase-auth.mjs). */
export async function firebase(path, body) {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST || '';
  assert.ok(['localhost', '127.0.0.1'].includes(new URL('http://' + host).hostname), 'Use the local auth double, not real accounts');
  const response = await fetch(`http://${host}${path.startsWith('/') ? path : '/identitytoolkit.googleapis.com/v1/' + path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
/** A Firebase ID token for a new or existing account, as the browser SDK would hold after signing in. */
export async function firebaseToken(email, password = 'Fictional-password-123', { name = 'Fictional QA', verified = true } = {}) {
  const created = await firebase('accounts:signUp', { email, password });
  if (created.status === 200) await firebase('accounts:update', { idToken: created.data.idToken, displayName: name });
  if (verified) await firebase('/__test/verify', { email });
  const { status, data } = await firebase('accounts:signInWithPassword', { email, password });
  assert.equal(status, 200, JSON.stringify(data));
  return data.idToken;
}
/** Exchanges an ID token for the app's session, exactly like the sign-in page. Returns the raw response. */
export const exchange = (base, idToken, headers = {}) => fetch(base + '/api/auth/session', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify({ idToken }) });
export const cookiesOf = response => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
/** Signs in (creating the account when needed) and returns the Cookie header. */
export async function signIn(base, email = 'scopeflow-qa@example.test', password = 'Fictional-password-123', options) {
  assert.equal(new URL(base).hostname, 'localhost');
  const response = await exchange(base, await firebaseToken(email, password, options));
  assert.equal(response.status, 200, await response.clone().text());
  const cookie = cookiesOf(response);
  assert.ok(cookie.includes('__Host-contractlock_session='));
  return cookie;
}
export function localSql(command) {
  requireLocalDatabase();
  const result = spawnSync(process.execPath, ['tests/support/sql.mjs'], { input: command, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return JSON.parse(result.stdout);
}
/** The same for a yes to a change order (REC-23): the hash of the change exactly as the client's page got it. */
export async function coAck(base, token, body) {
  await import('./ts-resolve.mjs');
  const { coSha256 } = await import('../../lib/ledger.ts');
  const { scope, ledger } = await (await fetch(base + '/api/review/' + token)).json();
  const co = ledger?.agreement?.change_orders.find(c => c.seq === body.seq);
  return { ...body, acknowledged: true, co_sha256: co ? await coSha256(co, scope.content) : '0'.repeat(64) };
}
// SF-15: client decisions must carry the reviewer's acknowledgement and the SHA-256 of
// the exact content shown. Fetches the version through its review link like a browser.
export async function ack(base, token, body) {
  const r = await fetch(base + '/api/review/' + token);
  let content_sha256 = '0'.repeat(64);
  if (r.ok) {
    const { scope } = await r.json();
    content_sha256 = (await import('node:crypto')).createHash('sha256').update(JSON.stringify(scope.content)).digest('hex');
  }
  return { ...body, acknowledged: true, content_sha256 };
}
