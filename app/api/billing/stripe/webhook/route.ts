import {json, failure, readText} from '@/lib/server';
import {applyPlanUpdate, stripeBillingWebhookSecret, stripeEventToUpdate, verifyStripeSignature} from '@/lib/billing';
// M13: Stripe Billing webhook (non-INR subscriptions) for ContractLock's own billing.
export async function POST(request: Request) {
  try {
    const secret = stripeBillingWebhookSecret();
    if (!secret) return json({error: 'Billing webhook is not configured (STRIPE_BILLING_WEBHOOK_SECRET).', code: 'billing_disabled'}, 503);
    const raw = await readText(request, 200_000); // H1: bounded read; over the limit → 413
    if (!verifyStripeSignature(raw, request.headers.get('stripe-signature'), secret)) return json({error: 'Invalid signature.'}, 400);
    let event: {id?: string; type?: string}; try { event = JSON.parse(raw); } catch { return json({error: 'Invalid JSON.'}, 400); }
    const update = stripeEventToUpdate(event);
    if (!update || typeof event.id !== 'string') return json({ignored: 'event'});
    const r = await applyPlanUpdate('stripe', event.id.slice(0, 120), String(event.type), update);
    // MON-08: money for a subscription not known yet (its first event is still on the way): the provider sends it again.
    if (!r.applied && r.reason === 'unknown_subscription' && update.payment) return json({error: 'This subscription is not known yet.', code: 'retry_later'}, 503);
    return json(r);
  } catch (e) { return failure(e); }
}
