import 'server-only';
import {createHash, randomBytes} from 'node:crypto';
import {getDatabase as db} from '@/db/client'; // not from lib/server, which asks this file who is signed in

// The app's own session (SEC-01). Firebase is asked who the person is once, at sign-in; from then
// on this HttpOnly cookie is the only credential the browser holds, so plain links (receipts,
// statements, CSV), server-rendered pages (OAuth consent) and fetch() all sign in the same way and
// no script can read it. Only the SHA-256 is stored. Deleting the row ends the session everywhere.

/** `__Host-` pins the cookie to this host, HTTPS and path /. Browsers treat http://localhost as secure. */
export const SESSION_COOKIE = '__Host-contractlock_session';
/** Readable by scripts and worth nothing: tells the page whether asking the server is useful. */
export const SIGNED_IN_COOKIE = 'contractlock_in';
export const SESSION_DAYS = 30;
const RENEW_AFTER_MS = 86400_000;

export type Session = {userId: string; email: string; emailVerified: boolean; displayName: string; created: string; expires: string};
export type Identity = {uid: string; email: string; emailVerified: boolean; displayName: string};

const digest = (secret: string) => createHash('sha256').update('web-session:' + secret).digest('hex');
const expiry = (now: number) => new Date(now + SESSION_DAYS * 86400_000).toISOString();

/** Every value sent for the cookie name; a well-formed secret is 43 base64url characters. */
export function sessionSecret(cookieHeader: string | null): string | null {
  for (const part of (cookieHeader ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === SESSION_COOKIE) {
      const value = part.slice(at + 1).trim();
      if (/^[A-Za-z0-9_-]{43}$/.test(value)) return value;
    }
  }
  return null;
}

export function sessionCookies(secret: string | null): string[] {
  const age = secret ? SESSION_DAYS * 86400 : 0;
  return [
    `${SESSION_COOKIE}=${secret ?? ''}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`,
    `${SIGNED_IN_COOKIE}=${secret ? '1' : ''}; Path=/; Max-Age=${age}; Secure; SameSite=Lax`,
  ];
}

/** Starts a session for a verified identity and returns the cookie secret. */
export async function createSession(who: Identity): Promise<string> {
  const secret = randomBytes(32).toString('base64url'), now = Date.now();
  await db().batch([
    db().prepare('INSERT INTO scopeflow.users (uid,email,display_name) VALUES (?,?,?) ON CONFLICT (uid) DO UPDATE SET email=excluded.email, display_name=excluded.display_name').bind(who.uid, who.email.slice(0, 254), who.displayName.slice(0, 120)),
    db().prepare('INSERT INTO scopeflow.owner_contacts (owner,email,email_verified,updated) VALUES (?,?,?,?) ON CONFLICT (owner) DO UPDATE SET email=excluded.email, email_verified=excluded.email_verified, updated=excluded.updated')
      .bind(who.uid, who.email.toLowerCase().slice(0, 254), who.emailVerified, new Date(now).toISOString()),
    db().prepare('DELETE FROM scopeflow.web_sessions WHERE expires < ?').bind(new Date(now).toISOString()),
    db().prepare('INSERT INTO scopeflow.web_sessions (hash,owner,email,email_verified,display_name,created,expires) VALUES (?,?,?,?,?,?,?)')
      .bind(digest(secret), who.uid, who.email.slice(0, 254), who.emailVerified, who.displayName.slice(0, 120), new Date(now).toISOString(), expiry(now)),
  ]);
  return secret;
}

/** The live session for a request's Cookie header, or null. Renewed at most once a day while in use. */
export async function readSession(cookieHeader: string | null): Promise<Session | null> {
  const secret = sessionSecret(cookieHeader);
  if (!secret) return null;
  const now = Date.now(), hash = digest(secret);
  const row = await db().prepare('SELECT owner,email,email_verified,display_name,created,expires FROM scopeflow.web_sessions WHERE hash=? AND expires > ?')
    .bind(hash, new Date(now).toISOString()).first<{owner: string; email: string; email_verified: boolean; display_name: string; created: string; expires: string}>();
  if (!row) return null;
  if (Date.parse(row.expires) - now < SESSION_DAYS * 86400_000 - RENEW_AFTER_MS) {
    void db().prepare('UPDATE scopeflow.web_sessions SET expires=? WHERE hash=?').bind(expiry(now), hash).run().catch(() => {});
  }
  return {userId: row.owner, email: row.email, emailVerified: !!row.email_verified, displayName: row.display_name || row.email, created: row.created, expires: row.expires};
}

export async function endSession(cookieHeader: string | null) {
  const secret = sessionSecret(cookieHeader);
  if (secret) await db().prepare('DELETE FROM scopeflow.web_sessions WHERE hash=?').bind(digest(secret)).run();
}
/** Signs the account out on every device, including this one. */
export async function endAllSessions(owner: string) {
  await db().prepare('DELETE FROM scopeflow.web_sessions WHERE owner=?').bind(owner).run();
}
