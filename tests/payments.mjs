// PR F regression suite: deposit on signature. CI has no Razorpay API keys (deposits are
// disabled with an explanation) but sets RAZORPAY_WEBHOOK_SECRET, so the verified webhook path
// is exercised end to end: signature check, order and amount matching, idempotency, and the
// signed 'payment' ledger entry that the client's browser re-verifies.
import assert from 'node:assert/strict';
import {randomUUID, createHmac} from 'node:crypto';
import {signIn, ack, localSql} from './support/local.mjs';
const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;
assert.ok(SECRET && !process.env.RAZORPAY_KEY_ID, 'Run with RAZORPAY_WEBHOOK_SECRET set and no RAZORPAY_KEY_ID (server and tests).');
let passed = 0;
const eq = (a, b, message) => { assert.deepEqual(a, b, message); passed++; };
const ok = (v, message) => { assert.ok(v, message); passed++; };
async function call(path, {method = 'GET', cookie, body, raw, headers = {}} = {}) {
  const h = {Origin: base, ...headers};
  if (cookie) h.Cookie = cookie;
  if (body !== undefined || raw !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(base + path, {method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body))});
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: r.status, data};
}
const webhook = (payload, secret = SECRET) => { const raw = JSON.stringify(payload); return call('/api/payments/razorpay/webhook', {method: 'POST', raw, headers: {'X-Razorpay-Signature': createHmac('sha256', secret).update(raw).digest('hex'), 'X-Razorpay-Event-Id': 'evt_' + randomUUID().slice(0, 8)}}); };
const captured = (order_id, amount, currency = 'INR') => ({event: 'payment.captured', payload: {payment: {entity: {id: 'pay_' + randomUUID().slice(0, 10), order_id, amount, currency, status: 'captured'}}}});

const cookie = await signIn(base, `payments-${Date.now()}@example.test`);
const created = await call('/api/scopes', {method: 'POST', cookie, body: {title: 'Deposit fixture ' + randomUUID().slice(0, 8), client: 'Acme', deliverables: 'Logo design suite', exclusions: '', fee: 100000, currency: 'INR', revisions: 2, due: '', notes: '', deposit_pct: 30}});
eq(created.status, 201); eq(created.data.scope.content.deposit_pct, 30);
const {project_id, token} = created.data.scope;

// Not approved yet: no deposit offered.
eq((await call('/api/review/' + token)).data.deposit, undefined);
eq((await call(`/api/review/${token}/deposit`, {method: 'POST', body: {}})).data.code, 'not_approved');
eq((await call(`/api/scopes/${project_id}/statement`, {cookie})).data.code, 'not_approved'); // no statement before approval
eq((await call(`/api/review/${token}/statement`)).data.code, 'not_approved');
eq((await call('/api/review/' + token, {method: 'POST', body: await ack(base, token, {decision: 'approved', signer: 'Ada', comment: '', version: 1})})).status, 200);

// Approved, but no API keys: shown as due, disabled with the reason.
{
  const r = await call('/api/review/' + token);
  // changed by WS-04: the deposit view also reports what is open and received (minor units, project-wide, C4),
  // how the freelancer's payments are routed (C3: no own account here, and the operator's Stripe key takes
  // only EUR/GBP) and whether a UPI ID is set (LT-02).
  eq(r.data.deposit, {pct: 30, amount: 30000, currency: 'INR', amount_minor: 3000000, paid: null, enabled: false, provider: null, reason: 'Online payment is not available for this scope.', open_minor: 3000000, received_minor: 0, status: 'none', upi: false});
  const d = await call(`/api/review/${token}/deposit`, {method: 'POST', body: {}});
  eq(d.status, 503); eq(d.data.code, 'payments_disabled');
}

// Webhook: signature first, then order and amount must match a stored order.
const order_id = 'order_' + randomUUID().replaceAll('-', '').slice(0, 14);
localSql(`INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,created) VALUES ('${randomUUID()}','${project_id}',1,'razorpay','${order_id}',3000000,'INR','created','${new Date().toISOString()}')`);
eq((await webhook(captured(order_id, 3000000), 'wrong-secret')).status, 400);
eq((await call('/api/payments/razorpay/webhook', {method: 'POST', raw: JSON.stringify(captured(order_id, 3000000))})).status, 400); // unsigned
eq((await webhook({event: 'payment.failed', payload: {}})).data, {ignored: 'event'});
eq((await webhook(captured('order_unknown', 3000000))).data, {ignored: 'unknown_order'});
// changed by WS-04: a capture whose amount or currency differs from its order is no longer ignored; what
// was actually paid is recorded and the owner alerted (M20, H8). Covered in tests/ws-04-providers.mjs.
eq((await call(`/api/scopes/${project_id}/ledger`, {cookie})).data.entries.length, 0);

