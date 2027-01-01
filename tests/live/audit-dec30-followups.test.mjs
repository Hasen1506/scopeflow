// Live behavioral regression tests for the Dec 30, 2026 audit follow-up fixes.
import '../support/ts-resolve.mjs';
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {base, call, database, decide, owner, project, scope, clearLimits} from './support.mjs';

let db, A;
const tag = randomUUID().slice(0, 8);
const iso = (days = 0) => new Date(Date.now() + days * 86400_000).toISOString();

before(async () => {
  db = await database();
  A = await owner('dec30-followup-' + tag);
  await clearLimits(db);
});
after(async () => { await db?.end(); });

test('0043: delete_project_tombstone refuses projects with payments, invoices, or closed owners', async () => {
  const withPay = await project(A, 'With payment');
  const withInv = await project(A, 'With invoice');
  const closed = await project(A, 'Closed owner');
  const uid = (await db.query('SELECT owner FROM scopeflow.projects WHERE id=$1', [withPay.project_id])).rows[0].owner;

  await db.query("INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,created) VALUES ($1,$2,1,'razorpay',$3,1000,'INR','created',$4)", [randomUUID(), withPay.project_id, 'ord_' + tag, iso()]);
  assert.equal((await db.query('SELECT scopeflow.delete_project_tombstone($1,$2) AS r', [withPay.project_id, uid])).rows[0].r, 'refused_ledger');

  await db.query("INSERT INTO scopeflow.invoices (id,owner,project_id,seq,number,version,amount,currency,issued,content) VALUES ($1,$2,$3,1,$4,1,100,'INR',$5,'{}')", [randomUUID(), uid, withInv.project_id, 'INV-' + tag, iso()]);
  assert.equal((await db.query('SELECT scopeflow.delete_project_tombstone($1,$2) AS r', [withInv.project_id, uid])).rows[0].r, 'refused_ledger');

  await db.query('BEGIN');
  await db.query("SELECT set_config('scopeflow.tombstone','on',true)");
  await db.query('UPDATE scopeflow.projects SET owner_deleted=$1 WHERE id=$2', [iso(), closed.project_id]);
  await db.query('COMMIT');
  assert.equal((await db.query('SELECT scopeflow.delete_project_tombstone($1,$2) AS r', [closed.project_id, uid])).rows[0].r, 'not_found');
});

test('0043: ws08_close_account retains payment accounts and pending versions for 10-day-old unpaid orders', async () => {
  const tmpOwner = 'dec30-close-' + tag;
  const pid = 'p-close-' + tag;
  const vid = 'v-close-' + tag;
  const aid = 'a-close-' + tag;
  const tenDaysAgo = iso(-10);
  await db.query('INSERT INTO scopeflow.projects (id,owner,latest,created) VALUES ($1,$2,1,$3)', [pid, tmpOwner, tenDaysAgo]);
  await db.query("INSERT INTO scopeflow.versions (id,project_id,version,token,content,status,created) VALUES ($1,$2,1,$3,'{\"title\":\"Order\"}','pending',$4)", [vid, pid, 'tok-close-' + tag, tenDaysAgo]);
  await db.query("INSERT INTO scopeflow.payment_accounts (id,owner,kind,status,public,secret_enc,created,updated) VALUES ($1,$2,'razorpay_keys','active','{}','enc',$3,$3)", [aid, tmpOwner, tenDaysAgo]);
  await db.query("INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,amount_minor,currency,status,account_id,created,checked) VALUES ($1,$2,1,'razorpay',$3,50000,'INR','created',$4,$5,$6)", [randomUUID(), pid, 'ord_close_' + tag, aid, tenDaysAgo, iso()]);

  await db.query('SELECT scopeflow.ws08_close_account($1,$2,$3)', [tmpOwner, iso(), iso(365)]);
  const acc = (await db.query('SELECT status,disconnected_at FROM scopeflow.payment_accounts WHERE id=$1', [aid])).rows[0];
  assert.equal(acc?.status, 'disconnected');
  assert.ok(acc?.disconnected_at);
  const ver = (await db.query('SELECT id FROM scopeflow.versions WHERE id=$1', [vid])).rows[0];
  assert.ok(ver, 'pending version referenced by payment order must be preserved');
});

