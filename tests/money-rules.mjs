// MON-01…MON-15 and AGR-09, worked by hand: invoices that add up to the signed total, a payment entered
// twice, who is asked for money, exchange rates, event amounts, and one paid subscription per account.
// Local-only: fictional accounts, a stand-in payment provider and the disposable database.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import './support/ts-resolve.mjs';
import {signIn, ack, coAck, localSql} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const day = (n = 0) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
let owner;
before(async () => { owner = await signIn(base, `money-${Date.now()}@example.test`); });

async function call(path, {method, body, cookie, headers = {}, limits = true} = {}) {
  if (limits) localSql('DELETE FROM rate_limits');
  const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {Origin: base, ...(cookie ? {Cookie: cookie} : {}), ...(body ? {'Content-Type': 'application/json'} : {}), ...headers}, body: body && JSON.stringify(body)});
  const buffer = Buffer.from(await r.arrayBuffer()), text = buffer.toString('utf8');
  let data; try { data = JSON.parse(text); } catch { data = buffer.toString('latin1').replace(/\\([()])/g, '$1'); }
  return {status: r.status, data};
}
const is = (r, status) => { assert.equal(r.status, status, JSON.stringify(r.data).slice(0, 400)); return r.data; };
const scope = (over = {}) => ({title: 'Money rules fixture', client: 'Fictional Foods', deliverables: 'Packaging design', exclusions: '', fee: 1000, currency: 'INR', revisions: 1, due: '', notes: '', ...over});
/** A fresh owner (so document numbers and plan limits are its own) with an approved scope. */
async function agreed(over, profile = {}) {
  const cookie = await signIn(base, `money-${randomUUID()}@example.test`);
  const current = is(await call('/api/profile', {cookie}), 200).profile;
  is(await call('/api/profile', {method: 'PUT', cookie, body: {...current, business_name: 'TEST Studio', ...profile}}), 200);
  const s = is(await call('/api/scopes', {cookie, body: scope(over)}), 201).scope;
  is(await call('/api/review/' + s.token, {body: await ack(base, s.token, {decision: 'approved', signer: 'Ada Client', comment: '', version: 1})}), 200);
  return {cookie, id: s.project_id, token: s.token};
}
const gst = {business_address: '12 MG Road, Chennai', tax_id: '33ABCDE1234F1Z7', gst_state: '33', sac_code: '998314'};
const pay = (p, amount, over = {}, extra = {}) => call(`/api/scopes/${p.id}/ledger`, {cookie: p.cookie, body: {kind: 'payment_received', baseline_version: 1, payload: {amount, method: 'upi', received: day(), reference: '4' + String(Math.random()).slice(2, 13).padEnd(11, '7'), note: '', ...over}, ...extra}});
const invoice = (p, body) => call(`/api/scopes/${p.id}/invoices`, {cookie: p.cookie, body});
const invoicing = async p => is(await call(`/api/scopes/${p.id}/invoices`, {cookie: p.cookie}), 200);
const review = async p => is(await call('/api/review/' + p.token), 200);
const options = async p => { const d = is(await call(`/api/review/${p.token}/payments`), 200); return d.options ?? d; };
const cents = list => list.reduce((s, n) => s + Math.round(n * 100), 0);

test('MON-02: 30/30/40 of ₹20,001 + 18% (CGST + SGST) invoices to exactly the signed total', async () => {
  // By hand: 20,001 × 18% = 3,600.18, total 23,601.18.
  const milestones = [['m_a', 30], ['m_b', 30], ['m_c', 40]].map(([id, pct]) => ({id, title: 'Stage ' + id, pct, due: ''}));
  const p = await agreed({fee: 20001, tax_label: 'GST', tax_pct: 18, milestones}, gst);
  for (const m of milestones) is(await invoice(p, {milestone_id: m.id}), 201);
  const s = await invoicing(p);
  assert.equal(cents(s.invoices.map(i => i.amount)), 2360118);
  assert.equal(s.invoiceable.total, 0, 'nothing is left over');
  is(await pay(p, 23601.18), 201);
  assert.deepEqual((await invoicing(p)).invoices.map(i => i.status), ['paid', 'paid', 'paid']);
});

