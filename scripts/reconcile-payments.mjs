// Razorpay reconciliation (daily cron): asks the running app to record any captured payment whose
// webhook was lost and to append ledger entries that are missing (see
// app/api/payments/razorpay/reconcile/route.ts). Needs APP_URL and SCOPEFLOW_CRON_SECRET (the same
// value as the web service). JOB-15: exits 1 when they are not set, since lost payments would then go unnoticed.
const origin = process.env.APP_URL?.trim().replace(/\/$/, '');
const secret = process.env.SCOPEFLOW_CRON_SECRET?.trim();
if (!origin || !secret) { console.error('Set APP_URL and SCOPEFLOW_CRON_SECRET to reconcile payments.'); process.exit(1); }
const response = await fetch(`${origin}/api/payments/razorpay/reconcile`, {method: 'POST', headers: {Authorization: `Bearer ${secret}`}, signal: AbortSignal.timeout(120_000)});
const body = await response.text();
console.log(body.slice(0, 4000));
if (!response.ok) process.exit(1);
