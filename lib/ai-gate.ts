import {allowDaily, allowWrite, json, ownerAuth, safeOrigin} from './server';
import {limits} from './plans';
import {limitsFor} from './billing';

/** Counts one AI request against the account's daily allowance (its plan's `ai_per_day`): null, or the refusal to send. */
export async function aiAllowance(user: string): Promise<Response | null> {
  const {ai_per_day: cap} = await limitsFor(user);
  if (await allowDaily('ai:' + user, cap)) return null;
  return json({error: `You’ve used today’s ${cap} AI requests. They start again at midnight UTC. Everything else keeps working.`, code: 'daily_limit'}, 429);
}
/**
 * Every call to the AI Advisor goes through here (SEC): this site's own pages, signed in, at most a
 * few a minute. Returns the account id, or the refusal to send. The day's allowance is counted with
 * aiAllowance() just before the model is asked, so a request that is refused costs nothing (SEC-11).
 */
export async function aiGate(request: Request): Promise<string | Response> {
  if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
  const auth = await ownerAuth(request);
  if (auth?.via !== 'session') return json({error: 'Sign in to use the AI advisor. It’s free, and the clause check works without an account.', code: 'sign_in'}, 401);
  if (!await allowWrite('ai:' + auth.user, limits().ai_per_minute)) return json({error: 'That’s a lot of questions at once. Wait a minute, then try again.', code: 'rate_limited'}, 429);
  return auth.user;
}
/** What a visitor sees when the model fails: never the provider's own text, never setup instructions. */
export function aiFailure(e: unknown, what: string) {
  const text = e instanceof Error ? e.message : String(e);
  console.error(`AI ${what} failed:`, text.slice(0, 300));
  return /429|RESOURCE_EXHAUSTED/i.test(text)
    ? json({error: 'The AI advisor is busy. Try again in a minute.', code: 'ai_busy'}, 503)
    : json({error: 'The AI advisor could not answer just now. Nothing was changed; try again in a moment.', code: 'ai_failed'}, 502);
}
export const aiOff = () => json({error: 'The AI advisor is not available on this server.', code: 'ai_disabled'}, 503);

/** Whether the AI Advisor and "Read with AI" can work here. The app hides both when they cannot. */
export const advisorConfigured = () => !!process.env.GEMINI_API_KEY;