test('MON-15: every reader of the record counts the same money (no writer of this kind exists yet)', async () => {
  const {paymentsOf} = await import('../lib/ledger.ts'), {moneyState} = await import('../lib/money-ledger.ts');
  const e = (seq, kind, payload) => ({id: 'e' + seq, seq, kind, baseline_version: 1, actor: 'owner', payload, prev_hash: '', hash: '', created: '2026-10-05T10:00:00.000Z'});
  const entries = [
    e(1, 'payment_received', {amount: 100.1, method: 'upi', received: '2026-10-05', reference: '', note: ''}),
    e(2, 'payment_claim_confirmed', {claim_id: 'c1', amount_minor: 40000, currency: 'INR', method: 'upi', received: '2026-10-05', reference: 'UTR1', note: ''}),
    e(3, 'refund', {amount: 50, method: 'upi', refunded: '2026-10-06', reference: '', note: ''})];
  const s = moneyState(entries, 'INR');
  assert.equal(Math.round(paymentsOf(entries).paid * 100), 45010);
  assert.equal(s.received - s.refunded, 45010);
});

test('MON-06: the total the client signed is the total on every page, and paying it settles everything', async () => {
  // By hand: 32,500.50 × 18% = 5,850.09 → 38,350.59. Two rounded 9% heads would say 2 × 2,925.05 = 5,850.10.
  const p = await agreed({fee: 32500.5, tax_label: 'GST', tax_pct: 18}, gst);
  const open = (await options(p)).targets.find(t => t.purpose === 'balance');
  assert.equal(open.open_minor, 3835059);
  is(await invoice(p, {amount: 32500.5}), 201);
  assert.equal((await invoicing(p)).invoices[0].amount, 38350.59);
  assert.match(is(await call(`/api/review/${p.token}/statement?tz=UTC`), 200), /38,350\.59/);
  is(await pay(p, 38350.59), 201);
  assert.equal((await invoicing(p)).invoices[0].status, 'paid');
  assert.deepEqual((await options(p)).targets.filter(t => t.open_minor > 0), []);
});

test('MON-07: a price cut after full invoicing: the client is asked for the new balance, not the old invoice', async () => {
  const p = await agreed({fee: 1000});
  is(await invoice(p, {amount: 1000}), 201);
  const seq = is(await call(`/api/scopes/${p.id}/ledger`, {cookie: p.cookie, body: {kind: 'change_order', baseline_version: 1, payload: {title: 'Drop the poster', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: -300, days_delta: 0, revisions_delta: 0}}}), 201).seq;
  is(await call(`/api/review/${p.token}/change-order`, {body: await coAck(base, p.token, {seq, decision: 'approved', signer: 'Ada Client', comment: ''})}), 200);
  const target = (await options(p)).targets.find(t => t.purpose === 'invoice');
  assert.equal(target.open_minor, 70000);
  assert.equal((await review(p)).ledger.invoices[0].open, 700);
  assert.equal((await invoicing(p)).invoiceable.over, 300, 'the owner is told to credit 300');
});

test('MON-16: an unpaid invoice stays on the client’s page after they agree a new version', async () => {
  // By hand: 1,000 agreed, 400 invoiced, then the price becomes 1,500: 400 on the old invoice, 1,500 open in all.
  const p = await agreed({fee: 1000});
  const number = is(await invoice(p, {amount: 400}), 201).invoice.number;
  const next = is(await call('/api/scopes/' + p.id, {cookie: p.cookie, body: {expected_version: 1, content: scope({fee: 1500}), supersede_agreement: true}}), 201).scope;
  is(await call('/api/review/' + next.token, {body: await ack(base, next.token, {decision: 'approved', signer: 'Ada Client', comment: '', version: 2})}), 200);
  const now = {...p, token: next.token}, shown = (await review(now)).ledger.invoices;
  assert.deepEqual(shown.map(i => [i.number, i.open]), [[number, 400]]);
  const targets = (await options(now)).targets;
  assert.equal(targets.find(t => t.purpose === 'invoice').open_minor, 40000);
  assert.equal(targets.find(t => t.purpose === 'balance').open_minor, 150000);
  is(await call(`/api/review/${next.token}/invoices/${shown[0].seq}`), 200);
});

