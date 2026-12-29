import {db, json, allowRead, failure, ipKey} from '@/lib/server';
import {IN_FORCE} from '@/lib/ledger-server';
import {StripeError, stripeSessionPaid} from '@/lib/stripe';
import {stripeFor} from '@/lib/payment-accounts-server';
import {PaymentRecordError, recordPaidPayment} from '@/lib/payment-record';

// L5: where /payment-return sends a client back from Stripe Checkout, in any tab or in-app
// browser (no sessionStorage). The success URL carries Stripe's session id and an opaque reference
// stored with the order (never the review token); together they identify the order. The session is
// looked up on the account that created it and, when paid, recorded at once. Answers with the
// review token so the page can return the client to their review link.
export async function GET(request: Request) {
  try {
    if (!await allowRead('pay-return:' + await ipKey(request), 60)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const url = new URL(request.url), sessionId = url.searchParams.get('session_id') ?? '', ref = url.searchParams.get('ref') ?? '';
    if (!/^cs_[A-Za-z0-9_]{6,200}$/.test(sessionId) || !/^[a-f0-9]{32}$/.test(ref)) return json({error: 'This payment link is not valid.'}, 404);
    const order = await db().prepare("SELECT project_id,version,account_id,status,EXISTS (SELECT 1 FROM ledger_entries l WHERE l.project_id=payments.project_id AND l.ref='payment:'||payments.order_id) AS on_record FROM payments WHERE provider='stripe' AND order_id=? AND return_ref=?").bind(sessionId, ref).first<{project_id: string; version: number; account_id: string | null; status: string; on_record: boolean}>();
    if (!order) return json({error: 'This payment link is not valid.'}, 404);
    // MON-PAY-08: paid is said once it is on the record; a payment that stopped halfway is recorded now.
    let paid = order.status === 'paid' && order.on_record, pending = false;
    if (!paid) {
      const dest = await stripeFor(order.account_id);
      try {
        const session = dest ? await stripeSessionPaid(dest.config, sessionId) : null;
        if (session) paid = (await recordPaidPayment(session, 'stripe_return', {provider: 'stripe', accept: o => o.account_id === order.account_id})).ledger;
        pending = !paid;
      } catch (e) {
        if (!(e instanceof StripeError) && !(e instanceof PaymentRecordError)) throw e;
        pending = true;
      }
    }
    // The client goes back to the current agreement's link when it is approved, else to the paid version's.
    const link = await db().prepare(`SELECT v.token FROM versions v JOIN projects p ON p.id=v.project_id WHERE v.project_id=? AND v.revoked=0 AND (v.version=${IN_FORCE} OR v.version=?) ORDER BY v.version DESC LIMIT 1`).bind(order.project_id, order.version).first<{token: string}>();
    return json({paid, pending, token: link?.token ?? null});
  } catch (e) { return failure(e); }
}
