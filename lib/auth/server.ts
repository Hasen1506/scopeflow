import 'server-only';
import {cookies, headers} from 'next/headers';
import {readSession, SESSION_COOKIE, type Session} from './session';

export type SessionUser = Session;
// One lookup per request: keyed by Next's per-request headers object, so nothing leaks between requests.
const memo = new WeakMap<object, Promise<Session | null>>();

/**
 * The signed-in person, from the app's own session cookie, or null. Every call reads the session
 * row (once per request), so a signed-out or deleted session stops working immediately.
 */
export async function getUser(): Promise<SessionUser | null> {
  let key: object, cookie: string | null;
  try {
    key = (await headers()) as unknown as object;
    const value = (await cookies()).get(SESSION_COOKIE)?.value;
    cookie = value ? `${SESSION_COOKIE}=${value}` : null;
  } catch { return null; }
  let hit = memo.get(key);
  if (!hit) { hit = readSession(cookie); memo.set(key, hit); hit.catch(() => memo.delete(key)); }
  return hit;
}