// A valid capture is recorded once and appended to the signed ledger.
{
  const event = captured(order_id, 3000000);
  const r = await webhook(event);
  eq(r.status, 200); eq(r.data, {recorded: true, ledger: true, seq: 1});
  eq((await webhook(event)).data, {recorded: false, duplicate: true});
  // changed by the audit of 29 December 2026 (MON-PAY-01): this sent another payment id and expected it to be dropped. A second
  // payment is money too: it is recorded and flagged (tests/ws-audit-dec29-payments.mjs). The same payment in another event is not.
  eq((await webhook({...event, event: 'order.paid'})).data, {recorded: false, duplicate: true});
  const ledger = (await call(`/api/scopes/${project_id}/ledger`, {cookie})).data;
  eq(ledger.entries.length, 1);
  eq(ledger.entries[0].kind, 'payment'); eq(ledger.entries[0].actor, 'system'); // verified provider evidence, not a client action
  eq(ledger.entries[0].payload, {provider: 'razorpay', purpose: 'deposit', order_id, payment_id: event.payload.payment.entity.id, amount: 30000, currency: 'INR'});
  eq(ledger.chain.intact, true); eq(ledger.seal.state, 'valid');
  const review = (await call('/api/review/' + token)).data;
  eq(review.deposit.paid.amount, 30000); eq(review.deposit.paid.payment_id, event.payload.payment.entity.id);
  ok(review.ledger.entries.some(e => e.kind === 'payment'), 'the client sees the payment in the record');
  const owner = await call(`/api/scopes/${project_id}/ledger`, {method: 'POST', cookie, body: {kind: 'payment', baseline_version: 1, payload: ledger.entries[0].payload}});
  eq(owner.status, 400); // owners can never write a payment entry
  eq((await call(`/api/review/${token}/deposit`, {method: 'POST', body: {}})).data.code, 'already_paid'); // paid: never asked again, keys or not
}

