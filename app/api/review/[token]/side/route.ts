import {after} from 'next/server';
import {z} from 'zod';
import {notify} from '@/lib/notify';
import {json, body, safeOrigin, allowWrite, CLIENT_WRITES, failure} from '@/lib/server';
import {LedgerConflict} from '@/lib/ledger-server';
import {decisionContext, isOwnerSession} from '@/lib/decision';
import {signEvidence} from '@/lib/otp';
import {checkDecisionProof, releaseDecisionProof, signingBlocked, signingUnavailable} from '@/lib/identity';
import {resolveReviewToken, linkStateOf} from '@/lib/review-link';
import {linkExpired} from '@/lib/link';
import {addSide, dateSide, loadSide, sideView} from '@/lib/side-record-server';
import {checkSide, keptAnswerSchema, keptItems, pointReplySchema, pointSchema, pointsOf, type KeptAnswer, type Point, type PointReply} from '@/lib/side-record';
type Ctx = {params: Promise<{token: string}>};

const name = z.string().trim().min(2, 'Enter your name.').max(120), session = z.string().regex(/^[a-f0-9]{64}$/).optional(), once = z.string().regex(/^[A-Za-z0-9_-]{8,120}$/).optional();
const input = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('kept_answer'), payload: z.unknown(), otp_session: session, request_id: once}).strict(),
  z.object({kind: z.literal('point'), payload: z.unknown(), request_id: once}).strict(),
  z.object({kind: z.literal('point_reply'), payload: z.unknown(), request_id: once}).strict(),
]);
const schemas = {kept_answer: keptAnswerSchema, point: pointSchema, point_reply: pointReplySchema} as const;

/**
 * The other side's words on the side record, on their own link and without an account: "yes, that is right" to
 * something kept, a question of their own, or an answer to one. Saying a photo or a message is right is
 * evidence, so it needs the one-time code when the creator asks for one. Talking about a point does not:
 * nothing in the agreement changes until a change order or a new version is agreed.
 */
export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {token} = await ctx.params, row = await resolveReviewToken(token);
    if (!row) return json({error: 'This review link was not found.'}, 404);
    if (row.readonly) return json({error: 'The creator closed this link for new changes. Your record stays available here.', code: 'link_readonly', readonly_reason: row.readonly_reason}, 403);
    if (linkExpired(linkStateOf(row))) return json({error: 'This review link has expired. Ask the creator for a new link.', code: 'link_expired'}, 410);
    if (signingBlocked()) return signingUnavailable();
    if (await isOwnerSession(request, row.owner)) return json({error: 'This is your own link. The other side answers here; you answer in your workspace.', code: 'own_link'}, 403);
    if (!await allowWrite('review:' + row.id, CLIENT_WRITES)) return json({error: 'Too many attempts. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const parsed = input.safeParse(raw);
    if (!parsed.success) return json({error: 'Provide kind and payload.'}, 400);
    const {kind, request_id} = parsed.data, payload = schemas[kind].safeParse(parsed.data.payload);
    if (!payload.success) return json({error: payload.error.issues.map(i => i.message).join(' ')}, 400);
    if (kind !== 'kept_answer') { const n = name.safeParse((payload.data as Point | PointReply).name); if (!n.success) return json({error: 'Enter your name.'}, 400); }

    const {entries} = await loadSide(row.project_id, {forClient: true}), context: Record<string, unknown> = {};
    let giveBack = async () => {};
    if (kind === 'kept_answer') {
      const a = payload.data as KeptAnswer, problem = checkSide(kind, a, 'client', entries);
      if (problem) return json({error: problem}, 409);
      const proof = await checkDecisionProof({versionId: row.id, requireOtp: !!row.require_otp, otpSession: 'otp_session' in parsed.data ? parsed.data.otp_session : undefined, action: 'kept', target: a.ref_seq});
      if (!proof.ok) return json({error: proof.error, code: proof.code}, proof.status);
      giveBack = () => releaseDecisionProof(row.id, 'otp_session' in parsed.data ? parsed.data.otp_session : undefined, proof);
      const item = entries.find(e => e.seq === a.ref_seq)!;
      if (proof.evidence) Object.assign(context, {identity: proof.evidence, identity_signature: await signEvidence(`${item.hash}:kept:${a.ref_seq}`, proof.evidence)});
    }
    const added = await addSide({projectId: row.project_id, kind, payload: payload.data, actor: 'client', ref: request_id ? 'client:' + request_id : null, context: await decisionContext(request, row.owner, context), client: {token: row.token}}).catch(async e => { if (e instanceof LedgerConflict) await giveBack(); throw e; });
    if ('problem' in added) { await giveBack(); return json({error: added.problem}, 409); }
    const e = added.entry;
    if (!added.replayed) after(() => Promise.all([dateSide(row.project_id, e), notify('client_answered', {project_id: row.project_id, owner: row.owner, data: news(kind, payload.data, entries, e.seq)})]));
    return json({seq: e.seq, receipt: {entry_seq: e.seq, hash: e.hash, signature: e.signature}, side: await sideView(row.project_id, {forClient: true}), ...(added.replayed ? {replayed: true} : {})}, added.replayed ? 200 : 201);
  } catch (e) {
    if (e instanceof LedgerConflict) return json({error: e.message}, 409);
    return failure(e);
  }
}
type Entries = Awaited<ReturnType<typeof loadSide>>['entries'];
function news(kind: keyof typeof schemas, payload: unknown, entries: Entries, seq: number) {
  const ref = 's' + seq;
  if (kind === 'kept_answer') { const a = payload as KeptAnswer; return {answer: a.answer === 'right' ? 'kept_right' : 'kept_wrong', what: `“${keptItems(entries).find(i => i.seq === a.ref_seq)?.title ?? 'What you kept'}”`, signer: a.signer, comment: a.note, ref}; }
  if (kind === 'point') { const p = payload as Point; return {answer: 'point_asked', what: p.topic, signer: p.name, comment: p.text, ref}; }
  const r = payload as PointReply, said = r.reply === 'agree' ? 'Agreed.' : r.reply === 'no' ? 'No.' : '';
  return {answer: 'point_answered', what: pointsOf(entries).find(p => p.seq === r.ref_seq)?.topic ?? 'Your question', signer: r.name, comment: [said, r.text, r.amount !== undefined ? String(r.amount) : ''].filter(Boolean).join(' '), ref};
}
