import { json, failure } from '@/lib/server';
import { adminAuthorized } from '@/lib/readiness';
import { exportAnalytics } from '@/lib/jobs/housekeeping';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// The analytics export on demand (scripts/cron.mjs analytics): lib/jobs/housekeeping.ts.
export async function POST(request: Request) {
  try {
    if (!adminAuthorized(request)) return json({ error: 'Operator token required.' }, 401);
    const result = await exportAnalytics();
    return json(result, result.error ? 502 : 200);
  } catch (e) { return failure(e); }
}
