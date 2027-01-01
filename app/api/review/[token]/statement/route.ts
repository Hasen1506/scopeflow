import {db, json, allowRead, failure, ipKey} from '@/lib/server';
import {resolveReviewToken} from '@/lib/review-link';
import {statementPdf} from '@/lib/invoice-api';
import type {ProjectRow} from '@/lib/invoice-server';
type Ctx = {params: Promise<{token: string}>};
// The client's statement of account for the agreement approved through this review link.
export async function GET(request: Request, ctx: Ctx) {
  try {
    const {token} = await ctx.params;
    if (!await allowRead('receipt-ip:' + await ipKey(request), 30)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    if (!/^[a-f0-9]{64}$/.test(token)) return json({error: 'This review link was not found.'}, 404);
    // integration: GET is read-only; a revoked or closed link keeps serving the client's record (live scenario 7, H10)
    const link = await resolveReviewToken(token);
    const row = link && await db().prepare('SELECT id,owner,client_email,timezone,client_gstin,client_state,client_address,client_pays_foreign FROM projects WHERE id=?').bind(link.project_id).first<ProjectRow>();
    if (!row) return json({error: 'This review link was not found.'}, 404);
    return await statementPdf(request, row, {version: link.version});
  } catch (e) { return failure(e); }
}
