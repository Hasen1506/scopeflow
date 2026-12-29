import {json, failure} from '@/lib/server';
import {cronAuthorized} from '@/lib/readiness';
import {reconcilePayments} from '@/lib/jobs/reconcile';

// Payment reconciliation on demand (scripts/reconcile-payments.mjs); the work is in lib/jobs/reconcile.ts.
// Authorized with SCOPEFLOW_CRON_SECRET as a bearer token; without that secret (16 characters or more) the route is off.
export async function POST(request: Request) {
  try {
    const ok = cronAuthorized(request);
    if (ok === null) return json({error: 'Reconciliation is not configured (SCOPEFLOW_CRON_SECRET, at least 16 characters).', code: 'cron_disabled'}, 503);
    if (!ok) return json({error: 'Not authorized.'}, 401);
    return json(await reconcilePayments());
  } catch (e) { return failure(e); }
}