test('VSYS-04: side-files returns 421 on wrong Host before checking Origin', async () => {
  const route = await import('../../app/api/side-files/route.ts');
  const prevUrl = process.env.APP_URL;
  process.env.APP_URL = 'https://contractlock.ai.studio';
  try {
    const req = new Request('https://evil.example/api/side-files?project=x&name=a.png', {
      method: 'POST',
      headers: {host: 'evil.example', origin: 'https://evil.example'},
      body: new Uint8Array([1, 2, 3]),
    });
    const res = await route.POST(req);
    assert.equal(res.status, 421);
  } finally {
    process.env.APP_URL = prevUrl;
  }
});

test('SEC-10: API key cannot clear legal_hold_reason while legal_hold stays active', async () => {
  await clearLimits(db);
  const p = await project(A, 'Held project');
  const patchSession = await call(`/api/scopes/${p.project_id}`, {method: 'PATCH', cookie: A.cookie, body: {legal_hold: true, legal_hold_reason: 'Dispute'}});
  assert.equal(patchSession.status, 200);
  const keyRes = await call('/api/key', {method: 'POST', cookie: A.cookie});
  assert.equal(keyRes.status, 200, JSON.stringify(keyRes.json));
  const r = await fetch(`${base}/api/scopes/${p.project_id}`, {
    method: 'PATCH',
    headers: {Origin: base, Authorization: `Bearer ${keyRes.json.token}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({legal_hold_reason: ''}),
  });
  assert.equal(r.status, 403);
  const check = await db.query('SELECT legal_hold, legal_hold_reason FROM scopeflow.projects WHERE id=$1', [p.project_id]);
  assert.equal(check.rows[0].legal_hold, true);
  assert.equal(check.rows[0].legal_hold_reason, 'Dispute');
});

test('MON-06: tds-credit rejects future received date with 400 and no orphan row', async () => {
  await clearLimits(db);
  const created = await call('/api/scopes', {method: 'POST', cookie: A.cookie, body: scope('TDS project', {currency: 'INR'})});
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const p = {project_id: created.json.scope.project_id, token: created.json.scope.token};
  await decide(p.token, 'approved');
  const uid = (await db.query('SELECT owner FROM scopeflow.projects WHERE id=$1', [p.project_id])).rows[0].owner;
  const invContent = {
    number: 'TDS-' + tag, issued: iso(-10).slice(0, 10), due: iso(20).slice(0, 10),
    seller: {name: 'S', address: '', tax_id: '', payment_details: ''}, client: {name: 'C', email: ''},
    project: {id: p.project_id, title: 'TDS project', version: 1}, currency: 'INR',
    line: {description: 'Work', amount: 10000}, tax: null, total: 10000,
    agreement: {total: 10000, paid_before: 0, balance_before: 10000, balance_after: 0}, payment_terms: '',
    breakdown: {total: 1000000, taxable: 1000000, heads: [], round_off: 0},
    tds: {section_2025: 'other', legacy_label: null, rate_pct: 10, base: 'taxable_value', label: 'TDS', amount: 100000, net_receivable: 900000},
  };
  await db.query("INSERT INTO scopeflow.invoices (id,owner,project_id,seq,number,version,amount,currency,issued,content) VALUES ($1,$2,$3,2,$4,1,10000,'INR',$5,$6)", [randomUUID(), uid, p.project_id, invContent.number, iso(-10), JSON.stringify(invContent)]);
  const future = iso(10).slice(0, 10);
  const res = await call(`/api/scopes/${p.project_id}/invoices/2/tds-credit`, {method: 'POST', cookie: A.cookie, body: {amount: 1000, certificate_no: 'CERT-' + tag, form: '16A', quarter: 'Q3 FY 2026-27', received: future}});
  assert.equal(res.status, 400, JSON.stringify(res.json));
  const count = (await db.query('SELECT count(*)::int AS n FROM scopeflow.tds_credits WHERE project_id=$1', [p.project_id])).rows[0].n;
  assert.equal(count, 0);
});

test('JOB-14: contact-change on phone does not store a dangling outbox reference', async () => {
  await clearLimits(db);
  const p = await project(A, 'Phone change', {approve: true});
  await db.query('UPDATE scopeflow.projects SET client_phone=$1 WHERE id=$2', ['+919876543210', p.project_id]);
  const res = await call(`/api/scopes/${p.project_id}/contact-change`, {method: 'POST', cookie: A.cookie, body: {phone: '+919876543211', reason: 'Updated number', confirm: true}});
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const row = (await db.query('SELECT notice FROM scopeflow.contact_history WHERE project_id=$1', [p.project_id])).rows[0];
  assert.equal(JSON.parse(row.notice).outbox, undefined);
});

test('MON-PAY-01 / MON-PAY-04 / JOB-05 / SEC-06: reconcile second capture, stale billing update, queued reminder bookkeeping, OTP lock status', async () => {
  const {reconcilePayments} = await import('../../lib/jobs/reconcile.ts');
  const {applyPlanUpdate} = await import('../../lib/billing.ts');
  const {sendReminders} = await import('../../lib/jobs/reminders.ts');
  const {sharedBreaker} = await import('../../lib/mail-router.ts');
  const {verifyCode} = await import('../../lib/otp-send.ts');
  const {codeHash} = await import('../../lib/otp.ts');

  // MON-PAY-04: stale event does not bump updated.
  const bOwner = 'dec30-bill-' + tag;
  const oldAt = '2026-12-01T00:00:00.000Z', newAt = '2026-12-02T00:00:00.000Z';
  await db.query("INSERT INTO scopeflow.accounts_plans (owner,plan,status,provider,provider_subscription,interval,period_end,updated,event_at) VALUES ($1,'pro','active','stripe',$2,'month',$3,$4,$5)", [bOwner, 'sub_' + tag, '2027-01-01T00:00:00.000Z', newAt, newAt]);
  const resBill = await applyPlanUpdate('stripe', 'evt_stale_' + tag, 'customer.subscription.updated', {owner: bOwner, subscription: 'sub_' + tag, customer: null, plan: 'agency', interval: 'month', status: 'active', at: oldAt});
  assert.equal(resBill.applied, false);
  assert.equal(resBill.reason, 'out_of_order');
  const updatedAfter = (await db.query('SELECT updated FROM scopeflow.accounts_plans WHERE owner=$1', [bOwner])).rows[0].updated;
  assert.equal(updatedAfter, newAt);

  // MON-PAY-01: reconcile repairs missing alert and excess_payment entry on a second capture.
  const c2 = await call('/api/scopes', {method: 'POST', cookie: A.cookie, body: scope('Second capture', {currency: 'INR'})});
  assert.equal(c2.status, 201, JSON.stringify(c2.json));
  const p2 = {project_id: c2.json.scope.project_id, token: c2.json.scope.token};
  await decide(p2.token, 'approved');
  const ordId = 'ord_sec_' + tag, pay1 = 'pay1_' + tag, pay2 = 'pay2_' + tag;
  await db.query("INSERT INTO scopeflow.payments (id,project_id,version,provider,order_id,payment_id,amount_minor,currency,status,created) VALUES ($1,$2,1,'razorpay',$3,$4,10000,'INR','paid',$5)", [randomUUID(), p2.project_id, ordId, pay1, iso()]);
  await db.query("INSERT INTO scopeflow.ledger_entries (id,project_id,seq,kind,baseline_version,actor,payload,ref,context,prev_hash,hash,created,signature) VALUES ($1,$2,1,'payment',1,'system',$3,$4,$5,repeat('0',64),repeat('b',64),$6,'kid.sig')", [
    randomUUID(), p2.project_id,
    JSON.stringify({provider: 'razorpay', purpose: 'deposit', order_id: ordId, payment_id: pay2, amount: 100, currency: 'INR'}),
    `payment:${ordId}:${pay2}`,
    JSON.stringify({second_payment_of: pay1}),
    iso(),
  ]);
  await reconcilePayments();
  const alertCount = (await db.query('SELECT count(*)::int AS n FROM scopeflow.payment_alerts WHERE dedupe=$1', [`excess:razorpay:${ordId}:${pay2}`])).rows[0].n;
  const excessCount = (await db.query('SELECT count(*)::int AS n FROM scopeflow.ledger_entries WHERE project_id=$1 AND ref=$2', [p2.project_id, `excess:${ordId}:${pay2}`])).rows[0].n;
  assert.equal(alertCount, 1);
  assert.equal(excessCount, 1);

  // JOB-05: queued reminder (provider 503) must not insert invoice_reminders before delivered.
  let mailStatus = 503;
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => { res.writeHead(mailStatus, {'Content-Type': 'application/json'}); res.end(JSON.stringify(mailStatus === 200 ? {id: 'm1'} : {message: 'down'})); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const savedEnv = {SCOPEFLOW_MAIL_FROM: process.env.SCOPEFLOW_MAIL_FROM, RESEND_API_KEY: process.env.RESEND_API_KEY, SCOPEFLOW_MAIL_API_URL_RESEND: process.env.SCOPEFLOW_MAIL_API_URL_RESEND, SCOPEFLOW_MAIL_ROUTES: process.env.SCOPEFLOW_MAIL_ROUTES};
  Object.assign(process.env, {SCOPEFLOW_MAIL_FROM: 'TEST <a@mail.example>', RESEND_API_KEY: 'ci', SCOPEFLOW_MAIL_API_URL_RESEND: `http://127.0.0.1:${srv.address().port}/mail`, SCOPEFLOW_MAIL_ROUTES: 'bulk:resend;transactional:resend;auth:resend'});
  sharedBreaker.success('resend');
  let prevRemind = [], remindOwner = null;
  try {
    // In rupees, like the invoice below: an invoice in another currency than the agreement's is not chased.
    const made = await call('/api/scopes', {method: 'POST', cookie: A.cookie, body: scope('Queued reminder', {currency: 'INR'})});
    assert.equal(made.status, 201, JSON.stringify(made.json));
    const p3 = {project_id: made.json.scope.project_id};
    await decide(made.json.scope.token, 'approved');
    const uid3 = (await db.query('SELECT owner FROM scopeflow.projects WHERE id=$1', [p3.project_id])).rows[0].owner;
    remindOwner = uid3;
    const invId = randomUUID();
    await db.query('UPDATE scopeflow.projects SET client_email=$1 WHERE id=$2', [`q-${tag}@jobs.example`, p3.project_id]);
    prevRemind = (await db.query('SELECT owner, auto_remind_days FROM scopeflow.business_profiles WHERE auto_remind_days IS NOT NULL')).rows;
    await db.query('UPDATE scopeflow.business_profiles SET auto_remind_days=NULL');
    await db.query('INSERT INTO scopeflow.business_profiles (owner,business_name,auto_remind_days,updated) VALUES ($1,$2,1,$3) ON CONFLICT (owner) DO UPDATE SET auto_remind_days=1', [uid3, 'TEST', iso()]);
    await db.query("INSERT INTO scopeflow.owner_contacts (owner,email,email_verified,updated) VALUES ($1,$2,true,$3) ON CONFLICT (owner) DO UPDATE SET email_verified=true", [uid3, `owner-${tag}@jobs.example`, iso()]);
    await db.query("INSERT INTO scopeflow.invoices (id,owner,project_id,seq,number,version,amount,currency,issued,content) VALUES ($1,$2,$3,3,$4,1,5000,'INR',$5,$6)", [invId, uid3, p3.project_id, 'Q-' + tag, iso(-30), JSON.stringify({number: 'Q-' + tag, issued: iso(-30).slice(0, 10), due: iso(-10).slice(0, 10), seller: {name: 'S', address: '', tax_id: '', payment_details: ''}, client: {name: 'C', email: ''}, project: {id: p3.project_id, title: 'Queued', version: 1}, currency: 'INR', line: {description: 'W', amount: 5000}, tax: null, total: 5000, agreement: {total: 5000, paid_before: 0, balance_before: 5000, balance_after: 0}, payment_terms: '', breakdown: {total: 500000, taxable: 500000, heads: [], round_off: 0}})]);
    const {getConnection} = await import('../../db/connection.mjs');
    const r = await sendReminders(getConnection(), {origin: base});
    assert.ok(r.queued >= 1, JSON.stringify(r));
    assert.equal((await db.query('SELECT count(*)::int AS n FROM scopeflow.invoice_reminders WHERE invoice_id=$1', [invId])).rows[0].n, 0);
  } finally {
    if (remindOwner) await db.query('UPDATE scopeflow.business_profiles SET auto_remind_days=NULL WHERE owner=$1', [remindOwner]);
    for (const row of prevRemind) await db.query('UPDATE scopeflow.business_profiles SET auto_remind_days=$2 WHERE owner=$1', [row.owner, row.auto_remind_days]);
    await new Promise(r => srv.close(r));
    for (const [k, v] of Object.entries(savedEnv)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }

  // SEC-06: verifyCode never reports 409 otp_used when an unverified OTP hits max attempts concurrently.
  const p4 = await project(A, 'OTP lock');
  const v4 = (await db.query('SELECT id FROM scopeflow.versions WHERE project_id=$1', [p4.project_id])).rows[0].id;
  const otpId = randomUUID();
  const h = await codeHash(otpId, '123456');
  await db.query("INSERT INTO scopeflow.review_otps (id,version_id,email,channel,code_hash,attempts,expires,created,action) VALUES ($1,$2,'c@example.test','email',$3,5,$4,$5,'approve')", [otpId, v4, h, iso(1), iso()]);
  const vr = await verifyCode({versionId: v4, channel: 'email', destination: 'c@example.test', cosignRole: null}, '123456');
  assert.equal(vr.status, 429);
  assert.equal((await vr.json()).code, 'otp_locked');
});
