import {after} from 'next/server';
import {z} from 'zod';
import {db, json, owner, ownerAuth, body, safeOrigin, allowRead, allowWrite, failure} from '@/lib/server';
import {signingBlocked, signingUnavailable} from '@/lib/identity';
import {LedgerConflict} from '@/lib/ledger-server';
import {addSide, dateSide, loadSide} from '@/lib/side-record-server';
import {pointSchema, pointsOf} from '@/lib/side-record';

const input = z.object({projects: z.array(z.string().min(1).max(80)).min(1).max(20), group: z.string().regex(/^[a-f0-9]{16}$/), question: z.unknown()}).strict();

/** What everyone asked has said so far: GET /api/side-ask?projects=a,b — each agreement's state and its questions. */
export async function GET(request: Request) {
  try {
    const user = await owner(request);
    if (!user) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!await allowRead('owner:' + user)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const ids = [...new Set((new URL(request.url).searchParams.get('projects') ?? '').split(',').filter(Boolean))].slice(0, 60);
    if (!ids.length) return json({agreements: []});
    const rows = (await db().prepare(`SELECT p.id AS project_id,p.archived,v.version,v.status,v.content,EXISTS (SELECT 1 FROM versions a WHERE a.project_id=p.id AND a.status='approved') AS agreed,
      (SELECT max(last_viewed) FROM review_views w WHERE w.project_id=p.id) AS last_opened FROM projects p JOIN versions v ON v.project_id=p.id AND v.version=p.latest
      WHERE p.owner=? AND p.owner_deleted IS NULL AND p.id IN (${ids.map(() => '?').join(',')})`).bind(user, ...ids).all<{project_id: string; archived: string | null; version: number; status: string; content: string; agreed: boolean; last_opened: string | null}>()).results;
    const agreements = await Promise.all(rows.map(async r => {
      const c = JSON.parse(r.content) as {title: string; client: string; currency: string}, points = pointsOf((await loadSide(r.project_id)).entries);
      return {project_id: r.project_id, title: c.title, client: c.client, currency: c.currency, version: r.version, status: r.status, agreed: r.agreed, archived: !!r.archived, last_opened: r.last_opened, points};
    }));
    return json({agreements});
  } catch (e) { return failure(e); }
}

/**
 * One change, asked of everyone it touches ("240 guests now, not 200: can you, and what would it cost?").
 * Each gets their own question on their own agreement; nobody sees the others. The answer lists every project,
 * so one that failed is said and can be asked again: the same group never asks anyone twice.
 */
export async function POST(request: Request) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (!auth) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!auth.scopes.includes('scopes:write')) return json({error: 'This credential cannot change projects.'}, 403);
    const user = auth.user;
    if (signingBlocked()) return signingUnavailable();
    if (!await allowWrite('owner:' + user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const parsed = input.safeParse(raw);
    if (!parsed.success) return json({error: 'Choose who to ask and what.'}, 400);
    const {projects, group} = parsed.data, question = pointSchema.safeParse({...(parsed.data.question as object), group});
    if (!question.success) return json({error: question.error.issues.map(i => i.message).join(' ')}, 400);
    const asked: {project_id: string; seq?: number; error?: string}[] = [];
    for (const id of [...new Set(projects)]) {
      const p = await db().prepare('SELECT archived FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, user).first<{archived: string | null}>();
      if (!p || p.archived) { asked.push({project_id: id, error: p ? 'This one is archived.' : 'Not found.'}); continue; }
      try {
        const added = await addSide({projectId: id, kind: 'point', payload: question.data, actor: 'owner', ref: 'ask:' + group});
        if ('problem' in added) asked.push({project_id: id, error: added.problem});
        else { asked.push({project_id: id, seq: added.entry.seq}); if (!added.replayed) after(() => dateSide(id, added.entry)); }
      } catch (e) { if (!(e instanceof LedgerConflict)) throw e; asked.push({project_id: id, error: e.message}); }
    }
    return json({asked}, asked.some(a => a.seq) ? 201 : 409);
  } catch (e) { return failure(e); }
}
