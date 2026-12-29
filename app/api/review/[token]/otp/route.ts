import {z} from 'zod';
import {json, body, safeOrigin, allowWrite, failure} from '@/lib/server';
import {type OtpChannel} from '@/lib/otp';
import {senderPays, type Scope} from '@/lib/scope';
import {deliveriesOf, paymentAnswers} from '@/lib/ledger';
import {loadLedger} from '@/lib/ledger-server';
import {linkExpired} from '@/lib/link';
import {resolveReviewToken, linkStateOf} from '@/lib/review-link';
import {sendCode, verifyCode} from '@/lib/otp-send';
import {loadSide} from '@/lib/side-record-server';
import {checkSide} from '@/lib/side-record';
import type {OtpAction} from '@/lib/otp-server';
type Ctx = {params: Promise<{token: string}>};

const input = z.discriminatedUnion('action', [
  z.object({action: z.literal('send'), purpose: z.enum(['delivery', 'payment', 'kept']).optional(), target: z.union([z.number().int().min(1), z.null()]).optional()}).strict(),
  z.object({action: z.literal('verify'), code: z.string().max(20)}).strict(),
]);

// PR B + M14/M15: the reviewer proves control of the project's client email or phone before deciding.
// send   -> a 6-digit code goes to the client contact the creator set (never one the reviewer types),
//           bound to what is waiting on this link: the decision on a pending version, or a change
//           order, a delivery or a recorded payment on the approved one (optionally one target seq), or
//           something kept on the side record of either (purpose kept, target its entry). Rate- and cost-limited.
// verify -> a correct code returns a short-lived otp_session, consumed by the one record it backs.
// Countersigners never use this link: each role has its own link and code (/api/cosign/<token>/otp).
export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {token} = await ctx.params;
    const row = await resolveReviewToken(token);
    if (!row) return json({error: 'This review link was not found.'}, 404);
    if (row.readonly) return json({error: 'The creator closed this link for new changes. Your record stays available here.', code: 'link_readonly', readonly_reason: row.readonly_reason}, 403);
    if (linkExpired(linkStateOf(row))) return json({error: 'This review link has expired. Ask the creator for a new link.', code: 'link_expired'}, 410);
    if (!row.require_otp) return json({error: 'This scope does not need an email code.', code: 'otp_not_required'}, 409);
    if (row.status === 'pending' ? row.version !== row.latest : row.version !== row.in_force) return json({error: 'This version has been replaced. Ask the creator for the latest link.'}, 409);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const parsed = input.safeParse(raw);
    if (!parsed.success) return json({error: 'Choose send or verify.'}, 400);
    // Saying that a kept photo or message is right has nothing to do with what else is waiting on this link.
    const kept = parsed.data.action === 'verify' || parsed.data.purpose === 'kept';
    let action: OtpAction = 'decision', delivery = false, payment = false, only: number | null = null;
    if (row.status !== 'pending') {
      const ledger = row.status === 'approved' ? await loadLedger(row.project_id, {forClient: true}) : null;
      const mine = !!ledger?.agreement && ledger.baseline?.id === row.id;
      const changeOrder = mine && ledger!.agreement!.pending > 0;
      // REC-05: a code asked for without naming the change order is still for that one when only one is waiting.
      const waiting = mine ? ledger!.agreement!.change_orders.filter(c => c.status === 'proposed') : [];
      only = waiting.length === 1 ? waiting[0].seq : null;
      delivery = mine && deliveriesOf(ledger!.entries.filter(e => e.baseline_version === row.version)).some(d => d.state !== 'accepted');
      payment = mine && senderPays(ledger!.content) && paymentAnswers(ledger!.entries).some(p => p.state !== 'arrived');
      if (!changeOrder && !delivery && !payment && !kept) return json({error: 'This version already has a decision and nothing is waiting for you.'}, 409);
      action = changeOrder ? 'change_order' : delivery ? 'delivery' : 'payment';
    }
    const channel = (row.otp_channel ?? 'email') as OtpChannel;
    const destination = channel === 'email' ? row.client_email : row.client_phone;
    if (!destination) return json(channel === 'email' ? {error: 'The creator has not set your email address yet. Ask them to add it, then try again.', code: 'otp_no_email'} : {error: 'The creator has not set your phone number yet. Ask them to add it, then try again.', code: 'otp_no_phone'}, 409);
    if (!await allowWrite('otp:' + row.id, 20)) return json({error: 'Too many attempts. Try again in a minute.'}, 429);
    if (parsed.data.action === 'send') {
      if (parsed.data.purpose === 'delivery') {
        if (!delivery) return json({error: 'No delivery is waiting for your answer.'}, 409);
        action = 'delivery';
      }
      if (parsed.data.purpose === 'payment') {
        if (!payment) return json({error: 'No payment is waiting for your answer.'}, 409);
        action = 'payment';
      }
      if (parsed.data.purpose === 'kept') {
        const problem = checkSide('kept_answer', {ref_seq: parsed.data.target ?? 0, answer: 'right', note: '', signer: 'x'}, 'client', (await loadSide(row.project_id, {forClient: true})).entries);
        if (problem) return json({error: problem}, 409);
        action = 'kept';
      }
      const named = parsed.data.target ?? (action === 'change_order' ? only : null);
      const target = action !== 'decision' && named != null ? String(named) : null;
      return sendCode(request, {versionId: row.id, projectId: row.project_id, version: row.version, owner: row.owner, title: (JSON.parse(row.content) as Scope).title, action, target}, channel, destination);
    }
    return verifyCode({versionId: row.id, channel, destination, cosignRole: null}, parsed.data.code);
  } catch (e) { return failure(e); }
}
