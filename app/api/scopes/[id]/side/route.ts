import {after} from 'next/server';
import {z} from 'zod';
import {db, json, ownerAuth, body, safeOrigin, allowWrite, allowRead, failure} from '@/lib/server';
import {LedgerConflict} from '@/lib/ledger-server';
import {signingBlocked, signingUnavailable} from '@/lib/identity';
import {addSide, dateSide, filesProblem, sideView} from '@/lib/side-record-server';
import {sideSchemas, type Kept} from '@/lib/side-record';
type Ctx = {params: Promise<{id: string}>};

// The owner's side record of one project (lib/side-record.ts): photos and messages kept, questions and answers.
// It opens with the project, before anyone has agreed to anything, and stays open afterwards.
const input = z.object({kind: z.enum(['kept', 'shown', 'file_removed', 'point', 'point_reply']), payload: z.unknown(), request_id: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/).optional()}).strict();

async function owned(request: Request, id: string, scope: 'scopes:read' | 'scopes:write') {
  const auth = await ownerAuth(request);
  if (!auth) return {error: json({error: 'Sign in or provide a valid API token.'}, 401)};
  if (!auth.scopes.includes(scope)) return {error: json({error: scope === 'scopes:write' ? 'This credential cannot change projects.' : 'This credential cannot read projects.'}, 403)};
  const user = auth.user;
  const project = await db().prepare('SELECT archived FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, user).first<{archived: string | null}>();
  return project ? {user, archived: !!project.archived} : {error: json({error: 'Project not found.'}, 404)};
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    const {id} = await ctx.params, access = await owned(request, id, 'scopes:read');
    if (access.error) return access.error;
    if (!await allowRead('owner:' + access.user)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    return json(await sideView(id));
  } catch (e) { return failure(e); }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {id} = await ctx.params, access = await owned(request, id, 'scopes:write');
    if (access.error) return access.error;
    if (access.archived) return json({error: 'This project is archived. Restore it before adding to it.', code: 'archived'}, 409);
    if (signingBlocked()) return signingUnavailable();
    if (!await allowWrite('owner:' + access.user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const parsed = input.safeParse(raw);
    if (!parsed.success) return json({error: 'Provide kind and payload.'}, 400);
    const {kind, request_id} = parsed.data, payload = sideSchemas[kind].safeParse(parsed.data.payload);
    if (!payload.success) return json({error: payload.error.issues.map(i => i.message).join(' ')}, 400);
    const kept = kind === 'kept' ? payload.data as Kept : null;
    const ref = request_id ? 'req:' + request_id : null;
    if (kept?.files.length) {
      const again = ref && await db().prepare('SELECT 1 AS x FROM scopeflow.side_entries WHERE project_id=? AND ref=?').bind(id, ref).first();
      const problem = again ? null : await filesProblem(id, kept.files);
      if (problem) return json({error: problem, code: 'file_missing'}, 409);
    }
    // A private entry shows the other side only its fingerprint; the salt stops anyone guessing what it says.
    const stored = kept && !kept.visible ? {...kept, salt: crypto.randomUUID()} : payload.data;
    const added = await addSide({projectId: id, kind, payload: stored, actor: 'owner', ref, files: kept?.files});
    if ('problem' in added) return json({error: added.problem}, 409);
    after(() => dateSide(id, added.entry));
    return json({seq: added.entry.seq, hash: added.entry.hash, ...(added.replayed ? {replayed: true} : {}), side: await sideView(id)}, added.replayed ? 200 : 201);
  } catch (e) {
    if (e instanceof LedgerConflict) return json({error: e.message}, 409);
    return failure(e);
  }
}
