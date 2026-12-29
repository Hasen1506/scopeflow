// Payment links in the owner's "How clients pay you" text (PayPal, Wise, Revolut, Stripe, a bank's own page).
// Pure. Only well-known payment sites become a button on the client's page: a link to anywhere else stays
// plain text, so the page never lends its trust to an unknown address.

export type PayLink = {site: string; url: string};
const SITES: [RegExp, string][] = [
  [/^(?:www\.)?paypal\.me$|^(?:www\.)?paypal\.com$/, 'PayPal'], [/^(?:www\.)?wise\.com$/, 'Wise'], [/^(?:www\.)?revolut\.(?:me|com)$|^checkout\.revolut\.com$/, 'Revolut'],
  [/^buy\.stripe\.com$|^donate\.stripe\.com$|^checkout\.stripe\.com$|^invoice\.stripe\.com$/, 'Stripe'], [/^(?:www\.)?venmo\.com$/, 'Venmo'], [/^cash\.app$/, 'Cash App'],
  [/^razorpay\.me$|^rzp\.io$|^pages\.razorpay\.com$/, 'Razorpay'], [/^(?:www\.)?monzo\.me$|^(?:www\.)?monzo\.com$/, 'Monzo'], [/^square\.link$|^checkout\.square\.site$/, 'Square'],
  [/^(?:link\.)?mercadopago\.com(?:\.[a-z]{2})?$|^mpago\.la$/, 'Mercado Pago'], [/^paystack\.(?:com|shop)$/, 'Paystack'], [/^flutterwave\.com$/, 'Flutterwave'], [/^(?:www\.)?payoneer\.com$|^link\.payoneer\.com$/, 'Payoneer'],
  [/^pay\.gocardless\.com$/, 'GoCardless'], [/^(?:pay\.)?mollie\.com$/, 'Mollie'], [/^tikkie\.me$/, 'Tikkie'], [/^(?:app\.)?swish\.nu$/, 'Swish'], [/^(?:www\.)?bunq\.me$/, 'bunq'], [/^(?:www\.)?lydia-app\.com$/, 'Lydia'],
];
/** Pages of those sites where nobody can be paid: signing in or out, settings, help. */
const NOT_PAY = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/)?(?:(?:web)?apps\/)?(?:log-?(?:out|in)|sign-?(?:out|in|up)|register|settings|account|myaccount|home|help|legal|security)(?:[/.]|$)/i;
/** The payment links written in `text`, at most three, https only and without a user name in the address. */
export function payLinks(text: string | null | undefined): PayLink[] {
  const out: PayLink[] = [];
  for (const m of (text ?? '').matchAll(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"')\]]+/gi)) {
    const at = m.index, raw = m[0].replace(/[.,;:!?]+$/, '');
    if (at > 0 && /[@\w]/.test(text![at - 1])) continue;
    let u: URL;
    try { u = new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw); } catch { continue; }
    if (u.username || u.password || u.port || u.pathname.length < 2 || NOT_PAY.test(u.pathname)) continue;
    u.protocol = 'https:';
    const site = SITES.find(([r]) => r.test(u.hostname.toLowerCase()))?.[1];
    if (site && !out.some(x => x.url === u.href)) out.push({site, url: u.href});
    if (out.length === 3) break;
  }
  return out;
}
/** The link with the amount filled in where the site has a published form for it (PayPal.me). */
export function payLinkFor(link: PayLink, amount: string, currency: string): string {
  const m = /^https:\/\/(?:www\.)?(?:paypal\.me|paypal\.com\/paypalme)\/([\w.-]+)\/?$/i.exec(link.url);
  return m ? `https://paypal.me/${m[1]}/${amount}${currency}` : link.url;
}
