import {after} from 'next/server';
import {z} from 'zod';
import {notify} from '@/lib/notify';
import {json, body, safeOrigin, allowWrite, CLIENT_WRITES, failure} from '@/lib/server';
import {checkEntry, paymentAnswers, payloadSchemas} from '@/lib/ledger';
import {appendEntry, loadLedger, LedgerConflict} from '@/lib/ledger-server';
import {entryContext} from '@/lib/ledger-math';
import {decisionContext} from '@/lib/decision';
import {signEvidence} from '@/lib/otp';
import {checkDecisionProof, releaseDecisionProof} from '@/lib/identity';
import {resolveReviewToken, linkStateOf} from '@/lib/review-link';
import {linkExpired} from '@/lib/link';
import {formatMoney} from '@/lib/scope';
type Ctx = {params: Promise<{token: string}>};

const answerSchema = z.object({
  payment_seq: z.number().int().min(1),
  answer: z.enum(['arrived', 'missing']),
  signer: z.string().trim().min(2).max(120),
  note: z.string().trim().max(1000).default(''),
  // The amount the page showed, so an answer never lands on another payment.
  amount: z.number().finite().positive(),
  otp_session: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();

/**
 * When the sender is the one paying, a payment they record is only their word. The person paid says here, on
 * their own link, whether it arrived; the answer is a signed entry by them and changes no amount.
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
    if (!input.success) return json({error: 'Enter your name and say whether the money arrived.'}, 400);
    const {payment_seq, answer, signer, note, amount} = input.data;

    const ledger = await loadLedger(row.project_id, {forClient: true});
    if (!ledger.baseline || ledger.baseline.id !== row.id || !ledger.content || !ledger.agreement) return json({error: 'This link is not for the current approved agreement. Ask the creator for the latest link.'}, 409);
    // Money belongs to the project (AGR-01): a payment recorded under an earlier version is answered here too.
    const payments = paymentAnswers(ledger.entries), line = payments.find(p => p.seq === payment_seq);
    if (!line || line.amount !== amount) return json({error: 'That payment is not on the record. Reload the page and try again.', code: 'payment_changed'}, 409);
    const receipt = (e: {seq: number; hash: string; signature?: string | null}) => ({entry_seq: e.seq, hash: e.hash, signature: e.signature ?? null});
    // The same answer sent twice (a double tap or a retry) gets the first receipt back.
    if (line.state === answer && line.by === signer && line.note === note) return json({replayed: true, answer, payment_seq, receipt: receipt(ledger.entries.find(e => e.seq === line.answer_seq)!)});
    const context = {...entryContext(row.timezone, ledger.baseline.decided), payments};
    const payload = payloadSchemas.payment_answer.parse({payment_seq, answer, on: context.today, note, signer});
    const problem = checkEntry('payment_answer', payload, ledger.content, ledger.agreement, 'client', context);
    if (problem) return json({error: problem}, /already|not found/.test(problem) ? 409 : 400);
    const otp = await checkDecisionProof({versionId: row.id, requireOtp: !!row.require_otp, otpSession: input.data.otp_session, action: 'payment', target: payment_seq});
    if (!otp.ok) return json({error: otp.error, code: otp.code}, otp.status);
    const identity = otp.evidence ? {identity: otp.evidence, identity_signature: await signEvidence(`${ledger.anchors[row.version]}:payment:${payment_seq}`, otp.evidence)} : {};
    try {
      const entry = await appendEntry({baseline: ledger.baseline, expectedHead: ledger.head, kind: 'payment_answer', payload, actor: 'client', context: await decisionContext(request, row.owner, identity)});
      after(() => notify('client_answered', {project_id: row.project_id, owner: row.owner, data: {answer: answer === 'arrived' ? 'payment_arrived' : 'payment_missing', what: formatMoney(line.amount, ledger.content!.currency), signer, comment: note, ref: `e${entry.seq}`}}));
      return json({answer, payment_seq, receipt: receipt(entry)}, 201);
    } catch (e) {
      if (e instanceof LedgerConflict) { await releaseDecisionProof(row.id, input.data.otp_session, otp); return json({error: e.message}, 409); }
      throw e;
    }
  } catch (e) { return failure(e); }
}