// Payments received outside ContractLock: the owner records them (kind payment_received), they go on the
// signed ledger next to the Razorpay deposit, and the overview reports what is paid and still due.
{
  const entry = (payload, request_id) => call(`/api/scopes/${project_id}/ledger`, {method: 'POST', cookie, body: {kind: 'payment_received', baseline_version: 1, payload, ...(request_id ? {request_id} : {})}});
  const good = {amount: 40000, method: 'bank_transfer', received: '2026-10-01', reference: 'UTR123', note: 'Second instalment'};
  eq((await entry({...good, method: 'barter'})).status, 400);
  eq((await entry({...good, amount: 0})).status, 400);
  eq((await entry({...good, amount: 10.005})).status, 400);
  eq((await entry({...good, received: '2999-01-01'})).status, 400);
  eq((await entry({...good, extra: 1})).status, 400);
  const id = 'pay-' + randomUUID();
  const r = await entry(good, id);
  eq(r.status, 201); eq(r.data.seq, 2);
  eq((await entry(good, id)).data.replayed, true); // a retried submit is not recorded twice
  const ledger = (await call(`/api/scopes/${project_id}/ledger`, {cookie})).data;
  eq(ledger.entries.length, 2); eq(ledger.entries[1].kind, 'payment_received'); eq(ledger.entries[1].actor, 'owner');
  eq(ledger.entries[1].payload, good); eq(ledger.chain.intact, true); eq(ledger.seal.state, 'valid');
  eq(ledger.agreement.fee, 100000); // payments never change the agreement itself
  // Recorded payments (40,000) now cover the 30,000 deposit on their own: no second deposit request.
  eq((await call(`/api/review/${token}/deposit`, {method: 'POST', body: {}})).data.code, 'already_paid');
  const review = (await call('/api/review/' + token)).data;
  ok(review.ledger.entries.some(e => e.kind === 'payment_received' && e.payload.amount === 40000), 'the client sees the recorded payment');
  const ov = (await call('/api/overview', {cookie})).data.projects.find(p => p.project_id === project_id);
  eq([ov.paid, ov.balance], [70000, 30000]);
  // Statement of account (PDF): the same figures for the owner and the client, nothing for strangers.
  for (const [path, opts] of [[`/api/scopes/${project_id}/statement`, {cookie}], [`/api/review/${token}/statement`, {}]]) {
    const r = await fetch(base + path, {headers: opts.cookie ? {Cookie: opts.cookie} : {}});
    eq(r.status, 200, path); eq(r.headers.get('content-type'), 'application/pdf');
    ok(/attachment; filename="contractlock-statement-/.test(r.headers.get('content-disposition')), 'statement is a download');
    const pdf = Buffer.from(await r.arrayBuffer()).toString('latin1');
    for (const s of ['STATEMENT OF ACCOUNT', 'Rs.1,00,000', 'Rs.30,000', 'Rs.40,000', 'ref. UTR123', 'Balance due']) ok(pdf.includes(s), `${path} states ${s}`);
  }
  eq((await call(`/api/scopes/${project_id}/statement`)).status, 401);
  eq((await call(`/api/review/${'0'.repeat(64)}/statement`)).status, 404);
  eq((await call(`/api/scopes/${project_id}`, {method: 'PATCH', cookie, body: {archived: true}})).status, 200);
  eq((await entry({...good, reference: 'UTR124'})).data.code, 'archived');
  eq((await call(`/api/scopes/${project_id}`, {method: 'PATCH', cookie, body: {archived: false}})).status, 200);
}

// A revoked review link never blocks recording a verified payment (ContractLock appends it as the system actor).
{
  eq((await call(`/api/scopes/${project_id}/review-link`, {method: 'POST', cookie, body: {version: 1, action: 'revoke'}})).status, 200);
  const late = 'order_' + randomUUID().replaceAll('-', '').slice(0, 14);
  localSql(`INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,created) VALUES ('${randomUUID()}','${project_id}',1,'razorpay','${late}',1000000,'INR','created','${new Date().toISOString()}')`);
  const r = await webhook(captured(late, 1000000));
  eq(r.data.recorded, true); eq(r.data.ledger, true);
  const ledger = (await call(`/api/scopes/${project_id}/ledger`, {cookie})).data;
  eq(ledger.entries.at(-1).actor, 'system'); eq(ledger.chain.intact, true);
}
// changed by WS-08 (H10): account deletion keeps the payment rows of a project the client approved
// and paid (tombstoned, read-only for the client) instead of deleting them.
eq((await call('/api/account', {method: 'DELETE', cookie, body: {confirmation: 'DELETE'}})).status, 200);
ok(localSql(`SELECT COUNT(*)::int AS n FROM scopeflow.payments WHERE project_id='${project_id}'`)[0].results[0].n > 0, 'payments of a kept project stay');
eq(localSql(`SELECT (owner_deleted IS NOT NULL) AS closed FROM scopeflow.projects WHERE id='${project_id}'`)[0].results[0].closed, true);
// The privacy notice names Razorpay as the deposit processor and no longer says payments are not collected.
{
  const privacy = await (await fetch(base + '/privacy')).text();
  ok(/Razorpay Payments Private Limited/.test(privacy), 'privacy notice names Razorpay Payments Private Limited as processor');
  ok(privacy.includes('href="https://razorpay.com/privacy/"'), "privacy notice links Razorpay's privacy policy");
  ok(/does not see or store card, UPI or bank details/.test(privacy), 'privacy notice says ContractLock never sees payment instrument details');
  ok(/Razorpay order ID/.test(privacy) && /payment ID/.test(privacy), 'privacy notice lists the payment identifiers ContractLock stores');
  ok(!/does not collect payments/.test(privacy), 'privacy notice no longer says payments are not collected');
}
// Deposits are live code, so no served page may still say ContractLock takes no payments
// (the static source scan is tests/property/payment-copy.test.mjs).
{
  const forbidden = [/\b(?:does not|doesn['’]t|do not|never|no|not)\b[^.'"`<]{0,80}?\b(?:collects?|collecting|process(?:es)?|processing|takes?|accepts?)\s+payments?\b/i, /\bno\b[^.'"`<]{0,60}?\bpayment collection\b/i];
  for (const path of ['/', '/terms', '/privacy', '/reviewer-guide', '/plans', '/support', '/connect', '/verify', '/api/openapi']) {
    const r = await fetch(base + path); eq(r.status, 200, path);
    const text = await r.text();
    for (const re of forbidden) eq(re.exec(text)?.[0] ?? null, null, `${path} says ContractLock takes no payments`);
  }
  const terms = await (await fetch(base + '/terms')).text();
  // changed by the gap-audit fixes (H6): paid plans exist and client money goes to the creator's own account (C3).
  ok(terms.includes('Every feature is free during early access') && terms.includes('Client payments') && terms.includes('the creator’s own Razorpay account') && terms.includes('never to ContractLock'), 'terms describe client payments through Razorpay or Stripe');
}
console.log(`payments: ${passed} checks passed`);
