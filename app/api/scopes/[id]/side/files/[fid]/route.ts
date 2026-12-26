import {db, json, owner, allowRead, failure} from '@/lib/server';
import {fileResponse, readFile} from '@/lib/side-record-server';
type Ctx = {params: Promise<{id: string; fid: string}>};
/** The stored copy of a kept photo or PDF, for the project's owner. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const user = await owner(request);
    if (!user) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!await allowRead('files:' + user, 600)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const {id, fid} = await ctx.params;
    const file = await db().prepare('SELECT 1 AS x FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, user).first() ? await readFile(id, fid) : null;
    return file ? fileResponse(file) : json({error: 'That file was not found.'}, 404);
  } catch (e) { return failure(e); }
}
