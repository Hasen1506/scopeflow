// Razorpay Checkout in the browser, for every page that takes a payment (the review page and the pay block).

/** Loads Razorpay Checkout once, on demand (CSP allows only checkout.razorpay.com). */
const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let checkoutLoading: Promise<void> | null = null;
/** U3: one script tag per page: a retry reuses the pending load (or the tag already on the page) instead of adding another. */
function loadCheckout() {
  if ((window as unknown as {Razorpay?: unknown}).Razorpay) return Promise.resolve();
  if (checkoutLoading) return checkoutLoading;
  checkoutLoading = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`);
    const s = existing ?? document.createElement('script');
    const fail = () => { checkoutLoading = null; s.remove(); reject(new Error('Razorpay Checkout could not be loaded.')); };
    s.addEventListener('load', () => { if ((window as unknown as {Razorpay?: unknown}).Razorpay) resolve(); else fail(); }, {once: true});
    s.addEventListener('error', fail, {once: true});
    if (!existing) { s.src = CHECKOUT_SRC; s.async = true; document.head.appendChild(s); }
  });
  return checkoutLoading;
}

type RazorpayInstance = {open: () => void; on: (event: string, cb: (r: {error?: {description?: string}}) => void) => void};
export type CheckoutPaid = {razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string};
export type CheckoutOrder = {key_id: string; order_id: string; amount_minor: number; currency: string; name: string; description: string};
/**
 * Opens the widget and resolves once it settles (paid or closed), so the pay button stays busy until then.
 * A declined payment is reported through `failed`; the widget stays open so the client can retry there.
 */
export async function openCheckout(o: CheckoutOrder, on: {paid: (r: CheckoutPaid) => void | Promise<void>; closed: () => void; failed: (reason: string) => void}): Promise<void> {
  await loadCheckout();
  const Razorpay = (window as unknown as {Razorpay: new (options: Record<string, unknown>) => RazorpayInstance}).Razorpay;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (then: () => void | Promise<void>) => { if (settled) return; settled = true; Promise.resolve().then(then).then(resolve, reject); };
    const rzp = new Razorpay({key: o.key_id, order_id: o.order_id, amount: o.amount_minor, currency: o.currency, name: o.name, description: o.description,
      handler: (r: CheckoutPaid) => finish(() => on.paid(r)),
      // U3: closing the widget without paying says so instead of leaving the page silent.
      modal: {ondismiss: () => finish(on.closed)}});
    rzp.on('payment.failed', r => on.failed(r?.error?.description ?? ''));
    rzp.open();
  });
}
