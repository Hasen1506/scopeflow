// Audit of 29 December 2026, the payments area: what only the database and a provider's answers can show. The
// projects are made on the local server; the payment code itself runs in this process, so that Razorpay, Razorpay's
// OAuth and Stripe are the doubles of tests/support/ws-04-doubles.mjs (and one for ContractLock's own billing, below).
// Each test has its own fictional owner. Local-only. The rules themselves are in tests/property/audit-dec29-payments.test.mjs.
import './support/ts-resolve.mjs';
import {test, after, before} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {signIn, ack, localSql} from './support/local.mjs';
import {startDoubles} from './support/ws-04-doubles.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const D = await startDoubles(), PARTNER_HOOK = 'partner-webhook-secret', OPERATOR_HOOK = 'operator-webhook-secret';
Object.assign(process.env, {RAZORPAY_API_URL: D.base + '/razorpay', RAZORPAY_OAUTH_URL: D.base + '/oauth', STRIPE_API_URL: D.base + '/stripe', RAZORPAY_WEBHOOK_SECRET: OPERATOR_HOOK,
  RAZORPAY_PARTNER_CLIENT_ID: 'partner_client_test', RAZORPAY_PARTNER_CLIENT_SECRET: 'partner_secret_test', RAZORPAY_PARTNER_WEBHOOK_SECRET: PARTNER_HOOK});

// ContractLock's own subscriptions: a stand-in Razorpay and Stripe Billing.
const billing = {asked: [], sessions: new Map(), idem: new Map()};
const billingServer = createServer((req, res) => {
  req.resume(); req.on('end', () => {
    const url = req.url, send = (status, data) => res.writeHead(status, {'Content-Type': 'application/json'}).end(JSON.stringify(data));
    billing.asked.push(`${req.method} ${url}`);
    let m;
    if (req.method === 'POST' && url === '/v1/checkout/sessions') {
      const key = req.headers['idempotency-key'];
      if (!key || !billing.idem.has(key)) { const id = 'cs_test_' + randomUUID().slice(0, 8); billing.sessions.set(id, {id, url: 'https://checkout.stripe.test/' + id, status: 'open', subscription: null}); if (key) billing.idem.set(key, id); else return send(200, billing.sessions.get(id)); }
      return send(200, billing.sessions.get(billing.idem.get(key)));
    }
    if (req.method === 'POST' && (m = url.match(/^\/v1\/checkout\/sessions\/(\w+)\/expire$/))) { const s = billing.sessions.get(m[1]); if (s?.status !== 'open') return send(400, {error: {message: 'Only open sessions can be expired'}}); s.status = 'expired'; return send(200, s); }
    if (req.method === 'GET' && (m = url.match(/^\/v1\/checkout\/sessions\/(\w+)$/))) return send(200, billing.sessions.get(m[1]));
    return send(200, {});
  });
});
await new Promise(r => billingServer.listen(0, '127.0.0.1', r));
const billingApi = `http://127.0.0.1:${billingServer.address().port}`;
Object.assign(process.env, {RAZORPAY_BILLING_KEY_ID: 'rzp_test_fixture', RAZORPAY_BILLING_KEY_SECRET: 'fixture', RAZORPAY_BILLING_API_URL: billingApi, STRIPE_BILLING_SECRET_KEY: 'sk_test_fixture', STRIPE_BILLING_API_URL: billingApi, STRIPE_BILLING_PRICE_PRO_MONTH: 'price_1'});

const {getPool} = await import('../db/connection.mjs');
const {asInternal} = await import('../lib/server.ts');
const accounts = await import('../lib/payment-accounts-server.ts');
const record = await import('../lib/payment-record.ts');
const checkout = await import('../lib/checkout-server.ts');
const {reconcilePayments} = await import('../lib/jobs/reconcile.ts');
const {closeAccountQuery} = await import('../lib/retention-sql.ts');
const {db} = await import('../lib/server.ts');
const B = await import('../lib/billing.ts');
const route = async path => import(`../app/api/${path}/route.ts`);
const [accountHook, platformHook, refunds, disconnect, claimed, connectAccount, stripeReturn, stripeBillingHook, clientClaim] = await Promise.all(['payments/razorpay/webhook/[account]', 'payments/razorpay/webhook', 'scopes/[id]/refunds', 'payment-accounts/[id]', 'payments/claims/[id]', 'payment-accounts', 'payments/stripe/return', 'billing/stripe/webhook', 'review/[token]/payment-claim'].map(route));
const made = [];
// Nothing of these tests is left for the running server's own jobs to look up: it has no doubles for the providers.
after(async () => {
  const mine = `project_id IN (${made.map(id => `'${id}'`).join(',')})`;
  localSql(`UPDATE scopeflow.payments SET checked='2099-01-01T00:00:00.000Z' WHERE ${mine}; UPDATE scopeflow.refunds_pending SET status='failed' WHERE status='pending' AND ${mine}`);
  await D.close(); billingServer.close(); await getPool().end();
});
before(() => localSql('DELETE FROM rate_limits'));

