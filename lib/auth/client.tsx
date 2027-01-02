'use client';
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {dropEarly, takeEarly} from '@/lib/early';
import {rememberSession} from '@/lib/theme';
import {setPageAccount} from './page-account';

// Who this browser is signed in as, from the app's own session (GET /api/auth/session). A visitor or
// a client on a review link has no `contractlock_in` cookie, so no request is made for them. The
// Firebase SDK is not here: only the sign-in page loads it (lib/auth/firebase-client.ts).

/** `uid` is the opaque account key (never the user id); it scopes what is kept in this browser. */
export type SessionUser = {uid: string; email: string; emailVerified: boolean; displayName: string; /** The AI Advisor can answer on this server. */ advisor: boolean};
type Auth = {user: SessionUser | null; loading: boolean; refresh: () => Promise<SessionUser | null>; signOutUser: (everywhere?: boolean) => Promise<void>};

const AuthContext = createContext<Auth>({user: null, loading: false, refresh: async () => null, signOutUser: async () => {}});
export const useAuth = () => useContext(AuthContext);

const signedInFlag = () => /(?:^|;\s*)contractlock_in=1/.test(document.cookie);

async function load(): Promise<SessionUser | null> {
  if (!signedInFlag()) return null;
  const r = await takeEarly('/api/auth/session') ?? await fetch('/api/auth/session', {cache: 'no-store'});
  if (!r.ok) throw new Error('Session check failed');
  const {user} = await r.json() as {user: {account: string; email: string; emailVerified: boolean; displayName: string; advisor?: boolean} | null};
  return user && {uid: user.account, email: user.email, emailVerified: user.emailVerified, displayName: user.displayName, advisor: user.advisor === true};
}

export function AuthProvider({children}: {children: ReactNode}) {
  const [user, setUser] = useState<SessionUser | null>(null), [loading, setLoading] = useState(true);
  const current = useRef<string | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    const next = await load();
    current.current = next?.uid ?? null;
    setPageAccount(next?.uid ?? null);
    rememberSession(!!next);
    setUser(next);
    setLoading(false);
    return next;
  }, []);
  useEffect(() => {
    let live = true, tries = 0;
    // A failed check (offline, cold start) is retried; the page never decides "signed out" from it.
    const start = () => { refresh().catch(() => { if (live && ++tries < 4) setTimeout(start, 700 * tries); else if (live) setLoading(false); }); };
    start();
    // Coming back to a tab after signing in or out in another one: start over, so nothing of the
    // previous account stays on screen.
    const check = () => {
      if (document.visibilityState !== 'visible' || current.current === undefined) return;
      load().then(next => { if (live && (next?.uid ?? null) !== current.current) location.reload(); }, () => {});
    };
    document.addEventListener('visibilitychange', check);
    return () => { live = false; document.removeEventListener('visibilitychange', check); };
  }, [refresh]);
  const signOutUser = useCallback(async (everywhere = false) => {
    dropEarly();
    const r = await fetch('/api/auth/session' + (everywhere ? '?everywhere=1' : ''), {method: 'DELETE'});
    if (!r.ok) throw new Error('the server did not answer, so you are still signed in');
    current.current = null;
    setPageAccount(null);
    rememberSession(false);
    // `user` stays as it was: the caller leaves with a full page load, and re-rendering this page
    // signed out first lets its own address-bar updates cancel that load.
  }, []);
  const value = useMemo(() => ({user, loading, refresh, signOutUser}), [user, loading, refresh, signOutUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
