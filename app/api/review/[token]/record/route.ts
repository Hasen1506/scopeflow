import {json, allowRead, failure, ipKey} from '@/lib/server';
import {recordFile, recordResponse, sideRecordFile} from '@/lib/record-file';
import {resolveReviewToken} from '@/lib/review-link';
import {publicUrl} from '@/lib/origin';
type Ctx = {params: Promise<{token: string}>};
// LED-06: the client's own copy of the record as JSON, which proves itself without this server.
// Served on a closed (read-only) link too, like the PDF receipt: it is the client's record.
export async function GET(request: Request, ctx: Ctx) {
  try {
    const {token} = await ctx.params;
    if (!await allowRead('receipt-ip:' + await ipKey(request), 30)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const row = await resolveReviewToken(token);
    if (!row) return json({error: 'This review link was not found.'}, 404);
    const origin = publicUrl(request, '/').replace(/\/$/, '');
    if (row.status === 'pending' || !row.decided) {
      const kept = await sideRecordFile(row.project_id, origin, {forClient: true});
      if (kept) return recordResponse(kept);
    }
    if (row.status === 'pending' || !row.decided) return json({error: 'This version has no decision yet, so there is no record to download.', code: 'no_decision'}, 409);
    return recordResponse(await recordFile(row, origin, {forClient: true}));
  } catch (e) { return failure(e); }
}
