import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {after} from 'next/server';
import {notify} from '@/lib/notify';
import {json, body, safeOrigin, allowWrite, CLIENT_WRITES, failure} from '@/lib/server';
import {checkEntry, deliveriesOf, payloadSchemas} from '@/lib/ledger';
import {appendEntry, loadLedger, LedgerConflict} from '@/lib/ledger-server';
import {withProjectLock} from '@/lib/invoice-server';
import {entryContext} from '@/lib/ledger-math';
import {decisionContext} from '@/lib/decision';
import {signEvidence} from '@/lib/otp';
import {checkDecisionProof} from '@/lib/identity';
import {resolveReviewToken, linkStateOf} from '@/lib/review-link';
import {linkExpired} from '@/lib/link';
type Ctx = {params: Promise<{token: string}>};

const answerSchema = z.object({
  delivery_seq: z.number().int().min(1),
  answer: z.enum(['accepted', 'objected']),
  signer: z.string().trim().min(2).max(120),
  comment: z.string().trim().max(3000).default(''),
  // The delivery exactly as the page showed it, so an answer never lands on something else.
  delivered: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  otp_session: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();

/**
 * AGR-05: the client accepts a delivery, or says what is wrong with it, on their own review link. The
 * answer is a signed ledger entry by the client; the creator can record a delivery but never this answer.
 */
export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {token} = await ctx.params;
    const row = await resolveReviewToken(token);
    if (!row) return json({error: 'This review link was not found.'}, 404);
    if (row.readonly) return json({error: 'The creator closed this link for new changes. Your record stays available here.', code: 'link_readonly', readonly_reason: row.readonly_reason}, 403);
    if (linkExpired(linkStateOf(row))) return json({error: 'This review link has expired. Ask the creator for a new link.', code: 'link_expired'}, 410);
    if (!await allowWrite('review:' + row.id, CLIENT_WRITES)) return json({error: 'Too many attempts. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const input = answerSchema.safeParse(raw);
    if (!input.success) return json({error: 'Enter your name and choose an answer.'}, 400);
    const {delivery_seq, answer, signer, comment, delivered} = input.data;
    if (answer === 'objected' && comment.length < 3) return json({error: 'Say what is missing or wrong, so the creator can fix it.'}, 400);

    const ledger = await loadLedger(row.project_id, {forClient: true});
    if (!ledger.baseline || ledger.baseline.id !== row.id || !ledger.content || !ledger.agreement) return json({error: 'This link is not for the current approved agreement. Ask the creator for the latest link.'}, 409);
    const deliveries = deliveriesOf(ledger.entries.filter(e => e.baseline_version === row.version));
    const delivery = deliveries.find(d => d.seq === delivery_seq);
    if (!delivery || delivery.delivered !== delivered) return json({error: 'That delivery is not on the record. Reload the page and try again.', code: 'delivery_changed'}, 409);
    const receipt = (e: {seq: number; hash: string; signature?: string | null}) => ({entry_seq: e.seq, hash: e.hash, signature: e.signature ?? null});
    // The same answer sent twice (a double tap or a retry) gets the first receipt back.
    if (delivery.state === answer && delivery.by === signer && (answer === 'accepted' || delivery.reason === comment)) {
      return json({replayed: true, answer, delivery_seq, receipt: receipt(ledger.entries.find(e => e.seq === delivery.answer_seq)!)});
    }
    const context = {...entryContext(row.timezone, ledger.baseline.decided), deliveries};
    const kind = answer === 'accepted' ? 'delivery_accepted' as const : 'delivery_objected' as const;
    const payload = answer === 'accepted'
      ? payloadSchemas.delivery_accepted.parse({accepted: context.today, delivery_seq, signer, note: comment.slice(0, 1000)})
      : payloadSchemas.delivery_objected.parse({delivery_seq, objected: context.today, reason: comment, signer});
    const problem = checkEntry(kind, payload, ledger.content, ledger.agreement, 'client', context);
    if (problem) return json({error: problem}, /already|not found/.test(problem) ? 409 : 400);
    const otp = await checkDecisionProof({versionId: row.id, requireOtp: !!row.require_otp, otpSession: input.data.otp_session, action: 'delivery', target: delivery_seq});
    if (!otp.ok) return json({error: otp.error, code: otp.code}, otp.status);
    const identity = otp.evidence ? {identity: otp.evidence, identity_signature: await signEvidence(`${ledger.anchors[row.version]}:delivery:${delivery_seq}`, otp.evidence)} : {};
    let entry;
    try {
      entry = await appendEntry({baseline: ledger.baseline, expectedHead: ledger.head, kind, payload, actor: 'client', context: await decisionContext(request, row.owner, identity)});
    } catch (e) {
      if (e instanceof LedgerConflict) return json({error: e.message}, 409);
      throw e;
    }
    // The dated facts the invoicing rules read (acceptance day, open objection). The signed entry above is
    // the record; if this copy fails the answer still stands, and the failure is logged.
    await withProjectLock(row.project_id, tx => tx.unsafe('INSERT INTO scopeflow.delivery_acceptances (id,owner,project_id,milestone_id,delivered_on,accepted_on,objection_on,objection_removed_on,evidence,created) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [randomUUID(), row.owner, row.project_id, delivery.milestone_id ?? null, delivery.delivered,
        answer === 'accepted' ? context.today : null, answer === 'objected' ? context.today : delivery.state === 'objected' ? delivery.on : null, answer === 'accepted' && delivery.state === 'objected' ? context.today : null,
        `Answered by ${signer} on the review link, entry ${entry.seq}`, new Date().toISOString()]))
      .catch(e => { console.error('delivery answer copy failed', JSON.stringify({project_id: row.project_id, seq: entry.seq, error: e instanceof Error ? e.message.slice(0, 200) : 'unknown'})); });
    after(() => notify('client_answered', {project_id: row.project_id, owner: row.owner, data: {answer: kind, signer, comment, ref: `e${entry.seq}`}}));
    return json({answer, delivery_seq, receipt: receipt(entry)}, 201);
  } catch (e) { return failure(e); }
}
