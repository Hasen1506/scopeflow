import {json, allowRead, failure, ipKey} from '@/lib/server';
import {fileResponse, readFile} from '@/lib/side-record-server';
import {resolveReviewToken, linkStateOf} from '@/lib/review-link';
import {linkExpired} from '@/lib/link';
type Ctx = {params: Promise<{token: string; fid: string}>};
/** A kept photo or PDF as the other side sees it: only what was shown to them, only through their link. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const {token, fid} = await ctx.params;
    if (!await allowRead('review-files:' + await ipKey(request), 600)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const row = await resolveReviewToken(token);
    if (!row) return json({error: 'This review link was not found.'}, 404);
    if (!row.readonly && linkExpired(linkStateOf(row))) return json({error: 'This review link has expired. Ask the creator for a new link.', code: 'link_expired'}, 410);
    const file = await readFile(row.project_id, fid, {forClient: true});
    return file ? fileResponse(file) : json({error: 'That file was not found.'}, 404);
  } catch (e) { return failure(e); }
}
