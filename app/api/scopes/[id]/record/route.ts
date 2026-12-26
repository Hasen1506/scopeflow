import {db, json, ownerAuth, allowRead, failure} from '@/lib/server';
import type {DecidedRow} from '@/lib/receipt-server';
import {recordFile, recordResponse, sideRecordFile} from '@/lib/record-file';
import {publicUrl} from '@/lib/origin';
type Ctx = {params: Promise<{id: string}>};
// LED-06: the owner's copy of a decided version as a self-proving JSON file: ?version=N (latest decided when omitted).
export async function GET(request: Request, ctx: Ctx) {
  try {
    const auth = await ownerAuth(request);
    if (!auth) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!await allowRead('owner:' + auth.user, 60)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const {id} = await ctx.params, raw = new URL(request.url).searchParams.get('version'), version = raw === null ? null : Number(raw);
    if (version !== null && (!Number.isInteger(version) || version < 1 || version > 100000)) return json({error: 'Use a whole version number.'}, 400);
    const row = await db().prepare(`SELECT v.id,v.project_id,v.version,v.status,v.content,v.signer,v.comment,v.decided,v.signature,v.decision_context FROM versions v JOIN projects p ON p.id=v.project_id
      WHERE p.id=? AND p.owner=? AND p.owner_deleted IS NULL AND v.status<>'pending' AND (?::int IS NULL OR v.version=?::int) ORDER BY v.version DESC LIMIT 1`).bind(id, auth.user, version, version).first<DecidedRow>();
    const origin = publicUrl(request, '/').replace(/\/$/, '');
    if (!row && version === null && await db().prepare('SELECT 1 AS x FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, auth.user).first()) {
      const kept = await sideRecordFile(id, origin, {forClient: false});
      if (kept) return recordResponse(kept);
    }
    if (!row) return json({error: 'No decided version was found.', code: 'no_decision'}, 404);
    return recordResponse(await recordFile(row, origin, {forClient: false}));
  } catch (e) { return failure(e); }
}