test('MON-03: the same bank reference twice is one payment until the owner says otherwise', async () => {
  const p = await agreed({fee: 1000}), reference = '412345678901';
  const seq = is(await pay(p, 500, {reference}), 201).seq;
  const again = is(await pay(p, 500, {reference: ' 4123 4567 8901 '}), 409);
  assert.deepEqual([again.code, again.seq], ['duplicate_reference', seq]);
  // The client reports the payment the owner already recorded: tie them together, record nothing new.
  const claim = is(await call(`/api/review/${p.token}/payment-claim`, {body: {purpose: 'balance', amount_minor: 50000, method: 'upi', utr: reference, payer_name: '', note: ''}}), 201).claim;
  assert.equal(is(await call('/api/payments/claims/' + claim.id, {cookie: p.cookie, body: {action: 'confirm'}}), 409).code, 'duplicate_reference');
  is(await call('/api/payments/claims/' + claim.id, {cookie: p.cookie, body: {action: 'confirm', same_as: seq}}), 200);
  assert.equal((await options(p)).money.received_minor, 50000);
  // One transfer can cover two agreements' payments; the owner can say so.
  is(await pay(p, 100, {reference}, {confirm_duplicate: true}), 201);
});

test('MON-14: when the sender is the one paying, the other side is never asked for money', async () => {
  const p = await agreed({fee: 1000, deposit_pct: 40, payer: 'sender'});
  const d = await review(p);
  assert.equal(d.scope.content.payer, 'sender');
  assert.ok(!d.deposit, 'no deposit to pay');
  assert.deepEqual((await options(p)).targets, []);
  assert.equal(is(await invoice(p, {amount: 100}), 409).code, 'sender_pays');
  assert.equal(is(await call(`/api/review/${p.token}/deposit`, {body: {}}), 409).code, 'sender_pays');
  is(await pay(p, 400), 201);
  const o = is(await call('/api/overview', {cookie: p.cookie}), 200);
  assert.deepEqual([o.projects[0].sender_pays, o.projects[0].paid, o.insights.projects], [true, 400, 0]);
});

test('AGR-09: a new version lists every changed term, including tax, deposit, schedule and payment terms', async () => {
  const {semanticDiff, describeChange} = await import('../lib/diff.ts');
  const {scopeSchema} = await import('../lib/scope.ts');
  const from = scope({tax_label: 'GST', tax_pct: 12, deposit_pct: 20, payment_terms: 'Net 30'});
  const to = scope({tax_label: 'GST', tax_pct: 18, deposit_pct: 60, payment_terms: 'On delivery', payer: 'sender'});
  const lines = semanticDiff(from, to).map(c => describeChange(c, 'INR'));
  for (const text of ['Tax: GST 12% → GST 18%', 'Deposit on signature: 20% of the total → 60% of the total', 'Payment terms: Net 30 → On delivery', 'Who pays: the client pays → the person who sent this pays the other side']) assert.ok(lines.includes(text), text + '\n' + lines.join('\n'));
  // No field of a scope can change without a line, including ones added later.
  const samples = {client_country: 'IN', engagement: 'retainer', language: 'hi', payer: 'sender', deposit_pct: 5, tax_label: 'VAT', tax_pct: 5, payment_terms: 'x', msmed: {agreed_days: 30},
    milestones: [{id: 'm_1', title: 'All', pct: 100, due: ''}], fx: {currency: 'USD', rate: 0.012, as_of: '2026-01-01', source: 'ECB'}, revision_bank: {unit: 'hours', amount: 5},
    retainer: {period: 'monthly', quotas: [], carry_over: 'none'}, tds: {section_2025: 'other', legacy_label: null, rate_pct: 10, base: 'taxable_value'}, a_later_field: 1};
  const optional = Object.keys((scopeSchema._def.schema?._def?.schema ?? scopeSchema._def.in ?? scopeSchema).shape ?? {}).filter(k => !(k in scope()) && !['items', 'client_inputs'].includes(k));
  for (const key of new Set([...optional, ...Object.keys(samples)])) {
    if (key === 'tax_label') continue; // a tax name without a rate changes nothing
    assert.ok(key in samples, 'add a sample for ' + key);
    assert.equal(semanticDiff(scope(), {...scope(), [key]: samples[key]}).length, 1, key);
  }
});

