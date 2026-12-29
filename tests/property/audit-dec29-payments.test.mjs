// Audit of 29 December 2026, the payments area: one test per finding, named by its id. Pure: lib/* only, no server,
// no network. What needs the database or a provider double is in tests/ws-audit-dec29-payments.mjs.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {fc} from '../support/property.mjs';

const B = await import('../../lib/billing.ts');
const P = await import('../../lib/plans.ts');
const O = await import('../../lib/origin.ts');
const A = await import('../../lib/payment-accounts.ts');
const rz = await import('../../lib/razorpay.ts');
const S = await import('../../lib/stripe.ts');
const U = await import('../../lib/upi.ts');
const V = await import('../../lib/vpa.ts');
const G = await import('../../lib/gst.ts');
const L = await import('../../lib/pay-links.ts');
const E = await import('../../lib/escrow/index.ts');
const {paidAhead} = await import('../../lib/paid-ahead.ts');
const {blank} = await import('../../lib/scope.ts');

const DAY = 86400_000, NOW = Date.parse('2026-12-29T09:00:00.000Z'), iso = days => new Date(NOW + days * DAY).toISOString(), unix = days => Math.floor((NOW + days * DAY) / 1000);

// ---- MON-PAY-03 ---------------------------------------------------------------------------------------------
test('MON-PAY-03: a deployment left on a localhost APP_URL sells no free plan and seals no secret under a guessable key', () => {
  const deployed = {NODE_ENV: 'production', APP_URL: 'http://localhost:3000'};
  assert.equal(B.localDouble(deployed), false);
  assert.equal(B.billingStatus(deployed).enabled, false);
  assert.equal(B.razorpayWebhookSecret({...deployed, SCOPEFLOW_SIGNING_SECRET: 'x'.repeat(40)}), null);
  for (const env of [deployed, {...deployed, SCOPEFLOW_SIGNING_SECRET: 'x'.repeat(40)}]) assert.throws(() => A.sealSecret({key_secret: 'k'}, env), A.EncryptionUnavailable);
  // CI and the local suites run a production build with the stand-ins of a test server; a developer does not.
  for (const env of [{...deployed, SCOPEFLOW_OTP_DEV: '1'}, {...deployed, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099'}, {APP_URL: 'http://localhost:5173'}, {NODE_ENV: 'development', APP_URL: 'http://127.0.0.1:3000'}]) {
    assert.equal(O.localServer(env), true); assert.equal(B.localDouble(env), true);
    assert.deepEqual(A.openSecret(A.sealSecret({key_secret: 'k'}, env), env), {key_secret: 'k'});
  }
  // The stand-ins alone do not make a public server local.
  for (const env of [{APP_URL: 'https://example.test', SCOPEFLOW_OTP_DEV: '1'}, {APP_URL: 'http://localhost:3000', RENDER: 'true'}, {}, {APP_URL: 'not a url'}]) assert.equal(O.localServer(env), false);
});

// ---- MON-PAY-04, MON-PAY-14 ---------------------------------------------------------------------------------
const row = over => ({plan: 'pro', status: 'active', period_end: iso(20), grace_until: null, provider: 'razorpay', provider_subscription: 'sub_1', interval: 'month', event_at: iso(0), updated: iso(0), ...over});
const said = over => ({owner: 'o', subscription: 'sub_1', plan: 'pro', interval: 'month', status: 'active', period_end: iso(30), at: iso(-1), ...over});
const after = (r, u) => B.nextPlanRow(r, B.inOrder(r, u), NOW);
test('MON-PAY-04: a late "active" does not bring back a subscription that has ended', () => {
  assert.equal(after(row({status: 'cancelled'}), said({})).status, 'cancelled', 'an older event');
  assert.equal(after(row({status: 'cancelled'}), said({at: iso(1)})).status, 'cancelled', 'Razorpay never restarts a cancelled one');
  assert.equal(after(row({status: 'expired', provider: 'stripe'}), said({at: undefined})).status, 'expired');
  assert.deepEqual([after(row({status: 'halted', grace_until: iso(3)}), said({})).status, after(row({status: 'halted', grace_until: iso(3)}), said({})).grace_until], ['halted', iso(3)]);
  // In order, everything still works: a failed payment made good, a cancellation at Stripe taken back.
  assert.equal(after(row({status: 'halted'}), said({at: iso(1)})).status, 'active');
  assert.equal(after(row({status: 'cancelled', provider: 'stripe'}), said({at: iso(1)})).status, 'active');
  assert.equal(after(row({}), said({at: iso(1), status: 'cancelled'})).status, 'cancelled');
  // "Not started" about one that runs is late news, but it may bring the end of the period.
  const started = after(row({provider: 'stripe', period_end: null}), said({status: 'pending'}));
  assert.deepEqual([started.status, started.period_end], ['active', iso(30)]);
  // An abandoned second purchase does not end the paid days of the first.
  assert.equal(B.isStaleSubscriptionEvent(row({status: 'cancelled'}), said({subscription: 'sub_2', status: 'cancelled'})), true);
});
test('MON-PAY-04: an active plan with no known end lasts one period and the grace, not for ever', () => {
  const at = (over, days) => P.resolvePlan({...row({period_end: null}), ...over}, NOW + days * DAY, {}).plan.id;
  assert.equal(at({}, 30), 'pro'); assert.equal(at({}, 40), 'free'); assert.equal(at({interval: 'year'}, 300), 'pro'); assert.equal(at({interval: 'year'}, 400), 'free');
  assert.equal(P.resolvePlan({...row({period_end: null})}, Date.parse('2099-01-01'), {}).plan.id, 'free');
  assert.equal(at({provider: null}, 4000), 'pro', 'a plan given by hand has no provider and no end');
});
test('MON-PAY-04: events carry the time the provider made them', () => {
  assert.equal(B.razorpayEventToUpdate({event: 'subscription.activated', created_at: unix(0), payload: {subscription: {entity: {id: 'sub_1'}}}}).at, iso(0));
  for (const [type, object] of [['checkout.session.completed', {mode: 'subscription', subscription: 'sub_1'}], ['customer.subscription.updated', {id: 'sub_1', status: 'active'}], ['invoice.paid', {id: 'in_1', subscription: 'sub_1', amount_paid: 5}]])
    assert.equal(B.stripeEventToUpdate({type, created: unix(0), data: {object}}).at, iso(0), type);
});
test('MON-PAY-14: a monthly plan does not inherit the year the old one was paid for', () => {
  const yearly = row({period_end: iso(300), interval: 'year', provider: 'stripe'});
  assert.equal(after(yearly, said({subscription: 'sub_2', period_end: null})).period_end, null);
  assert.equal(after(yearly, said({at: iso(1), period_end: null})).period_end, iso(300), 'the same one keeps what is known');
});
test('MON-PAY-14: the period of a Stripe invoice is that of the new cycle, not of a proration line', () => {
  const lines = data => B.stripeEventToUpdate({type: 'invoice.paid', data: {object: {id: 'in_1', subscription: 'sub_1', amount_paid: 500, currency: 'usd', lines: {data}}}});
  const old = {period: {start: unix(-10), end: unix(355)}}, fresh = {period: {start: unix(0), end: unix(30)}};
  for (const settled of [{...old, proration: true}, {...old, parent: {subscription_item_details: {proration: true}}}]) {
    assert.equal(lines([settled, fresh]).period_end, iso(30)); assert.equal(lines([settled, fresh]).payment.period_start, iso(0));
  }
  assert.equal(lines([fresh]).period_end, iso(30)); assert.equal(lines([]).period_end, null);
  assert.equal(lines([{...old, proration: true}]).period_end, iso(355), 'only a proration: its period');
});

// ---- MON-PAY-10 ---------------------------------------------------------------------------------------------
test('MON-PAY-10: every refund of a payment is read, past the first page', async () => {
  const all = Array.from({length: 230}, (_, i) => ({id: 'rfnd_' + i, amount: 1, notes: {scopeflow_request: 'k' + i}, metadata: {scopeflow_request: 'k' + i}})), asked = [];
  const answer = (items, extra) => new Response(JSON.stringify({items, data: items, ...extra}));
  const razorpay = async url => { asked.push(url); const q = new URL(url).searchParams, skip = Number(q.get('skip') ?? 0); return answer(all.slice(skip, skip + Number(q.get('count') ?? 10))); };
  assert.equal((await rz.razorpayRefunds({keyId: 'k', keySecret: 's'}, 'pay_1', razorpay, {})).find(r => r.request === 'k229')?.id, 'rfnd_229');
  assert.equal(asked.length, 3);
  const stripe = async url => { const after = new URL(url).searchParams.get('starting_after'), from = after ? all.findIndex(r => r.id === after) + 1 : 0; return answer(all.slice(from, from + 100), {has_more: from + 100 < all.length}); };
  const got = await S.stripeRefunds({secretKey: 'sk'}, 'pi_1', {fetchImpl: stripe, env: {}});
  assert.equal(got.length, 230); assert.equal(new Set(got.map(r => r.id)).size, 230);
});
test('MON-PAY-01: every captured payment of an order is seen, not only the first', async () => {
  const items = [{id: 'pay_1', status: 'captured', order_id: 'order_1', amount: 100, currency: 'INR'}, {id: 'pay_f', status: 'failed', order_id: 'order_1', amount: 100, currency: 'INR'}, {id: 'pay_2', status: 'captured', order_id: 'order_1', amount: 100, currency: 'INR'}];
  const got = await rz.capturedPayments({keyId: 'k', keySecret: 's'}, 'order_1', async () => new Response(JSON.stringify({items})), {});
  assert.deepEqual(got.map(p => p.payment_id), ['pay_1', 'pay_2']);
});

// ---- MON-PAY-13 ---------------------------------------------------------------------------------------------
test('MON-PAY-13: a name cut in the middle of an emoji still makes a payment link', () => {
  const ask = over => U.upiUri({vpa: 'asha@okaxis', payee: 'Asha', amount_minor: 100, currency: 'INR', note: 'n', ref: 'r', ...over});
  const pn = U.parseUpiUri(ask({payee: 'a'.repeat(49) + '😀 Studio'})).pn;
  assert.equal(pn, 'a'.repeat(49) + '😀');
  assert.equal(U.parseUpiUri(ask({payee: 'Asha \ud83d', note: 'x\udc00y'})).tn, 'xy');
  fc.assert(fc.property(fc.string({unit: 'binary', maxLength: 120}), text => { assert.ok(U.parseUpiUri(ask({payee: text, note: text}))); }));
  assert.ok(new URL(V.upiLink({vpa: 'asha@okaxis', name: 'a'.repeat(98) + '😀'})).searchParams.get('pn').endsWith('😀'));
});
test('MON-PAY-13: a UPI ID saved in Settings is one the client can pay', () => {
  for (const vpa of ['asha@okaxis', '.asha@okaxis', '_asha@okaxis', 'a-b.c_d@ybl']) { assert.ok(V.isValidVpa(vpa), vpa); assert.ok(U.isValidVpa(vpa), vpa); }
  assert.ok(U.isValidVpa('asha@bank1'), 'one stored by Payments before still works');
  fc.assert(fc.property(fc.stringMatching(/^[a-zA-Z0-9.\-_]{2,20}@[a-zA-Z]{2,10}$/), vpa => { assert.equal(V.isValidVpa(vpa), true); assert.equal(U.isValidVpa(vpa), true); }));
});

// ---- MON-PAY-15 ---------------------------------------------------------------------------------------------
const deal = over => ({...blank, title: 'Kitchen', client: 'R. Builders', payer: 'sender', currency: 'INR', fee: 200000, items: [], ...over});
const steps = [{id: 'a', title: 'Start', pct: 30, due: ''}, {id: 'b', title: 'Cabinets in', pct: 40, due: ''}, {id: 'c', title: 'Finished', pct: 30, due: ''}];
const signed = {fee: 200000, items: [], removed: [], revisions: 2};
const entry = (kind, payload, seq = 1) => ({seq, kind, actor: 'owner', created: '2026-12-01T00:00:00Z', payload});
const received = (amount, seq) => entry('payment_received', {amount, method: 'upi', received: '2026-12-01', reference: '', note: ''}, seq);
const handed = milestone_id => entry('delivery', {delivered: '2026-12-02', note: '', ...(milestone_id ? {milestone_id} : {})}, 9);
const ahead = (content, entries, adding, agreement = signed) => paidAhead(content, agreement, entries, '2026-12-10', adding);
test('MON-PAY-15: paying more than the whole agreement is said, however much was handed over', () => {
  assert.deepEqual(ahead(deal({milestones: steps}), [received(200000), handed()], 10000), {paid: 210000, total: 200000, asked: 200000, ahead: 10000, handedOver: true});
  assert.equal(ahead(deal({}), [received(200000), handed('x')], 10000)?.paid, 210000, 'also when it names no dates');
});
test('MON-PAY-15: the steps share out what was signed; an agreed change comes on top once they are all due', () => {
  const bigger = {...signed, fee: 300000};
  assert.equal(ahead(deal({milestones: steps}), [received(60000)], 30000, bigger)?.ahead, 30000, 'the first step is 30% of 2,00,000, not of 3,00,000');
  const all = [received(60000), handed('b'), {...handed('c'), seq: 10}];
  assert.equal(ahead(deal({milestones: steps}), all, 240000, bigger), null, 'everything is due, the change included');
  assert.equal(ahead(deal({milestones: steps}), all, 100000, {...signed, fee: 150000})?.ahead, 10000, 'a change that takes money off counts too');
});
test('MON-PAY-15: tax deducted at source counts as paid; money in another currency does not', () => {
  const tds = currency => entry('tds_credit', {amount_minor: 600000, currency, credited: '2026-12-01'}, 2);
  assert.equal(ahead(deal({milestones: steps}), [received(54000), tds('INR')], 1000)?.ahead, 1000);
  assert.equal(ahead(deal({milestones: steps}), [received(54000), tds('USD')], 1000), null);
  assert.equal(ahead(deal({milestones: steps}), [received(60000), entry('payment', {provider: 'stripe', purpose: 'balance', order_id: 'o', payment_id: 'p', amount: 900, currency: 'USD'}, 2)]), null);
});

// ---- MON-PAY-16 ---------------------------------------------------------------------------------------------
test('MON-PAY-16: escrow is released by the client’s own acceptance as the ledger holds it', () => {
  const delivery = (seq, milestone_id) => ({seq, kind: 'delivery', actor: 'owner', payload: {delivered: '2026-12-01', note: '', ...(milestone_id ? {milestone_id} : {})}});
  const yes = (seq, delivery_seq, actor = 'client') => ({seq, kind: 'delivery_accepted', actor, payload: {accepted: '2026-12-02', deemed: false, item_ids: [], evidence: '', note: '', delivery_seq}});
  const no = (seq, delivery_seq) => ({seq, kind: 'delivery_objected', actor: 'client', payload: {objected: '2026-12-02', reason: 'Not finished', delivery_seq}});
  const approved = (...entries) => E.milestoneApproved({entries}, 'm1');
  assert.equal(approved(delivery(1, 'm1'), yes(2, 1)), true);
  assert.equal(approved(delivery(1), yes(2, 1)), true, 'the whole work');
  assert.equal(approved(delivery(1, 'm2'), yes(2, 1)), false);
  assert.equal(approved(delivery(1, 'm1'), yes(2, 1, 'owner')), false, 'the creator cannot release their own money');
  assert.equal(approved(delivery(1, 'm1'), no(2, 1)), false); assert.equal(approved(delivery(1, 'm1')), false);
});

// ---- MON-PAY-17 ---------------------------------------------------------------------------------------------
test('MON-PAY-17: ContractLock’s own invoice splits GST as the app’s invoices do: equal heads and a round-off', () => {
  const seller = {gstin: '33ABCDE1234F1Z7', state: '33'};
  // Pro at ₹299: 253.39 + 22.81 + 22.81 − 0.01 (it was 22.80 and 22.81).
  assert.deepEqual(B.billingTax(29900, 'INR', seller, {state: '33'}), {kind: 'intra', rate: 18, taxable_minor: 25339, cgst_minor: 2281, sgst_minor: 2281, igst_minor: 0, round_off_minor: -1});
  fc.assert(fc.property(fc.integer({min: 1, max: 10_000_000}), fc.constantFrom('33', '29'), (total, state) => {
    const t = B.billingTax(total, 'INR', seller, {state}), g = G.gstFromInclusive(total, 18, state === '33' ? 'intra' : 'inter');
    assert.equal(t.cgst_minor, t.sgst_minor); assert.equal(t.taxable_minor, g.taxable); assert.equal(t.cgst_minor + t.sgst_minor + t.igst_minor, G.taxOf(g)); assert.equal(t.round_off_minor ?? 0, g.round_off);
  }));
});
test('MON-PAY-17: both Stripe webhooks read the signature header the same way', () => {
  const body = '{"a":1}', t = Math.floor(NOW / 1000), sign = (at = t) => createHmac('sha256', 'whsec').update(`${at}.${body}`).digest('hex');
  for (const [header, valid] of [[`t=${t},v1=${sign()}`, true], [`t=${t}, v1=${sign()}`, true], [` t=${t} , v0=x , v1=bad , v1=${sign()}`, true], [`t=${t}.5,v1=${sign(t + '.5')}`, false], [`v1=${sign()}`, false], ['', false]])
    for (const verify of [B.verifyStripeSignature, S.verifyStripeSignature]) assert.equal(verify(body, header, 'whsec', NOW), valid, header);
  assert.equal(B.verifyStripeSignature(body, `t=${t},v1=${sign()}`, null, NOW), false);
});
test('MON-PAY-17: a damaged sealed secret is a clear refusal, not a TypeError', () => {
  const env = {SCOPEFLOW_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64')};
  for (const bad of ['v1.AAAA', 'v1.', 'v1.' + 'A'.repeat(60), 'v2.x']) assert.throws(() => A.openSecret(bad, env), A.EncryptionUnavailable, bad);
});
test('MON-PAY-17: only a whole, positive amount in a currency is a payment', () => {
  const paid = over => rz.paidEvent({event: 'payment.captured', payload: {payment: {entity: {id: 'pay_1', order_id: 'order_1', amount: 100, currency: 'INR', status: 'captured', ...over}}}}, null);
  assert.equal(paid({currency: 'inr'}).currency, 'INR');
  for (const over of [{amount: -100}, {amount: 0}, {amount: 99.5}, {amount: NaN}, {currency: 'RUPEE'}, {currency: ''}]) assert.equal(paid(over), null, JSON.stringify(over));
});
test('MON-PAY-17: a page of a payment site where nobody is paid gets no pay button', () => {
  for (const no of ['paypal.com/logout', 'https://www.paypal.com/signin?x=1', 'wise.com/login', 'https://www.paypal.com/in/webapps/home', 'revolut.com/en-GB/help/x', 'venmo.com/account/settings']) assert.deepEqual(L.payLinks(no), [], no);
  for (const yes of ['paypal.me/logan', 'https://www.paypal.com/ncp/payment/ABC', 'wise.com/pay/me/ana', 'https://www.paypal.com/invoice/p/#X', 'venmo.com/homer', 'https://buy.stripe.com/x1']) assert.equal(L.payLinks(yes).length, 1, yes);
});
test('MON-PAY-17: billing webhooks keep their secret when the API keys are taken away', () => {
  const env = {NODE_ENV: 'production', APP_URL: 'https://example.test', RAZORPAY_BILLING_WEBHOOK_SECRET: ' rzp ', STRIPE_BILLING_WEBHOOK_SECRET: 'whsec'};
  assert.equal(B.razorpayWebhookSecret(env), 'rzp'); assert.equal(B.stripeBillingWebhookSecret(env), 'whsec');
});
test('MON-PAY-17: the partner mode is read without the spaces around it', async () => {
  const mode = async value => { let sent; await rz.exchangeCode({clientId: 'c', clientSecret: 's'}, 'code', 'https://x.test', async (_u, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({access_token: 'a', public_token: 'p', razorpay_account_id: 'acc_1'})); }, {RAZORPAY_PARTNER_MODE: value}); return sent.mode; };
  assert.deepEqual([await mode('live '), await mode('LIVE'), await mode('test'), await mode(undefined)], ['live', 'live', 'test', 'test']);
});
test('MON-PAY-17: days left on a plan are rounded up to a whole day of the next one, and never more', () => {
  fc.assert(fc.property(fc.constantFrom('pro', 'agency'), fc.constantFrom('month', 'year'), fc.constantFrom('pro', 'agency'), fc.constantFrom('month', 'year'), fc.integer({min: 1, max: 365}), (from, every, to, interval, left) => {
    const price = (id, i) => (i === 'year' ? P.PLANS[id].price.INR_year / 365 : P.PLANS[id].price.INR / 30), worth = left * price(from, every) / price(to, interval);
    const days = P.planCreditDays({plan: from, status: 'active', interval: every, period_end: iso(left)}, to, interval, 'INR', NOW);
    assert.ok(days >= worth - 1e-6 && days < worth + 1, `${days} for ${worth}`);
  }));
});
