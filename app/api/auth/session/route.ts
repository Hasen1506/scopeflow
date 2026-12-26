import {z} from 'zod';
import {accountKey, allowWrite, body, failure, ipKey, json, safeOrigin} from '@/lib/server';
import {getUser} from '@/lib/auth/server';
import {createSession, endAllSessions, endSession, sessionCookies, type Session} from '@/lib/auth/session';
import {verifyIdToken} from '@/lib/auth/firebase-admin';
import {advisorConfigured} from '@/lib/ai-gate';
export const dynamic = 'force-dynamic';

// GET: who this browser is signed in as. POST {idToken}: exchange a Firebase sign-in for the app's
// own session cookie. DELETE: sign out (?everywhere=1 ends every session of the account).
// `advisor`: whether this server has an AI provider for the AI Advisor, so the app never offers a button that can only fail.
const view = async (s: Session) => ({account: await accountKey(s.userId), email: s.email, emailVerified: s.emailVerified, displayName: s.displayName, advisor: advisorConfigured()});
function withCookies(response: Response, secret: string | null) {
  for (const c of sessionCookies(secret)) response.headers.append('Set-Cookie', c);
  return response;
}
/** Sign-in and sign-out come from this site's own pages only, so the Origin header is required (login CSRF). */
const ownPage = (request: Request) => !!request.headers.get('origin') && safeOrigin(request);

export async function GET() {
  try { const user = await getUser(); return user ? json({user: await view(user)}) : withCookies(json({user: null}), null); }
  catch (e) { return failure(e); }
}

export async function POST(request: Request) {
  try {
    if (!ownPage(request)) return json({error: 'Origin not allowed.'}, 403);
    if (!await allowWrite('signin:' + await ipKey(request), 30)) return json({error: 'Too many sign-ins from this network. Wait a minute, then try again.'}, 429);
    let raw; try { raw = await body(request); } catch { return json({error: 'Send the sign-in token.'}, 400); }
    const parsed = z.object({idToken: z.string().min(20).max(8192)}).strict().safeParse(raw);
    if (!parsed.success) return json({error: 'Send the sign-in token.'}, 400);
    const who = await verifyIdToken(parsed.data.idToken);
    if (!who) return json({error: 'That sign-in could not be confirmed. Try again.', code: 'invalid_token'}, 401);
    // Signing in over another account's session ends that session instead of leaving it behind.
    await endSession(request.headers.get('cookie'));
    const secret = await createSession(who), now = new Date().toISOString();
    return withCookies(json({user: await view({userId: who.uid, email: who.email, emailVerified: who.emailVerified, displayName: who.displayName, created: now, expires: now})}), secret);
  } catch (e) { return failure(e); }
}

export async function DELETE(request: Request) {
  try {
    if (!ownPage(request)) return json({error: 'Origin not allowed.'}, 403);
    if (new URL(request.url).searchParams.get('everywhere') === '1') { const user = await getUser(); if (user) await endAllSessions(user.userId); }
    else await endSession(request.headers.get('cookie'));
    return withCookies(json({user: null}), null);
  } catch (e) { return failure(e); }
}