test('MON-09, MON-10: no made-up exchange rate, and the limit is per caller', async () => {
  const bad = await call('/api/fx/public?from=USD&to=USD');
  assert.deepEqual([bad.status, bad.data.code], [400, 'invalid_currency']);
  // The local rate service knows no Danish krone: the visitor is told, and asked for a rate with its source.
  const none = await call('/api/fx/public?from=USD&to=DKK');
  assert.deepEqual([none.status >= 502, none.data.code, none.data.rate], [true, 'fx_unavailable', undefined]);
  localSql('DELETE FROM rate_limits');
  const codes = [];
  // Enough reads to pass the server's allowance a minute, whatever the plans table says it is.
  const {PLANS} = await import('../lib/plans.ts');
  for (let i = 0; i <= Math.ceil(PLANS.beta.limits.reads_per_minute / 45); i++) codes.push(...await Promise.all(Array.from({length: 45}, async (_, n) => (await call('/api/fx/public?from=USD&to=USD', {limits: false, headers: {'x-forwarded-for': `10.9.${i}.${n}, 203.0.113.9`}})).status)));
  assert.ok(codes.includes(429), 'a made-up first address does not open a new allowance');
});

test('MON-04: event fees keep their paise', async () => {
  const id = 'col-' + randomUUID();
  is(await call('/api/events', {cookie: owner, body: {id, kind: 'marriage', title: 'Fictional wedding', currency: 'INR', subEvents: [], vendors: [{id: 'v-' + id, category: 'catering', vendorName: 'Fictional Caterers', agreedFee: 12500.5, advancePaid: 2500.25}]}}), 201);
  const saved = is(await call('/api/events', {cookie: owner}), 200).collections.find(c => c.id === id).vendors[0];
  assert.deepEqual([saved.agreedFee, saved.advancePaid], [12500.5, 2500.25]);
});

test('MON-05, MON-12: an advance already paid is stated once, and paying one vendor too much hides nobody else’s balance', async () => {
  const E = await import('../lib/event-collections.ts');
  const v = over => ({id: 'v', collectionId: 'c', subEventId: null, category: 'catering', vendorName: 'Fictional Caterers', contactPerson: '', contactPhone: '', contactEmail: '', whatsappNumber: '', paymentDueDate: '', utrReference: 'UTR9', agreementStatus: 'draft', clauseSummary: '', deliverables: 'Dinner', agreedFee: 0, advancePaid: 0, ...over});
  const col = {id: 'c', kind: 'marriage', title: 'Fictional wedding', currency: 'INR', jurisdiction: 'IN', startDate: '', endDate: '', city: '', primaryContactName: '', primaryContactPhone: '', notes: '', subEvents: [], vendors: [v({agreedFee: 1000, advancePaid: 1500}), v({id: 'w', agreedFee: 2000, advancePaid: 500})]};
  const s = E.buildScopeFromEventVendor(col, v({agreedFee: 1000.5, advancePaid: 250.25}));
  assert.deepEqual([s.deposit_pct, s.payer, s.fee], [undefined, 'sender', 1000.5]);
  assert.match(s.payment_terms, /Advance paid: ₹250\.25 \(UTR9\)\. Balance ₹750\.25/);
  const t = E.computeCollectionTotals(col);
  assert.deepEqual([t.totalBalanceDue, t.totalOverpaid], [1500, 500]);
  assert.match(E.buildVendorWhatsAppConfirm(col, col.vendors[0]).message, /Overpaid by: ₹500/);
});

