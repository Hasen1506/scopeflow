import {failure, json, safeOrigin} from '@/lib/server';
import {adminAuthorized} from '@/lib/readiness';
import {configuredOrigin, requestOrigin} from '@/lib/origin';
import {runDueJobs} from '@/lib/jobs';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;

// Does the scheduled work that is due (lib/jobs/index.ts). Anyone may call it: the caller chooses nothing
// and learns nothing, and each job runs at most once per interval. The operator token shows what ran.
let last = 0;
export async function POST(request: Request) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const operator = adminAuthorized(request);
    // One look at the database a minute per server is enough, however often it is called.
    if (!operator && Date.now() - last < 60_000) return new Response(null, {status: 204});
    last = Date.now();
    // Emails link to the configured address only: a caller must not choose where a client is sent.
    const origin = configuredOrigin() ?? (process.env.NODE_ENV === 'production' ? null : requestOrigin(request));
    if (!origin) return json({error: 'Set APP_URL to this app’s public address first.', code: 'not_configured'}, 503);
    const done = await runDueJobs(origin);
    return operator ? json({ran: done}) : new Response(null, {status: 204});
  } catch (e) { return failure(e); }
}
