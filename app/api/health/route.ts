import {health} from '@/lib/readiness';
import {emulatorMisused} from '@/lib/auth/firebase-admin';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// Health check: 200 only when the database answers and, in production, new records can be signed with
// the dedicated key (C1). Without that key every send, approval and payment entry is refused, so an
// "ok" here would hide an outage. Everything optional (mail, payments, AI) is in /api/readiness.
export async function GET() {
  const headers = {'Cache-Control': 'no-store'};
  try {
    if (emulatorMisused()) return Response.json({status: 'unavailable', reason: 'auth_emulator_enabled'}, {status: 503, headers});
    const h = await health();
    if (!h.ok) return Response.json({status: 'unavailable', reason: h.reason, signing: h.signing}, {status: 503, headers});
    return Response.json({status: 'ok', signing: h.signing}, {headers});
  } catch {
    return Response.json({status: 'unavailable', reason: 'configuration'}, {status: 503, headers});
  }
}
