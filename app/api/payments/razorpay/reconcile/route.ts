import {timingSafeEqual} from 'node:crypto';
import {json, failure} from '@/lib/server';
import {reconcilePayments} from '@/lib/jobs/reconcile';

// Payment reconciliation on demand (scripts/reconcile-payments.mjs); the work is in lib/jobs/reconcile.ts.
// Authorized with SCOPEFLOW_CRON_SECRET as a bearer token; without that secret the route is off.
function authorized(request: Request) {
  const secret = process.env.SCOPEFLOW_CRON_SECRET?.trim();
  if (!secret) return null;
  const given = Buffer.from((request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')), want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function POST(request: Request) {
  try {
    const ok = authorized(request);
    if (ok === null) return json({error: 'Reconciliation is not configured (SCOPEFLOW_CRON_SECRET).', code: 'cron_disabled'}, 503);
    if (!ok) return json({error: 'Not authorized.'}, 401);
    return json(await reconcilePayments());
  } catch (e) { return failure(e); }
}
