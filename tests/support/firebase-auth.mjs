// Local stand-in for Firebase Authentication: the REST calls the browser SDK and firebase-admin make,
// with unsigned tokens as in Google's own emulator. Never imported by application code, and the server
// accepts unsigned tokens only when FIREBASE_AUTH_EMULATOR_HOST is set and APP_URL is localhost.
//
// Test controls (this service only): POST /__test/verify {email}, POST /__test/disable {email},
// GET /__test/mail?email=  (the confirmation and reset messages it would have sent).
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';

const port = Number(process.env.AUTH_PORT || 55433);
const PROJECT = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8')).projectId;
/** @type {Map<string, {uid: string, email: string, password: string, name: string, verified: boolean, disabled: boolean, created: number}>} */
const users = new Map();
const byUid = uid => [...users.values()].find(u => u.uid === uid);
const mail = [];
const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');

export function idToken(user, {authTime = Math.floor(Date.now() / 1000), expiresIn = 3600, project = PROJECT} = {}) {
  const iat = Math.floor(Date.now() / 1000);
  return `${b64({alg: 'none', typ: 'JWT'})}.${b64({
    iss: `https://securetoken.google.com/${project}`, aud: project, iat, exp: iat + expiresIn, auth_time: authTime,
    sub: user.uid, user_id: user.uid, email: user.email, email_verified: user.verified, ...(user.name ? {name: user.name} : {}),
    firebase: {identities: {email: [user.email]}, sign_in_provider: 'password'},
  })}.`;
}
const claims = token => JSON.parse(Buffer.from(String(token).split('.')[1] ?? '', 'base64url').toString() || '{}');
const refreshToken = (u, at) => b64({uid: u.uid, at});
const signedIn = (u, extra = {}) => { const at = Math.floor(Date.now() / 1000); return {localId: u.uid, email: u.email, displayName: u.name, idToken: idToken(u, {authTime: at}), refreshToken: refreshToken(u, at), expiresIn: '3600', ...extra}; };
const view = u => ({localId: u.uid, email: u.email, displayName: u.name, emailVerified: u.verified, disabled: u.disabled, createdAt: String(u.created), lastLoginAt: String(u.created), validSince: String(Math.floor(u.created / 1000)), providerUserInfo: [{providerId: 'password', email: u.email, federatedId: u.email, rawId: u.email}]});
class Refused extends Error {}

const routes = {
  'accounts:signUp'({email = '', password = ''}) {
    email = email.toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Refused('INVALID_EMAIL');
    if (users.has(email)) throw new Refused('EMAIL_EXISTS');
    if (password.length < 6) throw new Refused('WEAK_PASSWORD : Password should be at least 6 characters');
    const u = {uid: randomBytes(14).toString('hex'), email, password, name: '', verified: false, disabled: false, created: Date.now()};
    users.set(email, u);
    return signedIn(u);
  },
  'accounts:signInWithPassword'({email = '', password = ''}) {
    const u = users.get(email.toLowerCase());
    if (!u || u.password !== password) throw new Refused('INVALID_LOGIN_CREDENTIALS');
    if (u.disabled) throw new Refused('USER_DISABLED');
    return signedIn(u, {registered: true});
  },
  'accounts:lookup'({idToken: token, localId}) {
    const u = byUid(localId?.[0] ?? claims(token).sub);
    if (!u) throw new Refused('USER_NOT_FOUND');
    // The person's own call is refused; the server's (localId) sees the account and that it is turned off.
    if (u.disabled && !localId) throw new Refused('USER_DISABLED');
    return {users: [view(u)]};
  },
  'accounts:update'({idToken: token, displayName}) {
    const u = byUid(claims(token).sub);
    if (!u) throw new Refused('USER_NOT_FOUND');
    if (u.disabled) throw new Refused('USER_DISABLED');
    if (displayName !== undefined) u.name = displayName;
    return {localId: u.uid, email: u.email, displayName: u.name, idToken: idToken(u)};
  },
  'accounts:sendOobCode'({requestType, email, idToken: token}) {
    const to = email ?? claims(token).email;
    // Like Firebase with email enumeration protection: an unknown address looks the same.
    if (users.has(String(to).toLowerCase())) mail.push({type: requestType, email: String(to).toLowerCase()});
    return {email: to};
  },
  'accounts:delete'({localId}) {
    const u = byUid(localId);
    if (!u) throw new Refused('USER_NOT_FOUND');
    users.delete(u.email);
    return {};
  },
  passwordPolicy: () => ({customStrengthOptions: {minPasswordLength: 6}, schemaVersion: 1, allowedNonAlphanumericCharacters: [], enforcementState: 'OFF'}),
  recaptchaConfig: () => ({recaptchaEnforcementState: []}),
};

const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'};
createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const send = (status, data) => { response.writeHead(status, {'Content-Type': 'application/json', ...cors}); response.end(JSON.stringify(data)); };
  if (request.method === 'OPTIONS') return send(204, {});
  let text = ''; for await (const chunk of request) text += chunk;
  if (url.pathname === '/ok') return send(200, {ok: true});
  try {
    if (url.pathname === '/__test/mail') return send(200, mail.filter(m => m.email === url.searchParams.get('email')?.toLowerCase()));
    if (url.pathname.startsWith('/__test/')) {
      const u = users.get(String(JSON.parse(text).email).toLowerCase());
      if (!u) return send(404, {});
      if (url.pathname.endsWith('verify')) u.verified = true; else u.disabled = true;
      return send(200, {});
    }
    if (url.pathname.endsWith('/securetoken.googleapis.com/v1/token')) {
      const {uid, at} = claims('.' + new URLSearchParams(text).get('refresh_token')), u = byUid(uid);
      if (!u) throw new Refused('INVALID_REFRESH_TOKEN');
      if (u.disabled) throw new Refused('USER_DISABLED');
      const token = idToken(u, {authTime: at});
      return send(200, {id_token: token, access_token: token, refresh_token: refreshToken(u, at), expires_in: '3600', token_type: 'Bearer', user_id: u.uid, project_id: PROJECT});
    }
    const route = routes[url.pathname.split('/').pop()];
    if (!route) { console.log('not implemented:', request.method, url.pathname); return send(404, {error: {code: 404, message: 'NOT_IMPLEMENTED'}}); }
    return send(200, route(text ? JSON.parse(text) : {}));
  } catch (e) {
    if (!(e instanceof Refused)) console.error(e);
    return send(400, {error: {code: 400, message: e.message, errors: [{message: e.message, reason: 'invalid', domain: 'global'}]}});
  }
}).listen(port, '127.0.0.1', () => console.log(`Local Firebase Auth double on 127.0.0.1:${port}`));