// ---- The account's own subscription, against a stand-in Razorpay and Stripe ----
let provider, asked = [], failing = false, B;
before(async () => {
  provider = createServer((req, res) => {
    let body = ''; req.on('data', d => { body += d; }); req.on('end', () => {
      asked.push(`${req.method} ${req.url}${body && req.url.includes('subscriptions') ? ' ' + body : ''}`);
      // A plan running on credited days has no paid cycle to end with, so Razorpay refuses to cancel "at cycle end".
      if (req.url.includes('sub_credit') && body.includes('"cancel_at_cycle_end":1')) return res.writeHead(400, {'Content-Type': 'application/json'}).end('{"error":{"description":"No billing cycle is going on"}}');
      res.writeHead(failing ? 500 : 200, {'Content-Type': 'application/json'}).end(req.method === 'POST' && req.url === '/v1/subscriptions' ? '{"id":"sub_credit1","short_url":"https://rzp.io/i/fixture"}' : '{}');
    });
  });
  await new Promise(r => provider.listen(0, '127.0.0.1', r));
  const api = `http://127.0.0.1:${provider.address().port}`;
  Object.assign(process.env, {RAZORPAY_BILLING_KEY_ID: 'rzp_test_fixture', RAZORPAY_BILLING_KEY_SECRET: 'fixture', RAZORPAY_BILLING_API_URL: api, STRIPE_BILLING_SECRET_KEY: 'sk_test_fixture', STRIPE_BILLING_API_URL: api});
  B = await import('../lib/billing.ts');
});
after(() => provider?.close());
const event = (u, payment) => ({customer: null, plan: 'pro', interval: 'month', status: 'active', period_end: new Date(Date.now() + 30 * 86400_000).toISOString(), ...u, ...(payment ? {payment: {id: 'pay_' + randomUUID(), amount_minor: payment, currency: 'INR', period_start: null, period_end: null}} : {})});
const plan = account => localSql(`SELECT plan,status,provider_subscription FROM scopeflow.accounts_plans WHERE owner='${account}'`)[0].results[0];
const bills = account => localSql(`SELECT number,amount_minor FROM scopeflow.billing_invoices WHERE owner='${account}'`)[0].results;

test('MON-01: an upgrade ends the plan it replaces, and a late charge on the old one cannot bring it back', async () => {
  const account = 'fixture-' + randomUUID(), a = 'sub_a' + randomUUID().slice(0, 8), b = 'sub_b' + randomUUID().slice(0, 8);
  await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.activated', event({owner: account, subscription: a}));
  asked = []; failing = true;
  await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.activated', event({owner: account, subscription: b, plan: 'agency'}));
  assert.deepEqual(plan(account), {plan: 'agency', status: 'active', provider_subscription: b});
  assert.equal(asked.filter(x => x.includes(`/subscriptions/${a}/cancel`)).length, 1);
  // The provider was down: the daily job asks again until it answers.
  failing = false; assert.equal(await B.cancelSuperseded(account), 0);
  assert.equal(asked.filter(x => x.includes(`/subscriptions/${a}/cancel`)).length, 2);
  assert.equal(await B.cancelSuperseded(account), 0);
  assert.equal(asked.filter(x => x.includes(`/subscriptions/${a}/cancel`)).length, 2, 'and stops once it has');
  const late = await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.charged', event({owner: account, subscription: a}, 29900));
  assert.equal(late.reason, 'superseded');
  assert.deepEqual(plan(account), {plan: 'agency', status: 'active', provider_subscription: b});
  assert.equal(bills(account).length, 1, 'money that was taken still has its invoice');
});

test('MON-01, TRU-08: cancelling keeps the paid period, and a last charge does not restart the plan', async () => {
  const account = 'fixture-' + randomUUID(), a = 'sub_c' + randomUUID().slice(0, 8);
  await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.activated', event({owner: account, subscription: a}));
  asked = []; failing = true;
  await assert.rejects(B.cancelRenewal(account), /did not confirm/);
  assert.equal(plan(account).status, 'active');
  failing = false;
  assert.ok((await B.cancelRenewal(account)).until > new Date().toISOString());
  assert.equal((await B.planStateFor(account)).plan.id, 'pro', 'still paid for');
  await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.charged', event({owner: account, subscription: a}, 29900));
  assert.equal(plan(account).status, 'cancelled');
});