const quote = s => "'" + String(s).replaceAll("'", "''") + "'";
const rows = command => localSql(command)[0].results;
const id8 = () => randomUUID().replaceAll('-', '').slice(0, 14);
async function http(path, {method = 'GET', cookie, body} = {}) {
  const r = await fetch(base + path, {method, headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body === undefined ? {} : {'Content-Type': 'application/json'})}, body: body === undefined ? undefined : JSON.stringify(body)});
  return {status: r.status, data: await r.json()};
}
/** A route handler run in this process, as the owner when `user` is given. */
async function run(handler, path, {params = {}, body, raw, headers = {}, user, method = 'POST'} = {}) {
  const request = new Request(base + path, {method, headers, ...(method === 'GET' || method === 'DELETE' ? {} : {body: raw ?? JSON.stringify(body)})});
  const r = await handler(user ? asInternal(request, {user, via: 'session', scopes: ['scopes:read', 'scopes:write']}) : request, {params: Promise.resolve(params)});
  return {status: r.status, data: await r.json()};
}
const ok = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const HOOK = 'account-webhook-secret', KEY_SECRET = 'account-key-secret';

async function project(over = {}, {approved = true, cookie} = {}) {
  localSql('DELETE FROM rate_limits');
  cookie ??= await signIn(base, `audit-pay-${randomUUID()}@example.test`);
  const content = {title: 'TEST audit payments ' + id8(), client: 'TEST Client', deliverables: 'Logo design', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', deposit_pct: 100, ...over};
  const {project_id: id, token} = ok(await http('/api/scopes', {method: 'POST', cookie, body: content}), 201).scope;
  made.push(id);
  const x = {cookie, id, token, owner: rows(`SELECT owner FROM projects WHERE id=${quote(id)}`)[0].owner};
  x.approve = async (t = token, version = 1) => ok(await http('/api/review/' + t, {method: 'POST', body: await ack(base, t, {decision: 'approved', signer: 'Meera', comment: '', version})}), 200);
  if (approved) await x.approve();
  x.newVersion = async more => { const v = ok(await http('/api/scopes/' + id, {method: 'POST', cookie, body: {content: {...content, ...more}, expected_version: 1, supersede_agreement: true}}), 201); await x.approve(v.scope.token, 2); return v.scope.token; };
  x.entries = kind => rows(`SELECT seq,ref,payload FROM ledger_entries WHERE project_id=${quote(id)} AND kind=${quote(kind)} ORDER BY seq`).map(r => ({seq: r.seq, ref: r.ref, ...JSON.parse(r.payload)}));
  x.alerts = kind => rows(`SELECT kind,dedupe,detail FROM scopeflow.payment_alerts WHERE project_id=${quote(id)} AND kind=${quote(kind)} ORDER BY created`).map(r => ({dedupe: r.dedupe, ...JSON.parse(r.detail)}));
  return x;
}
const razorpayKeys = owner => accounts.saveAccount(owner, 'razorpay_keys', {key_id: 'rzp_test_' + id8(), mode: 'test', has_webhook_secret: true}, {key_secret: KEY_SECRET, webhook_secret: HOOK});
const oauth = (owner, rzp, over = {}) => accounts.saveAccount(owner, 'razorpay_oauth', {razorpay_account_id: rzp, public_token: 'rzp_test_oauth_X', token_expires: new Date(Date.now() + 86400_000).toISOString(), mode: 'test', has_webhook_secret: true, ...over}, {access_token: 'oauth-access-1', refresh_token: 'oauth-refresh-1'});
const stripeKeys = owner => accounts.saveAccount(owner, 'stripe_keys', {key_hint: 'x', mode: 'test', currencies: [], has_webhook_secret: true}, {secret_key: 'sk_test_' + id8(), webhook_secret: 'whsec_' + id8()});
async function pay(x) { const r = await checkout.startCheckout(new Request(base + '/x'), x.token, {purpose: 'deposit'}); return {status: r.status, data: await r.json()}; }
const captured = (p, extra = {}) => ({event: 'payment.captured', ...extra, payload: {payment: {entity: {id: p.id, order_id: p.order_id, amount: p.amount, currency: p.currency, status: 'captured'}}}});
function hook(handler, path, payload, secret, params = {}, eventId = 'evt_' + id8()) {
  const raw = JSON.stringify(payload);
  return run(handler, path, {raw, params, headers: {'x-razorpay-signature': createHmac('sha256', secret).update(raw).digest('hex'), 'x-razorpay-event-id': eventId}});
}
const toAccount = (account, p) => hook(accountHook.POST, '/api/payments/razorpay/webhook/' + account, captured(p), HOOK, {account});
const order = (x, account, over = {}) => { const o = {order_id: 'order_' + id8(), amount: 100000, currency: 'INR', provider: 'razorpay', purpose: 'deposit', ...over};
  localSql(`INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,created,purpose,account_id) VALUES ('${randomUUID()}',${quote(x.id)},1,${quote(o.provider)},${quote(o.order_id)},${o.amount},${quote(o.currency)},'created',${quote(new Date().toISOString())},${quote(o.purpose)},${account ? quote(account) : 'NULL'})`);
  D.rz.orders.set(o.order_id, {id: o.order_id, amount: o.amount, currency: o.currency}); return o; };
const event = (x, account, o, over = {}) => { const e = {id: randomUUID(), attempts: 0, payload: JSON.stringify({type: 'payment.captured', paid: {event_id: null, order_id: o.order_id, payment_id: 'pay_' + id8(), amount_minor: o.amount, currency: o.currency}}), ...over};
  localSql(`INSERT INTO scopeflow.payment_events (id,provider,event_id,account_id,payload,received,attempts) VALUES (${quote(e.id)},'razorpay',${quote('evt_' + id8())},${account ? quote(account) : 'NULL'},${quote(e.payload)},${quote(new Date().toISOString())},${e.attempts})`); return e; };
const stored = e => rows(`SELECT (processed_at IS NOT NULL) AS done,attempts,last_error FROM scopeflow.payment_events WHERE id=${quote(e.id)}`)[0];
const close = async x => { const now = new Date(), [sql, params] = closeAccountQuery(x.owner, now.toISOString(), new Date(now.getTime() + 8 * 365 * 86400_000).toISOString()); await db().prepare(sql).bind(...params).first(); };

// ---- MON-PAY-01 ---------------------------------------------------------------------------------------------
test('MON-PAY-01: a second payment on the same order is recorded, flagged as a duplicate and can be refunded', async () => {
  const x = await project(), a = await razorpayKeys(x.owner), o = ok(await pay(x), 200);
  const first = D.capture(o.order_id), second = D.capture(o.order_id);
  assert.equal(ok(await toAccount(a.id, first), 200).recorded, true);
  assert.deepEqual(ok(await toAccount(a.id, second), 200), {recorded: true, ledger: true, seq: x.entries('payment')[1].seq, outcome: 'excess', excess_minor: 100000});
  // The same two again, as `order.paid` or a retry: nothing new.
  for (const p of [first, second]) assert.equal(ok(await toAccount(a.id, p), 200).duplicate, true);
  assert.deepEqual(x.entries('payment').map(e => [e.payment_id, e.amount]), [[first.id, 1000], [second.id, 1000]]);
  assert.deepEqual(x.entries('excess_payment').map(e => [e.payment_id, e.amount_minor, e.reason]), [[second.id, 100000, 'duplicate']]);
  const [alert] = x.alerts('excess_payment');
  assert.equal(alert.reason, 'duplicate');
  const back = await run(refunds.POST, alert.refund.path, {user: x.owner, params: {id: x.id}, body: alert.refund.body});
  ok(back, 201);
  assert.equal([...D.rz.refunds.values()].filter(r => r.payment_id === second.id).length, 1);
});
test('MON-PAY-01: two payments of one order at the same moment, or found later by the reconcile job, are both on the record', async () => {
  const x = await project(), a = await razorpayKeys(x.owner), o = ok(await pay(x), 200), both = [D.capture(o.order_id), D.capture(o.order_id)];
  await Promise.all(both.map(p => toAccount(a.id, p)));
  await record.drainInbox();
  assert.deepEqual(x.entries('payment').map(e => e.payment_id).sort(), both.map(p => p.id).sort());
  const y = await project(); await razorpayKeys(y.owner);
  const late = ok(await pay(y), 200); D.capture(late.order_id); D.capture(late.order_id);
  localSql("DELETE FROM scopeflow.payment_cursors WHERE name='reconcile:orders'");
  await reconcilePayments();
  assert.equal(y.entries('payment').length, 2);
  assert.equal(y.entries('excess_payment').length, 1);
});

// ---- MON-PAY-02 ---------------------------------------------------------------------------------------------
test('MON-PAY-02: a payment that arrives after the account closed is said once and not retried for ever', async () => {
  const x = await project(), o = order(x, null), waiting = event(x, null, o);
  await close(x);
  const p = {event_id: null, order_id: o.order_id, payment_id: JSON.parse(waiting.payload).paid.payment_id, amount_minor: o.amount, currency: 'INR'};
  assert.deepEqual(await record.recordPaidPayment(p, 'razorpay_webhook'), {recorded: true, ledger: false, ignored: 'account_closed'});
  await record.drainInbox(1000);
  assert.equal(stored(waiting).done, true);
  await reconcilePayments();
  assert.deepEqual(x.alerts('payment_unrecorded').map(a => [a.reason, a.payment_id]), [['account_closed', p.payment_id]]);
  assert.equal(x.entries('payment').length, 0, 'the record of a closed account is read-only');
});
test('MON-PAY-02: nobody can start to pay on a closed account, and open Stripe checkouts end with it', async () => {
  const x = await project({currency: 'EUR'}); await stripeKeys(x.owner);
  const session = ok(await pay(x), 200).url.split('/').pop();
  await checkout.endOpenCheckouts(x.owner);
  assert.equal(D.st.sessions.get(session).status, 'expired');
  await close(x);
  const r = await pay(x);
  assert.deepEqual([r.status, r.data.code], [409, 'account_closed']);
});
const plan = owner => rows(`SELECT plan,status,provider_subscription,period_end FROM scopeflow.accounts_plans WHERE owner=${quote(owner)}`)[0];
const bills = owner => rows(`SELECT number,amount_minor::int AS amount FROM scopeflow.billing_invoices WHERE owner=${quote(owner)}`);
const said = (owner, subscription, over = {}) => ({owner, subscription, customer: null, plan: 'pro', interval: 'month', status: 'active', period_end: new Date(Date.now() + 30 * 86400_000).toISOString(), ...over});
const money = (amount_minor = 29900) => ({payment: {id: 'pay_' + id8(), amount_minor, currency: 'INR', period_start: null, period_end: null}});
const apply = (kind, u, eventId = randomUUID(), provider = 'razorpay') => B.applyPlanUpdate(provider, eventId, kind, u);
test('MON-PAY-02: a late billing event does not give a closed account a plan again; its subscription is ended', async () => {
  const x = await project(), sub = 'sub_closed' + id8();
  await apply('subscription.activated', said(x.owner, sub));
  await close(x);
  billing.asked = [];
  assert.equal((await apply('subscription.charged', said(x.owner, sub, money()))).reason, 'superseded');
  assert.equal((await apply('subscription.cancelled', said(x.owner, 'sub_other' + id8(), {status: 'cancelled'}))).reason, 'account_closed');
  assert.equal(plan(x.owner), undefined);
  assert.equal(bills(x.owner).length, 1, 'money that was taken has its invoice');
  assert.equal(billing.asked.filter(a => a.includes(`/subscriptions/${sub}/cancel`)).length, 1);
  assert.equal(rows(`SELECT COUNT(*)::int AS n FROM scopeflow.audit_events WHERE owner=${quote(x.owner)}`)[0].n, 0, 'nothing new is kept about them');
});
test('MON-PAY-02: closing an account ends a Stripe checkout in progress, and a subscription it was just paid for', async () => {
  const owner = 'fixture-' + randomUUID(), started = await B.startCheckout(owner, 'pro', 'month', 'USD', base), session = started.subscription.slice(3);
  assert.equal(await B.cancelSubscription(owner), true);
  assert.equal(billing.sessions.get(session).status, 'expired');
  Object.assign(billing.sessions.get(session), {status: 'complete', subscription: 'sub_paid'});
  billing.asked = [];
  assert.equal(await B.cancelSubscription(owner), true);
  assert.ok(billing.asked.some(a => a.startsWith('DELETE /v1/subscriptions/sub_paid')), billing.asked.join('\n'));
});

// ---- MON-PAY-04, 07 -----------------------------------------------------------------------------------------
test('MON-PAY-04: billing events that arrive out of order leave the plan as the provider last had it', async () => {
  const owner = 'fixture-' + randomUUID(), sub = 'sub_o' + id8(), at = s => new Date(Date.now() + s * 1000).toISOString();
  await apply('subscription.charged', said(owner, sub, {at: at(-100), ...money()}));
  await apply('subscription.cancelled', said(owner, sub, {status: 'cancelled', at: at(-10)}));
  await apply('subscription.activated', said(owner, sub, {at: at(-101)}));
  assert.equal(plan(owner).status, 'cancelled');
  // Another plan was bought and ended too; news of the first one does not take the account back to it.
  const next = 'sub_n' + id8();
  await apply('subscription.activated', said(owner, next, {plan: 'agency', at: at(-5)}));
  await apply('subscription.cancelled', said(owner, next, {plan: 'agency', status: 'cancelled', at: at(-4)}));
  await apply('subscription.activated', said(owner, sub, {at: at(-101)}));
  assert.deepEqual([plan(owner).status, plan(owner).provider_subscription], ['cancelled', next]);
});
test('MON-PAY-07: an event whose invoice fails is not applied at all, so its retry makes the invoice', async () => {
  const owner = 'fixture-' + randomUUID(), sub = 'sub_i' + id8(), id = randomUUID(), good = said(owner, sub, money());
  await assert.rejects(apply('subscription.charged', {...good, payment: {...good.payment, amount_minor: 0}}, id));
  assert.equal(plan(owner), undefined);
  const again = await apply('subscription.charged', good, id);
  assert.match(again.invoice, /^SF-\d{4}-\d{5}$/);
  assert.equal((await apply('subscription.charged', good, id)).reason, 'duplicate');
  assert.equal(bills(owner).length, 1);
});
test('MON-PAY-07: many payments at once each get their own invoice number', async () => {
  const owners = Array.from({length: 12}, () => 'fixture-' + randomUUID());
  const got = await Promise.all(owners.map(o => apply('subscription.charged', said(o, 'sub_p' + id8(), money()))));
  assert.equal(new Set(got.map(r => r.invoice)).size, 12); assert.ok(got.every(r => r.invoice));
});

// ---- MON-PAY-05 ---------------------------------------------------------------------------------------------
async function claim(x, over = {}) {
  localSql('DELETE FROM rate_limits');
  return ok(await run(clientClaim.POST, `/api/review/${x.token}/payment-claim`, {params: {token: x.token}, body: {purpose: 'deposit', amount_minor: 100000, method: 'upi', utr: String(Math.floor(1e11 + Math.random() * 8e11)), ...over}}), 201).claim.id;
}
const decide = (x, id, action) => run(claimed.POST, '/api/payments/claims/' + id, {user: x.owner, params: {id}, body: {action}});
const claimRow = id => rows(`SELECT status,ledger_seq FROM scopeflow.payment_claims WHERE id=${quote(id)}`)[0];
test('MON-PAY-05: a claim made before the agreement changed its currency is not counted in the new one', async () => {
  const x = await project(), id = await claim(x);
  const token = await x.newVersion({currency: 'USD', fee: 1000});
  ok(await decide(x, id, 'confirm'), 201);
  assert.equal(x.entries('payment_received').length, 0);
  assert.deepEqual(x.entries('payment_claim_confirmed').map(e => [e.claim_id, e.amount_minor, e.currency]), [[id, 100000, 'INR']]);
  assert.equal(ok(await http(`/api/review/${token}/payments`), 200).money.received_minor, 0);
});
test('MON-PAY-05: a claim is confirmed or rejected, never both', async () => {
  const x = await project({fee: 100000});
  for (let i = 0; i < 4; i++) {
    const id = await claim(x);
    const [yes, no] = await Promise.all(i % 2 ? [decide(x, id, 'confirm'), decide(x, id, 'reject')] : [decide(x, id, 'reject'), decide(x, id, 'confirm')].reverse());
    const kept = x.entries('payment_received').some(e => e.ref === 'claim:' + id), row = claimRow(id);
    assert.deepEqual([row.status, row.ledger_seq !== null], kept ? ['confirmed', true] : ['rejected', false], JSON.stringify([yes, no]));
    assert.equal([yes, no].filter(r => r.status < 300).length, 1, JSON.stringify([yes, no]));
  }
  // The server stopped after the entry and before the claim was marked: it can no longer be rejected.
  const id = await claim(x);
  ok(await decide(x, id, 'confirm'), 201);
  localSql(`ALTER TABLE scopeflow.payment_claims DISABLE TRIGGER USER; UPDATE scopeflow.payment_claims SET status='pending',ledger_seq=NULL,confirming=NULL WHERE id=${quote(id)}; ALTER TABLE scopeflow.payment_claims ENABLE TRIGGER USER`);
  const no = await decide(x, id, 'reject');
  assert.deepEqual([no.status, no.data.code], [409, 'claim_confirmed']);
  ok(await decide(x, id, 'confirm'), 201);
  assert.equal(x.entries('payment_received').filter(e => e.ref === 'claim:' + id).length, 1);
});
test('MON-PAY-05: a confirmation that asks a question lets go of the claim', async () => {
  const x = await project({fee: 100000}), utr = '612345678901', id = await claim(x, {utr});
  ok(await http(`/api/scopes/${x.id}/ledger`, {method: 'POST', cookie: x.cookie, body: {kind: 'payment_received', baseline_version: 1, payload: {amount: 1000, method: 'upi', received: new Date().toISOString().slice(0, 10), reference: utr}}}), 201);
  assert.equal((await decide(x, id, 'confirm')).data.code, 'duplicate_reference');
  assert.equal(ok(await decide(x, id, 'reject'), 200).status, 'rejected');
});

// ---- MON-PAY-06, 08 -----------------------------------------------------------------------------------------
test('MON-PAY-06: a payment in another currency keeps its currency when the reconcile job repairs it', async () => {
  const x = await project({}, {approved: false}), o = order(x, null);
  await assert.rejects(record.recordPaidPayment({event_id: null, order_id: o.order_id, payment_id: 'pay_' + id8(), amount_minor: 1500, currency: 'USD'}, 'razorpay_webhook'), record.PaymentRecordError);
  await x.approve();
  await reconcilePayments();
  assert.deepEqual(x.entries('payment').map(e => [e.amount, e.currency]), [[15, 'USD']]);
  assert.equal(x.entries('excess_payment')[0].currency, 'USD');
});
test('MON-PAY-06: a payment for an agreement that changed its currency since is flagged, not applied', async () => {
  const x = await project(), o = order(x, null);
  await x.newVersion({currency: 'USD', fee: 1000});
  const r = await record.recordPaidPayment({event_id: null, order_id: o.order_id, payment_id: 'pay_' + id8(), amount_minor: 100000, currency: 'INR'}, 'razorpay_webhook');
  assert.deepEqual([r.outcome, r.excess_minor], ['excess', 100000]);
  assert.match(x.entries('excess_payment')[0].note, /agreement is in USD/);
});
const blockLedger = async (x, work) => {
  const name = 'test_block_' + id8();
  localSql(`CREATE FUNCTION scopeflow.${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.project_id=${quote(x.id)} THEN RAISE EXCEPTION 'test: no room'; END IF; RETURN NEW; END $$; CREATE TRIGGER ${name} BEFORE INSERT ON scopeflow.ledger_entries FOR EACH ROW EXECUTE FUNCTION scopeflow.${name}()`);
  try { return await work(); } finally { localSql(`DROP TRIGGER ${name} ON scopeflow.ledger_entries; DROP FUNCTION scopeflow.${name}()`); }
};
test('MON-PAY-08: a stop halfway loses neither the excess nor the short payment alert', async () => {
  for (const [amount, kind, outcome] of [[150000, 'excess_payment', 'excess'], [60000, 'short_payment', 'short']]) {
    const x = await project(), o = order(x, null), paid = {event_id: null, order_id: o.order_id, payment_id: 'pay_' + id8(), amount_minor: amount, currency: 'INR'};
    await blockLedger(x, () => assert.rejects(record.recordPaidPayment(paid, 'razorpay_webhook')));
    assert.equal(rows(`SELECT outcome FROM scopeflow.payments WHERE order_id=${quote(o.order_id)}`)[0].outcome, outcome, 'known before the entry is written');
    await record.recordPaidPayment(paid, 'razorpay_webhook');
    // The server stopped after the entry, before the alert.
    localSql(`DELETE FROM scopeflow.payment_alerts WHERE project_id=${quote(x.id)}`);
    await reconcilePayments();
    assert.equal(x.alerts(kind).length, 1, kind);
    assert.equal(x.entries('payment').length, 1);
  }
});
test('MON-PAY-08: the page a client returns to does not call a payment recorded before it is, and records it', async () => {
  const x = await project({currency: 'EUR'}); await stripeKeys(x.owner);
  const session = ok(await pay(x), 200).url.split('/').pop(), s = D.st.sessions.get(session), ref = new URL(s.success_url.replace('{', '').replace('}', '')).searchParams.get('ref');
  D.payStripe(session);
  const back = () => run(stripeReturn.GET, `/api/payments/stripe/return?session_id=${session}&ref=${ref}`, {method: 'GET'});
  await blockLedger(x, async () => { for (let i = 0; i < 2; i++) { const r = ok(await back(), 200); assert.deepEqual([r.paid, r.pending], [false, true]); } });
  assert.equal(ok(await back(), 200).paid, true);
  assert.equal(x.entries('payment').length, 1);
});

// ---- MON-PAY-09, 12 -----------------------------------------------------------------------------------------
test('MON-PAY-09: one Razorpay account connected twice, or by two people, records the payments of both', async () => {
  const rzp = 'acc_' + id8(), x = await project(), y = await project(), old = await oauth(x.owner, rzp), second = await oauth(y.owner, rzp);
  await oauth(x.owner, rzp); // connected again: a new row, while an order of the old one is still open
  for (const [p, account] of [[x, old], [y, second]]) {
    const o = order(p, account.id), r = await hook(platformHook.POST, '/api/payments/razorpay/webhook', captured({id: 'pay_' + id8(), ...o}, {account_id: rzp}), PARTNER_HOOK);
    assert.equal(ok(r, 200).recorded, true, JSON.stringify(r.data));
  }
  const waiting = event(x, second.id, order(x, old.id));
  await record.drainInbox(1000);
  assert.equal(stored(waiting).done, true); assert.equal(x.entries('payment').length, 2, 'also when its stored event is processed later');
  // An account of its own stays closed to it.
  const z = await project(), other = await oauth(z.owner, 'acc_' + id8()), o = order(z, other.id);
  assert.deepEqual(ok(await hook(platformHook.POST, '/api/payments/razorpay/webhook', captured({id: 'pay_' + id8(), ...o}, {account_id: rzp}), PARTNER_HOOK), 200), {ignored: 'account_mismatch'});
});
test('MON-PAY-09: one secret for both platform webhooks still records connected accounts and the operator’s own orders', async () => {
  const rzp = 'acc_' + id8(), x = await project(), a = await oauth(x.owner, rzp), y = await project();
  process.env.RAZORPAY_WEBHOOK_SECRET = PARTNER_HOOK;
  try {
    for (const [p, account, extra] of [[x, a.id, {account_id: rzp}], [y, null, {account_id: 'acc_operator1'}]]) {
      const r = await hook(platformHook.POST, '/api/payments/razorpay/webhook', captured({id: 'pay_' + id8(), ...order(p, account)}, extra), PARTNER_HOOK);
      assert.equal(ok(r, 200).recorded, true, JSON.stringify(r.data));
    }
  } finally { process.env.RAZORPAY_WEBHOOK_SECRET = OPERATOR_HOOK; }
});
test('MON-PAY-12: an operator event processed again from the inbox cannot record a freelancer’s order', async () => {
  const x = await project(), a = await razorpayKeys(x.owner), waiting = event(x, null, order(x, a.id));
  await record.drainInbox(1000);
  assert.equal(stored(waiting).done, true);
  assert.equal(x.entries('payment').length, 0);
});

// ---- MON-PAY-10, 11 -----------------------------------------------------------------------------------------
test('MON-PAY-10: a refund the provider answered with "conflict" or "timed out" keeps its reservation until it is known', async () => {
  const x = await project(), a = await razorpayKeys(x.owner), p = D.capture(ok(await pay(x), 200).order_id);
  const seq = ok(await toAccount(a.id, p), 200).seq, api = process.env.RAZORPAY_API_URL;
  const ask = (amount, request_id = 'req_' + id8()) => run(refunds.POST, `/api/scopes/${x.id}/refunds`, {user: x.owner, params: {id: x.id}, body: {payment_seq: seq, amount, request_id}});
  for (const status of [409, 408]) {
    const unclear = createServer((_req, res) => res.writeHead(status, {'Content-Type': 'application/json'}).end('{"error":{"description":"Another request with this key is in progress"}}'));
    await new Promise(r => unclear.listen(0, '127.0.0.1', r));
    process.env.RAZORPAY_API_URL = `http://127.0.0.1:${unclear.address().port}`;
    try { const r = await ask(400); assert.deepEqual([r.status, r.data.pending], [502, true]); }
    finally { process.env.RAZORPAY_API_URL = api; unclear.close(); }
  }
  assert.deepEqual(rows(`SELECT status FROM scopeflow.refunds_pending WHERE project_id=${quote(x.id)}`).map(r => r.status), ['pending', 'pending']);
  assert.equal((await ask(400)).data.code, 'refund_exceeds_paid', 'the same money is not refunded again meanwhile');
  // A clear refusal still lets go.
  D.rz.payments.delete(p.id);
  assert.equal((await ask(200)).data.pending, undefined);
  assert.equal(rows(`SELECT COUNT(*)::int AS n FROM scopeflow.refunds_pending WHERE project_id=${quote(x.id)} AND status='failed'`)[0].n, 1);
});
test('MON-PAY-11: two clicks at once lead to one order', async () => {
  const x = await project(); await razorpayKeys(x.owner);
  const both = await Promise.all([pay(x), pay(x), pay(x)]);
  assert.equal(new Set(both.map(r => ok(r, 200).order_id)).size, 1, JSON.stringify(both.map(r => r.data.order_id)));
  assert.equal(rows(`SELECT COUNT(*)::int AS n FROM scopeflow.payments WHERE project_id=${quote(x.id)} AND superseded_at IS NULL`)[0].n, 1);
});
test('MON-PAY-11: a refresh token is used once, however many requests need a new access token', async () => {
  const x = await project(), a = await oauth(x.owner, 'acc_' + id8(), {token_expires: new Date(Date.now() - 1000).toISOString()}), before = D.count('oauth', 'POST', /^\/token$/);
  const got = await Promise.all(Array.from({length: 5}, () => accounts.razorpayFor(a.id)));
  assert.deepEqual([...new Set(got.map(d => d.credential.accessToken))], ['oauth-access-2']);
  assert.equal(D.count('oauth', 'POST', /^\/token$/) - before, 1);
});
test('MON-PAY-11: disconnecting Razorpay keeps what a refund of an earlier payment needs', async () => {
  const revoked = () => D.count('oauth', 'POST', /^\/revoke$/), before = revoked();
  const x = await project(), used = await oauth(x.owner, 'acc_' + id8()), o = order(x, used.id), p = D.capture(o.order_id);
  const {seq} = await record.recordPaidPayment({event_id: null, order_id: o.order_id, payment_id: p.id, amount_minor: 100000, currency: 'INR'}, 'razorpay_webhook');
  const drop = (owner, id) => run(disconnect.DELETE, '/api/payment-accounts/' + id, {method: 'DELETE', user: owner, params: {id}});
  assert.equal(ok(await drop(x.owner, used.id), 200).disconnected, true);
  assert.equal(revoked(), before);
  ok(await run(refunds.POST, `/api/scopes/${x.id}/refunds`, {user: x.owner, params: {id: x.id}, body: {payment_seq: seq, amount: 10, request_id: 'req_' + id8()}}), 201);
  const y = await project(), unused = await oauth(y.owner, 'acc_' + id8());
  ok(await drop(y.owner, unused.id), 200);
  assert.equal(revoked(), before + 1, 'one that never took an order is revoked at once');
});

// ---- JOB-16 -------------------------------------------------------------------------------------------------
test('JOB-16: a stored payment is never given up: after twenty tries people are told, and it is still tried', async () => {
  const x = await project({}, {approved: false}), waiting = event(x, null, order(x, null), {attempts: 19});
  const broken = event(x, null, {order_id: 'none', amount: 1, currency: 'INR'}, {payload: 'not json'});
  try {
    await record.drainInbox(1000);
    assert.deepEqual([stored(waiting).done, stored(waiting).attempts], [false, 20]);
    assert.ok(x.alerts('payment_unrecorded').some(a => a.dedupe === 'stuck:' + waiting.id && /Tried 20 times/.test(a.note)));
    const admin = {headers: {Authorization: 'Bearer ' + (process.env.SCOPEFLOW_ADMIN_TOKEN || process.env.SCOPEFLOW_CRON_SECRET)}};
    const {checks} = await (await fetch(base + '/api/readiness', admin)).json();
    assert.equal(checks.payments.status, 'warn'); assert.match(checks.payments.warnings.join(' '), /could not be recorded after 20 tries/);
    await x.approve();
    localSql(`UPDATE scopeflow.payment_events SET attempts=25 WHERE id=${quote(waiting.id)}`);
    await record.drainInbox(1000);
    assert.equal(stored(waiting).done, true); assert.equal(x.entries('payment').length, 1);
    assert.equal(stored(broken).done, false); assert.ok(stored(broken).attempts >= 2, 'a damaged event does not stop the others');
  } finally { localSql(`UPDATE scopeflow.payment_events SET processed_at='2026-12-29T00:00:00.000Z' WHERE id IN (${quote(waiting.id)},${quote(broken.id)}) AND processed_at IS NULL`); }
});

// ---- MON-PAY-13, 17 -----------------------------------------------------------------------------------------
test('MON-PAY-13: Payments and Settings accept the same UPI IDs', async () => {
  const x = await project(), save = vpa => run(connectAccount.POST, '/api/payment-accounts', {user: x.owner, body: {kind: 'upi', vpa, payee_name: 'Asha Design'}});
  assert.equal((await save('asha@bank1')).status, 400);
  ok(await save('.asha@okaxis'), 201);
  const {profile} = ok(await http('/api/profile', {cookie: x.cookie}), 200);
  assert.equal(profile.upi_vpa, '.asha@okaxis');
  ok(await http('/api/profile', {method: 'PUT', cookie: x.cookie, body: {...profile, business_name: 'TEST Studio ' + 'a'.repeat(30) + '😀😀😀😀😀😀😀😀😀😀'}}), 200);
  const target = ok(await http(`/api/review/${x.token}/payments`), 200).targets[0];
  assert.match(target.upi_uri, /^upi:\/\/pay\?pa=\.asha@okaxis&/);
});
test('MON-PAY-17: an account’s own webhook address is only for accounts connected with keys', async () => {
  const x = await project(), a = await oauth(x.owner, 'acc_' + id8()), o = order(x, a.id);
  assert.equal((await hook(accountHook.POST, '/api/payments/razorpay/webhook/' + a.id, captured({id: 'pay_' + id8(), ...o}), PARTNER_HOOK, {account: a.id})).status, 404);
  assert.equal(x.entries('payment').length, 0);
});
test('MON-PAY-17: the owner is told which invoice a client says they paid', async () => {
  const x = await project({deposit_pct: 0});
  const {profile} = ok(await http('/api/profile', {cookie: x.cookie}), 200);
  ok(await http('/api/profile', {method: 'PUT', cookie: x.cookie, body: {...profile, business_name: 'TEST Studio', business_address: 'Chennai', invoice_prefix: 'PAY-'}}), 200);
  const {invoice} = ok(await http(`/api/scopes/${x.id}/invoices`, {method: 'POST', cookie: x.cookie, body: {amount: 500}}), 201);
  await claim(x, {purpose: 'invoice', invoice_seq: invoice.seq, amount_minor: 50000});
  const [mail] = rows(`SELECT body_text FROM scopeflow.mail_outbox WHERE project_id=${quote(x.id)} AND event='payment_claim'`);
  assert.ok(mail.body_text.includes('invoice ' + invoice.number), mail.body_text);
});
test('MON-PAY-17: buying a plan twice in a row opens one Stripe checkout, and no answer is a plain refusal', async () => {
  const owner = 'fixture-' + randomUUID(), before = billing.sessions.size, buy = () => B.startCheckout(owner, 'pro', 'month', 'USD', base);
  const now = Date.now; Date.now = () => 1798535400000; // one ten-minute window
  try { assert.equal((await buy()).url, (await buy()).url); } finally { Date.now = now; }
  assert.equal(billing.sessions.size - before, 1);
  process.env.STRIPE_BILLING_API_URL = 'http://127.0.0.1:9';
  try { await assert.rejects(buy(), {name: 'Error', code: 'provider_error', status: 502}); } finally { process.env.STRIPE_BILLING_API_URL = billingApi; }
});
test('MON-PAY-17b: an account in India buys a plan in rupees, with GST; one abroad may still pay in dollars', async () => {
  const x = await project({deposit_pct: 0}), {profile} = ok(await http('/api/profile', {cookie: x.cookie}), 200), before = billing.sessions.size;
  ok(await http('/api/profile', {method: 'PUT', cookie: x.cookie, body: {...profile, business_name: 'TEST Studio', business_address: 'Chennai', gst_state: '33'}}), 200);
  await assert.rejects(B.startCheckout(x.owner, 'pro', 'month', 'USD', base), {code: 'inr_only', status: 409});
  assert.equal(billing.sessions.size, before, 'nothing was started');
  ok(await http('/api/profile', {method: 'PUT', cookie: x.cookie, body: {...profile, business_name: 'TEST Studio', business_address: 'Austin', gst_state: '96'}}), 200);
  assert.ok((await B.startCheckout(x.owner, 'pro', 'month', 'USD', base)).url);
});
test('MON-PAY-17: a Stripe billing event is still taken when the API key was removed', async () => {
  const owner = 'fixture-' + randomUUID(), key = process.env.STRIPE_BILLING_SECRET_KEY;
  delete process.env.STRIPE_BILLING_SECRET_KEY; process.env.STRIPE_BILLING_WEBHOOK_SECRET = 'whsec_billing';
  try {
    const raw = JSON.stringify({id: 'evt_' + id8(), type: 'invoice.paid', created: Math.floor(Date.now() / 1000), data: {object: {id: 'in_' + id8(), subscription: 'sub_s' + id8(), amount_paid: 500, currency: 'usd', metadata: {owner, plan: 'pro', interval: 'month'}, lines: {data: []}}}});
    const r = await run(stripeBillingHook.POST, '/api/billing/stripe/webhook', {raw, headers: {'stripe-signature': B.stripeSignature(raw, 'whsec_billing', Math.floor(Date.now() / 1000))}});
    assert.equal(ok(r, 200).applied, true); assert.equal(plan(owner).status, 'active'); assert.equal(bills(owner).length, 1);
  } finally { process.env.STRIPE_BILLING_SECRET_KEY = key; delete process.env.STRIPE_BILLING_WEBHOOK_SECRET; }
});
