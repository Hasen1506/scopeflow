import { json, failure } from '@/lib/server';
import { adminAuthorized } from '@/lib/readiness';
import { housekeeping } from '@/lib/jobs/housekeeping';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// Daily housekeeping on demand (scripts/cron.mjs housekeeping): lib/jobs/housekeeping.ts.
export async function POST(request: Request) {
  try {
    if (!adminAuthorized(request)) return json({ error: 'Operator token required.' }, 401);
    return json(await housekeeping());
  } catch (e) { return failure(e); }
}