test('MON-01, MON-PAY-17m: time left on a plan becomes time on the next one, to the second, before its first charge', async () => {
  const account = 'fixture-' + randomUUID(), day = 86400_000;
  Object.assign(process.env, {RAZORPAY_BILLING_PLAN_AGENCY_MONTH: 'plan_agency', RAZORPAY_BILLING_PLAN_PRO_YEAR: 'plan_year'});
  await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.activated', event({owner: account, subscription: 'sub_old' + account.slice(-6), period_end: new Date(Date.now() + 20 * day).toISOString()}));
  asked = []; failing = false;
  // 20 of 30 days of Pro at 299 are worth 199.33, which buys 5.99 days of Studio & Agency at 999: 517,190 seconds.
  const c = await B.startCheckout(account, 'agency', 'month', 'INR', 'http://localhost:5173');
  assert.ok(Math.abs(Date.parse(c.first_charge) - (Date.now() + 517_190_000)) < 60_000, c.first_charge);
  const sent = JSON.parse(asked[0].slice(asked[0].indexOf('{')));
  assert.equal(new Date(sent.start_at * 1000).toISOString(), c.first_charge);
  assert.equal(plan(account).plan, 'pro', 'an unfinished checkout changes nothing');
  const authenticated = {event: 'subscription.authenticated', payload: {subscription: {entity: {id: c.subscription, start_at: sent.start_at, current_end: null, notes: sent.notes}}}};
  await B.applyPlanUpdate('razorpay', randomUUID(), authenticated.event, B.razorpayEventToUpdate(authenticated));
  assert.deepEqual(plan(account), {plan: 'agency', status: 'active', provider_subscription: 'sub_credit1'});
  assert.equal((await B.planStateFor(account)).until, c.first_charge);
  assert.equal(bills(account).length, 0, 'no money moved, so no invoice');
  assert.equal(asked.filter(x => x.includes('/cancel')).length, 1, 'the old plan stops');
  // Cancelled before the first charge: nothing is ever charged, and the credited days stay.
  assert.equal((await B.cancelRenewal(account)).until, c.first_charge);
  assert.equal((await B.planStateFor(account)).plan.id, 'agency');
  // A yearly plan can follow a monthly one; the same plan and interval cannot be bought twice.
  const other = 'fixture-' + randomUUID();
  await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.activated', event({owner: other, subscription: 'sub_m' + other.slice(-6)}));
  assert.ok((await B.startCheckout(other, 'pro', 'year', 'INR', 'http://localhost:5173')).first_charge);
  await assert.rejects(B.startCheckout(other, 'pro', 'month', 'INR', 'http://localhost:5173'), /already on/);
});

test('MON-08: a Stripe payment names its account wherever Stripe puts it', async () => {
  const metadata = {owner: 'acct', plan: 'pro', interval: 'month'};
  const paid = object => B.stripeEventToUpdate({type: 'invoice.paid', data: {object: {id: 'in_1', amount_paid: 500, currency: 'usd', metadata: {}, ...object}}});
  assert.equal(paid({subscription: 'sub_1', subscription_details: {metadata}}).owner, 'acct');
  const now = paid({parent: {subscription_details: {subscription: 'sub_1', metadata}}});
  assert.deepEqual([now.owner, now.subscription], ['acct', 'sub_1']);
  const sub = o => B.stripeEventToUpdate({type: 'customer.subscription.updated', data: {object: {id: 'sub_1', status: 'active', metadata, items: {data: [{current_period_end: 1893456000}]}, ...o}}});
  assert.equal(sub({}).period_end, '2030-01-01T00:00:00.000Z');
  assert.equal(sub({cancel_at_period_end: true}).status, 'cancelled');
});

test('MON-11: ContractLock’s own invoices are numbered by the date in India', async () => {
  const account = 'fixture-' + randomUUID();
  // 31 December 2031, 20:00 UTC is already 1 January 2032 in India.
  await B.applyPlanUpdate('razorpay', randomUUID(), 'subscription.charged', event({owner: account, subscription: 'sub_y' + randomUUID().slice(0, 8)}, 29900), Date.parse('2031-12-31T20:00:00Z'));
  assert.match(bills(account)[0].number, /2032/);
});
