import {z} from 'zod';
import {db, json, ownerAuth, body, safeOrigin, allowWrite, failure} from '@/lib/server';
import {loadLedger, LedgerConflict} from '@/lib/ledger-server';
import {appendMoneyEntry} from '@/lib/ledger-hooks';
import {todayIn} from '@/lib/invoice-server';
import {fromMinor} from '@/lib/minor';
import {samePayment} from '@/lib/ledger';
import {formatMoney, type Scope} from '@/lib/scope';
import {formatDay} from '@/lib/time';
import {CONFIRMING_MS, isMoneyEntryError, rejectClaim} from '@/lib/payment-record';
import {raiseAlert} from '@/lib/payment-accounts-server';
type Ctx = {params: Promise<{id: string}>};
const input = z.object({action: z.enum(['confirm', 'reject']), received: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), note: z.string().trim().max(300).default(''),
  /** MON-03: the reference is already on the record: `same_as` ties the claim to that entry, `confirm_duplicate` records a second payment. */
  same_as: z.number().int().min(1).optional(), confirm_duplicate: z.boolean().optional()}).strict();

// The owner confirms (or rejects) a client's "I've paid" claim. Confirming appends a
// payment_received entry (method UPI or bank transfer, reference = the UTR) to the signed record,
// once (ledger ref claim:<id>); from then on it counts toward the deposit and the balance like
// any recorded payment, on whichever version is current (C4). MON-PAY-05: a claim in another currency than the
// agreement has now is recorded as payment_claim_confirmed, the entry that names its currency, so it is kept apart.
export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (!auth) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!auth.scopes.includes('scopes:write')) return json({error: 'This credential cannot record payments.'}, 403);
    const {id} = await ctx.params;
    if (!/^[0-9a-f-]{36}$/.test(id)) return json({error: 'Claim not found.'}, 404);
    if (!await allowWrite('owner:' + auth.user, 30)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const parsed = input.safeParse(raw);
    if (!parsed.success) return json({error: 'Choose confirm or reject.'}, 400);
    const database = db();
    const claim = await database.prepare('SELECT c.id,c.project_id,c.amount_minor,c.currency,c.method,c.utr,c.payer_name,c.status,c.created,c.ledger_seq,p.timezone,p.archived FROM scopeflow.payment_claims c JOIN projects p ON p.id=c.project_id WHERE c.id=? AND p.owner=? AND p.owner_deleted IS NULL').bind(id, auth.user)
      .first<{id: string; project_id: string; amount_minor: number | string; currency: string; method: 'upi' | 'bank_transfer'; utr: string; payer_name: string; status: string; created: string; ledger_seq: number | null; timezone: string | null; archived: string | null}>();
    if (!claim) return json({error: 'Claim not found.'}, 404);
    if (claim.status === 'confirmed') return json({replayed: true, status: 'confirmed', seq: claim.ledger_seq});
    if (claim.status === 'rejected') return json({error: 'This claim was rejected.', code: 'claim_rejected'}, 409);
    if (parsed.data.action === 'reject') {
      if (await rejectClaim(claim.project_id, id)) return json({status: 'rejected'});
      return json({error: 'This payment was just confirmed, or is being confirmed now. Reload to see it.', code: 'claim_confirmed'}, 409);
    }
    if (claim.archived) return json({error: 'This project is archived. Restore it before recording payments.', code: 'archived'}, 409);
    const ref = 'claim:' + id;
    const received = parsed.data.received ?? todayIn(claim.timezone);
    const note = ['Client payment confirmed', claim.payer_name ? `from ${claim.payer_name}` : '', parsed.data.note].filter(Boolean).join(' · ').slice(0, 500);
    // From here a rejection waits (rejectClaim) and a second confirm waits too; a confirmation that ends without an entry lets go again.
    const holdMs = Date.now(), hold = new Date(holdMs).toISOString(), stale = new Date(holdMs - CONFIRMING_MS).toISOString();
    if (!await database.prepare("UPDATE scopeflow.payment_claims SET confirming=? WHERE id=? AND status='pending' AND (confirming IS NULL OR confirming<?) RETURNING id").bind(hold, id, stale).first()) {
      const now = await database.prepare('SELECT status,ledger_seq FROM scopeflow.payment_claims WHERE id=?').bind(id).first<{status: string; ledger_seq: number | null}>();
      if (now?.status === 'confirmed') return json({replayed: true, status: 'confirmed', seq: now.ledger_seq});
      if (now?.status === 'rejected') return json({error: 'This claim was rejected.', code: 'claim_rejected'}, 409);
      return json({error: 'This claim is already being confirmed. Reload in a moment.', code: 'claim_confirming'}, 409);
    }
    const release = () => database.prepare("UPDATE scopeflow.payment_claims SET confirming=NULL WHERE id=? AND status='pending' AND confirming=?").bind(id, hold).run().catch(() => null);
    let seq: number | null = null, updatedInTx = false;
    try {
    for (let attempt = 0; attempt < 4 && seq === null; attempt++) {
      const prior = await database.prepare('SELECT seq FROM ledger_entries WHERE project_id=? AND ref=?').bind(claim.project_id, ref).first<{seq: number}>();
      if (prior) { seq = prior.seq; break; }
      const ledger = await loadLedger(claim.project_id);
      if (!ledger.baseline) return json({error: 'There is no approved agreement to record the payment on.', code: 'not_approved'}, 409);
      if (!parsed.data.confirm_duplicate) {
        const same = samePayment(ledger.entries, claim.utr);
        if (same && parsed.data.same_as === same.seq) { seq = same.seq; break; }
        if (parsed.data.same_as !== undefined) return json({error: `Entry ${parsed.data.same_as} does not carry this reference.`, code: 'not_the_same_payment'}, 409);
        if (same) return json({error: `Reference ${claim.utr} is already on the record: ${formatMoney(same.amount, claim.currency)} received ${formatDay(same.received)} (entry ${same.seq}). Is this the same payment?`, code: 'duplicate_reference', seq: same.seq}, 409);
      }
      try {
        const decidedAt = new Date().toISOString();
        // MON-PAY-05: verify status='pending' AND confirming=hold inside the same locked transaction as the ledger append so a slow confirm cannot commit after rejectClaim.
        const also = [
          database.prepare("SELECT 1/(CASE WHEN EXISTS (SELECT 1 FROM scopeflow.payment_claims WHERE id=? AND status='pending' AND confirming=?) THEN 1 ELSE 0 END) AS ok").bind(id, hold),
          database.prepare("UPDATE scopeflow.payment_claims SET status='confirmed',decided_at=?,ledger_seq=(SELECT seq FROM ledger_entries WHERE project_id=? AND ref=?) WHERE id=? AND status='pending' AND confirming=?").bind(decidedAt, claim.project_id, ref, id, hold),
        ];
        const written = await appendMoneyEntry({baseline: ledger.baseline, expectedHead: ledger.head, actor: 'owner', ref, context: {claim_id: id}, also, ...(claim.currency === (ledger.content as Scope).currency
          ? {kind: 'payment_received' as const, payload: {amount: fromMinor(Number(claim.amount_minor), claim.currency), method: claim.method, received, reference: claim.utr, note}}
          : {kind: 'payment_claim_confirmed' as const, payload: {claim_id: id, amount_minor: Number(claim.amount_minor), currency: claim.currency, method: claim.method, received, reference: claim.utr, note}})});
        seq = written.seq;
        updatedInTx = !written.duplicate;
      } catch (e) {
        const now = await database.prepare('SELECT status,ledger_seq FROM scopeflow.payment_claims WHERE id=?').bind(id).first<{status: string; ledger_seq: number | null}>();
        if (now?.status === 'rejected') return json({error: 'This claim was rejected.', code: 'claim_rejected'}, 409);
        if (now?.status === 'confirmed') return json({replayed: true, status: 'confirmed', seq: now.ledger_seq});
        if ((e instanceof LedgerConflict || (isMoneyEntryError(e) && e.code === 'conflict')) && attempt < 3) continue;
        // H6: the confirmation could not be recorded: alert (payment_alerts + notify) and answer 500.
        await raiseAlert({project_id: claim.project_id, kind: 'claim_unrecorded', dedupe: 'claim:' + id, detail: {claim_id: id, amount_minor: Number(claim.amount_minor), currency: claim.currency, utr: claim.utr, reason: e instanceof Error ? e.message.slice(0, 200) : 'unknown'}});
        return json({error: 'The payment could not be put on the record. Try again shortly.', code: 'record_failed'}, 500);
      }
    }
    } finally { if (seq === null) await release(); }
    if (seq === null) return json({error: 'The record was busy. Try again.', code: 'record_failed'}, 500);
    if (!updatedInTx) {
      const done = await database.prepare("UPDATE scopeflow.payment_claims SET status='confirmed',decided_at=?,ledger_seq=? WHERE id=? AND status='pending' AND confirming=? RETURNING id").bind(new Date().toISOString(), seq, id, hold).first();
      if (!done) {
        const now = await database.prepare('SELECT status,ledger_seq FROM scopeflow.payment_claims WHERE id=?').bind(id).first<{status: string; ledger_seq: number | null}>();
        if (now?.status === 'confirmed') return json({replayed: true, status: 'confirmed', seq: now.ledger_seq});
        return json({error: 'This claim was rejected.', code: 'claim_rejected'}, 409);
      }
    }
    return json({status: 'confirmed', seq}, parsed.data.same_as === seq ? 200 : 201);
  } catch (e) { return failure(e); }
}
