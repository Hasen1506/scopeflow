import {db, json, ownerAuth, safeOrigin, allowWrite, failure, BodyTooLarge} from '@/lib/server';
import {readBytes, BODY_LIMITS} from '@/lib/body-limit';
import {misdirected} from '@/lib/origin';
import {storeFile} from '@/lib/side-record-server';

/**
 * One copy of a photo or PDF for a project's side record: POST /api/side-files?project=<id>&name=<file name>,
 * the bytes as the body. It sits outside /api/scopes because proxy.ts cuts bodies at 1 MB there. Nothing is
 * on the record until an entry keeps the file (POST /api/scopes/<id>/side); what is never kept is deleted
 * after a day.
 */
export async function POST(request: Request) {
  try {
    const wrongHost = misdirected(request);
    if (wrongHost) return wrongHost;
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (!auth) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!auth.scopes.includes('scopes:write')) return json({error: 'This credential cannot change projects.'}, 403);
    const user = auth.user;
    const q = new URL(request.url).searchParams, id = q.get('project') ?? '', name = (q.get('name') ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 160);
    if (!name) return json({error: 'Give the file a name.'}, 400);
    const project = await db().prepare('SELECT archived FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, user).first<{archived: string | null}>();
    if (!project) return json({error: 'Project not found.'}, 404);
    if (project.archived) return json({error: 'This project is archived. Restore it before adding to it.', code: 'archived'}, 409);
    if (!await allowWrite('files:' + user, 90)) return json({error: 'Many files at once. Wait a minute, then go on.', code: 'rate_limited'}, 429);
    let bytes;
    try { bytes = await readBytes(request, BODY_LIMITS.side_file); }
    catch (e) { if (e instanceof BodyTooLarge) return json({error: 'This file is over 4 MB. Make it smaller, or keep a photo of it.', code: 'too_large'}, 413); throw e; }
    if (!bytes.length) return json({error: 'The file is empty.'}, 400);
    const stored = await storeFile({projectId: id, owner: user, name, bytes});
    return 'problem' in stored ? json({error: stored.problem}, stored.status) : json({file: stored}, 201);
  } catch (e) { return failure(e); }
}
