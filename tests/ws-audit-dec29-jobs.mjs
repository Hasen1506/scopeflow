// The Dec 29 audit, background jobs and messages: what happens in the database when providers fail, servers
// die and two senders meet. The jobs and webhooks run in this process against the disposable local database;
// the only "provider" is the double below, so nothing is ever sent. Local-only.
import './support/ts-resolve.mjs';
import {test, before, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn, spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {signIn, ack, requireLocalDatabase} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
requireLocalDatabase();

// ---- The provider double -------------------------------------------------------------------------
const log = [];
const mode = {mail: 200, delay: 0};
const double = createServer((req, res) => {
  let raw = ''; req.on('data', c => { raw += c; });
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null, kind = req.url.startsWith('/mail') ? 'mail' : req.url.startsWith('/wa') ? 'wa' : 'other';
    const status = kind === 'mail' ? mode.mail : kind === 'other' ? 500 : 200;
    log.push({kind, url: req.url, to: body?.to?.[0], at: status, subject: body?.subject, text: body?.text, headers: body?.headers});
    setTimeout(() => { res.writeHead(status, {'Content-Type': 'application/json'}); res.end(JSON.stringify(status === 200 ? {id: 'x' + log.length, messages: [{id: 'w'}]} : {message: 'double says ' + status})); }, mode.delay);
  });
});
await new Promise(r => double.listen(0, '127.0.0.1', r));
const D = `http://127.0.0.1:${double.address().port}`;
const otpLog = process.env.SCOPEFLOW_OTP_DEV_LOG;
delete process.env.SCOPEFLOW_OTP_DEV;
Object.assign(process.env, {SCOPEFLOW_MAIL_FROM: 'ContractLock TEST <a@mail.example>', RESEND_API_KEY: 'ci', SCOPEFLOW_MAIL_API_URL_RESEND: D + '/mail', SCOPEFLOW_MAIL_ROUTES: 'bulk:resend;transactional:resend;auth:resend',
  WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_ACCESS_TOKEN: 'ci', WHATSAPP_API_URL: D + '/wa', WHATSAPP_APP_SECRET: 'jobs-ci-app-secret', SCOPEFLOW_MAIL_WEBHOOK_SECRET: 'jobs-ci-webhook-secret', SCOPEFLOW_SES_WEBHOOK_TOKEN: 'jobs-ci-ses-token'});

const {getConnection} = await import('../db/connection.mjs');
const db = getConnection();
const [{sendReminders}, outbox, {deliverNotify, drainNotifyEvents}, {sharedBreaker}, {applyRetention}, housekeeping, jobs, {runJobs}, billing, {inviteCosigners}] = await Promise.all(
  ['../lib/jobs/reminders.ts', '../lib/mail-outbox.ts', '../lib/notify-delivery.ts', '../lib/mail-router.ts', '../lib/jobs/retention.ts', '../lib/jobs/housekeeping.ts', '../lib/jobs/index.ts', '../scripts/cron.mjs', '../lib/billing.ts', '../lib/review-link.ts'].map(f => import(f)));
const mailHook = await import('../app/api/mail/events/[provider]/route.ts'), waHook = await import('../app/api/whatsapp/webhook/route.ts');

const tag = randomUUID().slice(0, 8);
let cookie, owner, n = 0;
const iso = (days = 0) => new Date(Date.now() + days * 86400_000).toISOString();
const mails = to => log.filter(l => l.kind === 'mail' && l.to === to && l.at === 200);
const tries = to => log.filter(l => l.kind === 'mail' && l.to === to);
const one = async (q, v) => (await db.unsafe(q, v))[0];
async function call(path, {method = 'GET', body} = {}) {
  const r = await fetch(base + path, {method, headers: {Origin: base, Cookie: cookie, ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)});
  return {status: r.status, data: await r.json().catch(() => null)};
}
const scope = over => ({title: 'TEST jobs', client: 'TEST Client', deliverables: '', items: [{id: 'a', title: 'Design', price: 100000}], exclusions: '', fee: 100000, currency: 'INR', tax_label: 'GST', tax_pct: 18, revisions: 1, due: '', notes: '', ...over});
async function approve(token, version = 1) {
  const r = await fetch(`${base}/api/review/${token}`, {method: 'POST', headers: {Origin: base, 'Content-Type': 'application/json'}, body: JSON.stringify(await ack(base, token, {decision: 'approved', signer: 'TEST Client', comment: '', version}))});
  assert.equal(r.status, 200, await r.text());
}
async function project({approved = true} = {}) {
  await db`DELETE FROM scopeflow.rate_limits`;
  const made = await call('/api/scopes', {method: 'POST', body: scope()});
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const {project_id: id, token} = made.data.scope;
  if (approved) await approve(token);
  const to = `client-${++n}-${tag}@jobs.example`;
  await db`UPDATE scopeflow.projects SET client_email = ${to} WHERE id = ${id}`;
  return {id, token, to};
}
let numbers = 0;
/** An issued invoice, `late` days overdue; amounts in rupees. Written directly: the API cannot backdate one. */
async function invoice(p, {total = 118000, tds = 0, late = 10, version = 1} = {}) {
  const seq = Number((await one('SELECT coalesce(max(seq),0)+1 AS s FROM scopeflow.invoices WHERE owner=$1', [owner])).s), number = `J-${tag.slice(0, 4)}-${++numbers}`, issued = iso(-late - 30), id = randomUUID();
  const content = {number, issued: issued.slice(0, 10), due: iso(-late).slice(0, 10), seller: {name: 'S', address: '', tax_id: '', payment_details: ''}, client: {name: 'TEST Client', email: ''}, project: {id: p.id, title: 'TEST jobs', version}, currency: 'INR', line: {description: 'Work', amount: 100000}, tax: null, total, agreement: {total, paid_before: 0, balance_before: total, balance_after: 0}, payment_terms: '',
    breakdown: {total: total * 100, taxable: 10000000, heads: [], round_off: 0}, ...(tds ? {tds: {section_2025: 'other', legacy_label: null, rate_pct: 10, base: 'taxable_value', label: 'TDS', amount: tds * 100, net_receivable: (total - tds) * 100}} : {})};
  await db`INSERT INTO scopeflow.invoices (id,owner,project_id,seq,number,version,amount,currency,issued,content) VALUES (${id},${owner},${p.id},${seq},${number},${version},${total},'INR',${issued},${JSON.stringify(content)})`;
  return {id, seq, number};
}
const pay = async (p, amount, version = 1) => { const r = await call(`/api/scopes/${p.id}/ledger`, {method: 'POST', body: {kind: 'payment_received', baseline_version: version, payload: {amount, method: 'upi', received: iso().slice(0, 10), reference: 'UTR' + randomUUID().slice(0, 8), note: ''}}}); assert.equal(r.status, 201, JSON.stringify(r.data)); };
const remind = () => sendReminders(db, {origin: base});
const queued = async (over = {}) => {
  const row = {id: randomUUID(), to: `row-${++n}-${tag}@jobs.example`, headers: null, attempts: 0, next: null, created: iso(), ...over};
  await db`INSERT INTO scopeflow.mail_outbox (id,event,class,recipient,recipient_domain,subject,body_text,body_html,headers,status,attempts,next_attempt,created) VALUES (${row.id},'review_link','transactional',${row.to},'jobs.example','s','t','<p>t</p>',${row.headers},'queued',${row.attempts},${row.next},${row.created})`;
  return row;
};
const state = id => one('SELECT status, attempts, next_attempt, last_error FROM scopeflow.mail_outbox WHERE id=$1', [id]);

before(async () => {
  cookie = await signIn(base, `jobs-${tag}@example.test`);
  const p = await project();
  owner = (await one('SELECT owner FROM scopeflow.projects WHERE id=$1', [p.id])).owner;
  // Other suites' owners stay out of these runs.
  await db`UPDATE scopeflow.business_profiles SET auto_remind_days = NULL`;
  await db`INSERT INTO scopeflow.business_profiles (owner,business_name,auto_remind_days,updated) VALUES (${owner},'TEST Studio',1,${iso()}) ON CONFLICT (owner) DO UPDATE SET auto_remind_days = 1`;
  await db`INSERT INTO scopeflow.owner_contacts (owner,email,email_verified,updated) VALUES (${owner},${`jobs-${tag}@example.test`},true,${iso()}) ON CONFLICT (owner) DO UPDATE SET email_verified = true`;
});
beforeEach(() => { mode.mail = 200; mode.delay = 0; sharedBreaker.success('resend'); });
after(async () => { await new Promise(r => double.close(r)); await db.end(); });

test('JOB-01: an unpaid invoice with TDS is chased for its cash part, not thanked for being paid', async () => {
  const p = await project(); await invoice(p, {tds: 10000});
  await remind();
  assert.deepEqual(mails(p.to).map(m => /₹1,08,000\.00 is still open/.test(m.text)), [true], JSON.stringify(mails(p.to)));
});

test('JOB-01: an invoice paid net of its TDS gets the certificate reminder, once', async () => {
  const p = await project(); await invoice(p, {tds: 10000, late: 330}); await pay(p, 108000);
  await remind(); await remind();
  assert.equal(mails(p.to).length, 1);
  assert.match(mails(p.to)[0].text, /TDS you deducted \(₹10,000\.00/);
});

test('JOB-02: without the unsubscribe secret the whole job fails, in the script and in the app', async () => {
  const p = await project(); await invoice(p);
  const kept = process.env.SCOPEFLOW_SIGNING_SECRET;
  delete process.env.SCOPEFLOW_SIGNING_SECRET;
  try {
    await assert.rejects(remind(), /SCOPEFLOW_MAIL_UNSUBSCRIBE_SECRET/);
    const run = spawnSync(process.execPath, ['scripts/send-reminders.mjs'], {encoding: 'utf8', env: {...process.env, APP_URL: base}});
    assert.equal(run.status, 1, run.stdout);
    assert.match(run.stderr, /SCOPEFLOW_MAIL_UNSUBSCRIBE_SECRET/);
  } finally { process.env.SCOPEFLOW_SIGNING_SECRET = kept; }
  assert.equal(tries(p.to).length, 0);
  assert.equal((await remind()).failed, 0);
  assert.equal(mails(p.to).length, 1, 'and nothing is lost for it');
});

test('JOB-02: a run in which an email was refused exits with an error', async () => {
  const p = await project(); await invoice(p);
  mode.mail = 422;
  // Not spawnSync: the provider double answers from this process.
  const child = spawn(process.execPath, ['scripts/send-reminders.mjs'], {env: {...process.env, APP_URL: base}, stdio: ['ignore', 'pipe', 'inherit']});
  let out = ''; child.stdout.on('data', c => { out += c; });
  assert.equal(await new Promise(done => child.on('close', done)), 1, out);
  assert.ok(JSON.parse(out.trim().split('\n').at(-1)).failed >= 1, out);
  assert.equal(jobs.outcomeOf(await remind()), 'failed');
  mode.mail = 200;
  assert.equal(jobs.outcomeOf(await remind()), 'ok');
  assert.equal(mails(p.to).length, 1);
});

test('JOB-03: credit notes and receipt vouchers count, as on the client’s page', async () => {
  const gone = await project(), part = await project(), advance = await project();
  const credit = async (p, i, amount, full) => db`INSERT INTO scopeflow.credit_notes (id,owner,project_id,seq,number,invoice_seq,amount_minor,taxable_minor,currency,reason,issued,content) VALUES (${randomUUID()},${owner},${p.id},${++numbers},${'CN-' + numbers},${i.seq},${amount * 100},${amount * 100},'INR','TEST',${iso()},${JSON.stringify({full})})`;
  await credit(gone, await invoice(gone), 118000, true);
  await credit(part, await invoice(part), 18000, false);
  // 50,000 was an advance with its own voucher: it does not pay this invoice.
  await pay(advance, 50000); await invoice(advance, {total: 68000});
  const entry = await one("SELECT seq FROM scopeflow.ledger_entries WHERE project_id=$1 AND kind='payment_received'", [advance.id]);
  await db`INSERT INTO scopeflow.receipt_vouchers (id,owner,project_id,seq,number,ledger_seq,amount_minor,taxable_minor,currency,issued,content) VALUES (${randomUUID()},${owner},${advance.id},${++numbers},${'RV-' + numbers},${entry.seq},5000000,5000000,'INR',${iso()},'{"currency":"INR"}') ON CONFLICT (project_id, ledger_seq) DO UPDATE SET amount_minor = 5000000`.catch(async e => { if (!/unique or exclusion|duplicate/.test(String(e))) throw e; });
  await remind();
  assert.equal(mails(gone.to).length, 0, 'a cancelled invoice is not chased');
  assert.match(mails(part.to)[0].text, /₹1,00,000\.00 is still open/);
  assert.match(mails(advance.to)[0].text, /₹68,000\.00 is still open/);
});

test('JOB-03: a newer version changes nothing about the invoice: still chased while it waits and after it is approved, less what was paid', async () => {
  const p = await project(); await invoice(p); await pay(p, 18000);
  const v2 = await call('/api/scopes/' + p.id, {method: 'POST', body: {expected_version: 1, content: scope({title: 'TEST jobs v2'}), supersede_agreement: true}});
  assert.equal(v2.status, 201, JSON.stringify(v2.data));
  // The draft itself is not what this test is about.
  await db`UPDATE scopeflow.projects SET last_sent = ${iso()}, sent_version = 2 WHERE id = ${p.id}`;
  await remind();
  assert.equal(mails(p.to).length, 1);
  assert.match(mails(p.to)[0].text, /₹1,00,000\.00 is still open/);
  assert.ok(mails(p.to)[0].text.includes('/review/' + p.token), 'the agreement in force');
  await approve(v2.data.scope.token, 2);
  await db`UPDATE scopeflow.invoice_reminders SET sent = ${iso(-3)} WHERE invoice_id IN (SELECT id FROM scopeflow.invoices WHERE project_id = ${p.id})`;
  await db`UPDATE scopeflow.mail_outbox SET created = ${iso(-3)} WHERE project_id = ${p.id}`;
  await remind();
  assert.equal(mails(p.to).length, 2);
  assert.match(mails(p.to)[1].text, /₹1,00,000\.00 is still open/);
  assert.ok(mails(p.to)[1].text.includes('/review/' + v2.data.scope.token));
});

test('JOB-03: an owner who has not confirmed their address, or is at the daily limit, sends no reminder; that is not a failure', async () => {
  const p = await project(); await invoice(p);
  await db`UPDATE scopeflow.owner_contacts SET email_verified = false WHERE owner = ${owner}`;
  try { const r = await remind(); assert.equal(r.failed, 0); assert.ok(r.skipped >= 1); } finally { await db`UPDATE scopeflow.owner_contacts SET email_verified = true WHERE owner = ${owner}`; }
  process.env.SCOPEFLOW_LIMIT_MAIL_PER_DAY = '1';
  try { const r = await remind(); assert.equal(r.failed, 0); assert.ok(r.skipped >= 1); } finally { delete process.env.SCOPEFLOW_LIMIT_MAIL_PER_DAY; }
  assert.equal(tries(p.to).length, 0);
  await remind();
  assert.equal(mails(p.to).length, 1);
});

test('JOB-04: many senders at once send a message once; a dead sender’s message goes out when its lease ends', async () => {
  const row = await queued();
  mode.delay = 150;
  await Promise.all([...Array.from({length: 8}, () => outbox.deliver(row.id)), outbox.retryDue(), outbox.retryDue()]);
  assert.equal(tries(row.to).length, 1);
  assert.deepEqual([(await state(row.id)).status, (await state(row.id)).attempts], ['sent', 1]);
  mode.delay = 0;
  const held = await queued({attempts: 1, next: new Date(Date.now() + 60_000).toISOString()}), dead = await queued({attempts: 1, next: new Date(Date.now() - 1000).toISOString()});
  await outbox.retryDue(1000);
  assert.equal(tries(held.to).length, 0, 'someone else is sending it');
  assert.equal(mails(dead.to).length, 1);
  const doomed = await queued({attempts: 6, next: iso(-1)});
  await outbox.deliver(doomed.id);
  assert.equal((await state(doomed.id)).status, 'failed', 'six interrupted tries are enough');
  assert.equal(tries(doomed.to).length, 0);
});

test('JOB-04: two reminder jobs at the same moment send each reminder once and count it once', async () => {
  const p = await project(), w = await project({approved: false}), i = await invoice(p);
  await db`UPDATE scopeflow.projects SET last_sent = ${iso(-3)}, sent_version = 1 WHERE id = ${w.id}`;
  mode.delay = 100;
  await Promise.all([remind(), remind(), remind()]);
  assert.deepEqual([tries(p.to).length, tries(w.to).length], [1, 1]);
  assert.equal(Number((await one('SELECT count(*)::int AS n FROM scopeflow.invoice_reminders WHERE invoice_id=$1', [i.id])).n), 1);
  assert.equal((await one('SELECT reminders FROM scopeflow.projects WHERE id=$1', [w.id])).reminders, 1);
});

test('JOB-05: a reminder whose provider was down is retried and arrives once; one stuck from before goes out again', async () => {
  const p = await project(), w = await project({approved: false}), stuck = await project(), s = await invoice(stuck);
  await invoice(p);
  await db`UPDATE scopeflow.projects SET last_sent = ${iso(-3)}, sent_version = 1 WHERE id = ${w.id}`;
  // As the old job left it: failed under the key of the first reminder, and nothing counted.
  await db`INSERT INTO scopeflow.mail_outbox (id,owner,project_id,event,class,recipient,recipient_domain,dedupe_key,status,attempts,created) VALUES (${randomUUID()},${owner},${stuck.id},'payment_reminder','bulk',${stuck.to},'jobs.example',${`payment_reminder:${stuck.id}:${s.seq}:1`},'failed',1,${iso(-2)})`;
  mode.mail = 503;
  await remind();
  mode.mail = 200; sharedBreaker.success('resend');
  for (const to of [p.to, w.to, stuck.to]) assert.equal(mails(to).length, 0);
  await db`UPDATE scopeflow.mail_outbox SET next_attempt = ${iso(-1)} WHERE status = 'queued' AND owner = ${owner}`;
  await outbox.retryDue(1000); await remind(); await outbox.retryDue(1000);
  for (const to of [p.to, w.to, stuck.to]) assert.equal(mails(to).length, 1, to);
  assert.match(mails(stuck.to)[0].text, /is still open/);
});

test('JOB-05: a refused reminder is tried six times, then not for a week, and never counted as sent', async () => {
  const p = await project(), i = await invoice(p);
  mode.mail = 422;
  for (let k = 0; k < 9; k++) await remind();
  assert.equal(tries(p.to).length, 6);
  assert.equal(Number((await one('SELECT count(*)::int AS n FROM scopeflow.invoice_reminders WHERE invoice_id=$1', [i.id])).n), 0);
  mode.mail = 200;
  await remind(); assert.equal(mails(p.to).length, 0);
  await db`UPDATE scopeflow.mail_outbox SET created = ${iso(-8)} WHERE project_id = ${p.id}`;
  await remind(); assert.equal(mails(p.to).length, 1);
});

test('JOB-06: two countersigners with the same role each get their invitation', async () => {
  const p = await project(), to = ['a', 'b'].map(x => `${x}-${tag}@cosign.example`);
  for (const [k, email] of to.entries()) await db`INSERT INTO scopeflow.cosign_invites (id,project_id,version,cosigner_id,role,email,token,created) VALUES (${randomUUID()},${p.id},1,${'c' + k},'Director',${email},${randomUUID()},${iso()})`;
  const ask = () => inviteCosigners(new Request(base + '/', {headers: {host: new URL(base).host}}), p.id, 1, owner, 'TEST jobs');
  await ask(); await ask();
  assert.deepEqual(to.map(x => mails(x).length), [1, 1]);
});

const event = async (p, seq) => (await one("INSERT INTO scopeflow.notify_events (event,project_id,ref,created) VALUES ('invoice_issued',$1,$2,$3) ON CONFLICT (event,project_id,ref) DO UPDATE SET status='pending', created=excluded.created RETURNING id", [p.id, String(seq), iso()])).id;
const eventState = id => one('SELECT status, attempts, next_attempt FROM scopeflow.notify_events WHERE id=$1', [id]);

test('JOB-07: a queued notice survives a sending limit, an error and a dead server, and is sent once', async () => {
  const p = await project(), i = await invoice(p), id = await event(p, i.seq), due = () => db`UPDATE scopeflow.notify_events SET next_attempt = ${iso(-1)} WHERE id = ${id}`;
  await db`UPDATE scopeflow.owner_contacts SET email_verified = false WHERE owner = ${owner}`;
  try { assert.equal((await drainNotifyEvents({projectId: p.id}))[0].status, 'capped'); } finally { await db`UPDATE scopeflow.owner_contacts SET email_verified = true WHERE owner = ${owner}`; }
  let s = await eventState(id); assert.deepEqual([s.status, s.attempts], ['pending', 0]);
  assert.deepEqual(await drainNotifyEvents({projectId: p.id}), [], 'not before it is due');
  // A server that took it and died: the lease has passed.
  await due(); await db`UPDATE scopeflow.notify_events SET attempts = 1 WHERE id = ${id}`;
  // An error while writing it.
  const env = process.env.NODE_ENV, url = process.env.APP_URL; process.env.NODE_ENV = 'production'; delete process.env.APP_URL;
  try { assert.equal((await drainNotifyEvents({projectId: p.id}))[0].status, 'failed'); } finally { process.env.APP_URL = url; if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env; }
  s = await eventState(id); assert.deepEqual([s.status, s.attempts], ['pending', 2]);
  await due();
  assert.deepEqual((await Promise.all([1, 2, 3, 4].map(() => drainNotifyEvents({projectId: p.id})))).flat().map(o => o.status), ['sent']);
  assert.equal((await eventState(id)).status, 'done');
  assert.equal(mails(p.to).length, 1);
});

test('JOB-07: a run starts nothing new once its time is up', async () => {
  const p = await project(), i = await invoice(p), id = await event(p, i.seq);
  assert.deepEqual(await drainNotifyEvents({projectId: p.id, budgetMs: -1}), []);
  assert.equal((await eventState(id)).status, 'pending');
  const row = await queued();
  assert.deepEqual(await outbox.retryDue(1000, process.env, -1), []);
  assert.equal((await state(row.id)).attempts, 0);
});

test('JOB-08: a damaged row or a missing secret stops only its own message', async () => {
  const bad = await queued({headers: '{not json', created: iso(-5)}), good = await queued();
  await outbox.retryDue(1000);
  assert.equal(mails(good.to).length, 1);
  const s = await state(bad.id); assert.deepEqual([s.status, s.attempts], ['queued', 1]);
  assert.match(s.last_error, /could not be prepared/);
  const p = await project(), i = await invoice(p), kept = process.env.SCOPEFLOW_SIGNING_SECRET;
  delete process.env.SCOPEFLOW_SIGNING_SECRET;
  try { assert.equal((await deliverNotify('payment_reminder', {project_id: p.id, data: {seq: i.seq}})).status, 'failed'); } finally { process.env.SCOPEFLOW_SIGNING_SECRET = kept; }
});

/** While `work` runs, a write that `when` describes fails in the database. */
async function failing(table, when, work, at = 'INSERT') {
  const f = 'jobs_test_' + randomUUID().slice(0, 8);
  await db.unsafe(`CREATE FUNCTION scopeflow.${f}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ${when} THEN RAISE EXCEPTION 'test outage'; END IF; RETURN ${at === 'DELETE' ? 'OLD' : 'NEW'}; END $$`);
  await db.unsafe(`CREATE TRIGGER ${f} BEFORE ${at} ON scopeflow.${table} FOR EACH ROW EXECUTE FUNCTION scopeflow.${f}()`);
  try { return await work(); } finally { await db.unsafe(`DROP FUNCTION scopeflow.${f}() CASCADE`); }
}

test('JOB-12: a bounce is processed only once its address is on the list; reports without an id count too', async () => {
  const post = (provider, body, headers = {}) => mailHook.POST(new Request(`${base}/api/mail/events/${provider}?token=jobs-ci-webhook-secret`, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from('h:jobs-ci-webhook-secret').toString('base64'), ...headers}, body: JSON.stringify(body)}), {params: Promise.resolve({provider})});
  const onList = async a => !!await outbox.suppression(a);
  const a = `bounce-a-${tag}@jobs.example`, b = `bounce-b-${tag}@jobs.example`, c = `bounce-c-${tag}@jobs.example`, bounce = {RecordType: 'Bounce', Type: 'HardBounce', ID: tag, Email: a};
  assert.equal((await failing('mail_suppressions', `NEW.address = '${a}'`, () => post('postmark', bounce))).status, 500);
  assert.equal(await onList(a), false);
  assert.deepEqual(await (await post('postmark', bounce)).json(), {received: true, suppressed: 1, reason: 'hard_bounce'});
  assert.equal(await onList(a), true);
  assert.equal((await (await post('postmark', bounce)).json()).duplicate, true);
  for (const Email of [b, c]) await post('postmark', {RecordType: 'Bounce', Type: 'HardBounce', Email});
  assert.deepEqual([await onList(b), await onList(c)], [true, true], 'without an id');
});

test('JOB-12: Amazon reports need the SES token and Amazon’s signature, and a long list counts in full', async () => {
  const {generateKeyPairSync, sign} = await import('node:crypto');
  const pair = generateKeyPairSync('rsa', {modulusLength: 2048}), pem = pair.publicKey.export({type: 'spki', format: 'pem'});
  // Amazon's address answers from here: nothing leaves this computer.
  const at = name => `https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-${name}.pem`, real = globalThis.fetch;
  globalThis.fetch = async (url, ...rest) => String(url) === at('cert') ? new Response(pem) : String(url) === at('down') ? new Response('', {status: 500}) : real(url, ...rest);
  const post = (body, token) => mailHook.POST(new Request(`${base}/api/mail/events/ses?token=${token}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}), {params: Promise.resolve({provider: 'ses'})});
  const topicArn = 'arn:aws:sns:eu-west-1:123456789012:jobs-test';
  const prevTopic = process.env.SCOPEFLOW_SES_SNS_TOPIC_ARN;
  process.env.SCOPEFLOW_SES_SNS_TOPIC_ARN = topicArn;
  const many = Array.from({length: 60}, (_, k) => ({emailAddress: `many-${k}-${tag}@jobs.example`}));
  const note = {Type: 'Notification', MessageId: 'sns-' + tag, TopicArn: topicArn, Timestamp: iso(), SignatureVersion: '2', SigningCertURL: at('cert'), Message: JSON.stringify({notificationType: 'Bounce', bounce: {bounceType: 'Permanent', bouncedRecipients: many}})};
  note.Signature = sign('RSA-SHA256', Buffer.from(`Message\n${note.Message}\nMessageId\n${note.MessageId}\nTimestamp\n${note.Timestamp}\nTopicArn\n${note.TopicArn}\nType\nNotification\n`), pair.privateKey).toString('base64');
  try {
    assert.equal((await post(note, 'jobs-ci-webhook-secret')).status, 401, 'the Postmark secret does not open this address');
    assert.equal((await post({...note, TopicArn: 'arn:aws:sns:eu-west-1:123456789012:other'}, 'jobs-ci-ses-token')).status, 403, 'wrong topic');
    for (const [why, change] of Object.entries({unsigned: {Signature: undefined}, changed: {Message: note.Message.replace('many-0-', 'else-0-')}, 'another certificate address': {SigningCertURL: 'https://sns.evil.example/SimpleNotificationService-1.pem'}})) assert.equal((await post({...note, ...change}, 'jobs-ci-ses-token')).status, 401, why);
    assert.equal((await post({...note, SigningCertURL: at('down')}, 'jobs-ci-ses-token')).status, 503, 'Amazon sends it again');
    assert.equal(await outbox.suppression(`many-0-${tag}@jobs.example`) ? 'on the list' : 'not', 'not');
    assert.equal((await (await post(note, 'jobs-ci-ses-token')).json()).suppressed, 60);
  } finally {
    globalThis.fetch = real;
    if (prevTopic === undefined) delete process.env.SCOPEFLOW_SES_SNS_TOPIC_ARN; else process.env.SCOPEFLOW_SES_SNS_TOPIC_ARN = prevTopic;
  }
});

test('JOB-13: WhatsApp messages: one that failed is answered on the next delivery, the others are not held up, and strangers get one reply', async () => {
  const linked = '91' + String(Date.now()).slice(-10), stranger = '92' + String(Date.now()).slice(-10);
  await db`INSERT INTO scopeflow.wa_links (owner,phone,verified,consent) VALUES (${'wa-' + tag},${'+' + linked},${iso()},${iso()})`;
  const deliver = messages => { const raw = JSON.stringify({entry: [{changes: 5}, {changes: [{value: {messages}}]}]}); return waHook.POST(new Request(base + '/api/whatsapp/webhook', {method: 'POST', headers: {'x-hub-signature-256': 'sha256=' + createHmac('sha256', 'jobs-ci-app-secret').update(raw).digest('hex')}, body: raw})); };
  const text = (id, from, body = 'help') => ({id, from, type: 'text', text: {body}}), sent = () => log.filter(l => l.kind === 'wa').length;
  const first = [text('wamid.x-' + tag, linked), text('wamid.y-' + tag, linked)];
  const start = sent();
  // The first reply of the delivery cannot be stored: a passing fault.
  assert.equal((await failing('wa_outbox', "(SELECT count(*) FROM scopeflow.wa_outbox WHERE to_phone = NEW.to_phone) = 0 AND NOT EXISTS (SELECT 1 FROM scopeflow.wa_seen WHERE message_id LIKE 'wamid.y-%' AND NOT done)", () => deliver(first))).status, 500);
  assert.equal((await one('SELECT done FROM scopeflow.wa_seen WHERE message_id=$1', ['wamid.y-' + tag])).done, true, 'the second was answered');
  assert.deepEqual((await (await deliver(first)).json()).results.map(r => r.kind), ['reply', 'duplicate']);
  assert.deepEqual((await (await deliver(first)).json()).results.map(r => r.kind), ['duplicate', 'duplicate']);
  // A server that died with the message in hand, two minutes ago.
  await db`INSERT INTO scopeflow.wa_seen (message_id,created,done) VALUES (${'wamid.z-' + tag},${new Date(Date.now() - 180_000).toISOString()},false)`;
  assert.deepEqual((await (await deliver([text('wamid.z-' + tag, linked)])).json()).results.map(r => r.kind), ['reply']);
  const before = sent(); assert.ok(before > start);
  assert.deepEqual((await (await deliver([text('wamid.s-' + tag, stranger)])).json()).results.map(r => r.kind), ['onboarding']);
  assert.deepEqual((await (await deliver([text('wamid.s-' + tag, stranger)])).json()).results.map(r => r.kind), ['duplicate']);
  assert.equal(sent(), before + 1);
  assert.equal(Number((await one('SELECT count(*)::int AS n FROM scopeflow.wa_seen WHERE message_id=$1', ['wamid.s-' + tag])).n), 0, 'the stranger’s message id is kept only as a hash');
});

test('JOB-14: the old address hears of a change only when it was saved, with the date where the project is', async () => {
  const p = await project(), next = `new-${tag}@jobs.example`;
  const change = () => call(`/api/scopes/${p.id}/contact-change`, {method: 'POST', body: {email: next, reason: 'TEST new contact', confirm: true}});
  const notices = async () => (await db`SELECT body_text, dedupe_key FROM scopeflow.mail_outbox WHERE project_id = ${p.id} AND event = 'contact_changed_old_address'`);
  assert.equal((await failing('contact_history', `NEW.project_id = '${p.id}'`, change)).status, 500);
  assert.equal((await notices()).length, 0, 'nothing changed, so nothing was said');
  const done = await change(); assert.equal(done.status, 200, JSON.stringify(done.data));
  const [row] = await notices();
  assert.equal(JSON.parse((await one('SELECT notice FROM scopeflow.contact_history WHERE project_id=$1', [p.id])).notice).outbox, row.dedupe_key, 'the history names the email');
  // 20:00 UTC on the 28th is the 29th in Kolkata.
  await db`UPDATE scopeflow.projects SET timezone = 'Asia/Kolkata' WHERE id = ${p.id}`;
  await deliverNotify('contact_changed_old_address', {project_id: p.id, to: p.to, data: {at: '2026-12-28T20:00:00.000Z', to_masked: 'n***@jobs.example'}});
  assert.match(mails(p.to)[0].text, /on 29 Dec(ember)? 2026|on 2026-12-29/);
});

test('JOB-15: the cron runner stops a job that hangs and leaves one that is already running alone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jobs-cron-')), hangs = join(dir, 'hangs.mjs'), marks = join(dir, 'marks.mjs'), mark = join(dir, 'ran');
  writeFileSync(hangs, 'setInterval(() => {}, 1000);\n'); writeFileSync(marks, `import {appendFileSync} from 'node:fs'; appendFileSync(${JSON.stringify(mark)}, 'x'); await new Promise(r => setTimeout(r, 400));\n`);
  const job = 'jobs-test-' + tag;
  assert.deepEqual(await runJobs([job], {scripts: {[job]: hangs}, sql: db, timeoutMs: 500}), [{job, status: 'failed', code: 1}]);
  assert.match((await one('SELECT detail FROM scopeflow.cron_runs WHERE job=$1', [job])).detail, /stopped after/);
  const both = await Promise.all([1, 2, 3].map(() => runJobs([job], {scripts: {[job]: marks}, sql: db})));
  assert.deepEqual(both.flat().map(r => r.status).sort(), ['ok', 'skipped', 'skipped']);
  assert.equal(readFileSync(mark, 'utf8'), 'x');
  // The app's own claim, held by a server that died over an hour ago, does not block for ever.
  await db`INSERT INTO scopeflow.cron_runs (id,job,started,status) VALUES (${randomUUID()},${job},${new Date(Date.now() - 61 * 60_000).toISOString()},'running')`;
  assert.equal((await runJobs([job], {scripts: {[job]: marks}, sql: db}))[0].status, 'ok');
});

test('JOB-15: two exports at the same moment send each analytics event once', async () => {
  await db`UPDATE scopeflow.analytics_events SET exported = now() WHERE exported IS NULL`;
  for (let k = 0; k < 3; k++) await db`INSERT INTO scopeflow.analytics_events (event,owner,project_id,props) VALUES (${'link_opened'},${owner},${`jobs-${tag}-` + k},'{}')`;
  Object.assign(process.env, {POSTHOG_KEY: 'phc_ci', POSTHOG_HOST: 'https://posthog.test'});
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, init) => { if (!String(url).startsWith('https://posthog.test/')) return real(url, init); await new Promise(done => setTimeout(done, 150)); sent.push(...JSON.parse(init.body).batch); return new Response('{}'); };
  try {
    const r = await Promise.all([1, 2, 3].map(() => housekeeping.exportAnalytics()));
    assert.equal(r.reduce((s, x) => s + x.exported, 0), 3);
  } finally { globalThis.fetch = real; delete process.env.POSTHOG_KEY; delete process.env.POSTHOG_HOST; }
  assert.equal(sent.length, 3);
});

test('JOB-16: unlinking and linking WhatsApp again does not give more than three codes an hour', {skip: !otpLog && 'needs SCOPEFLOW_OTP_DEV_LOG'}, async () => {
  const phone = '+9188' + String(Date.now()).slice(-8), statuses = [];
  const code = () => readFileSync(otpLog, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(l => l.email === phone).at(-1).code;
  for (let k = 0; k < 4; k++) {
    await db`DELETE FROM scopeflow.rate_limits`;
    const r = await call('/api/whatsapp/link', {method: 'POST', body: {phone, consent: true}});
    statuses.push(r.status);
    if (r.status !== 200) { assert.equal(r.data.code, 'code_limit'); break; }
    const c = code();
    assert.equal((await call('/api/whatsapp/link', {method: 'POST', body: {phone, code: c}})).status, 201);
    assert.equal((await call('/api/whatsapp/link', {method: 'POST', body: {phone, code: c}})).status, 410, 'a used code is used up');
    assert.equal((await call('/api/whatsapp/link', {method: 'DELETE'})).status, 200);
  }
  assert.deepEqual(statuses, [200, 200, 200, 429]);
});

test('JOB-16: retention redacts browser details stored without an IP address', async () => {
  const p = await project(), old = iso(-400), context = JSON.stringify({user_agent: 'TEST browser', other: 'kept'});
  await db.unsafe('ALTER TABLE scopeflow.versions DISABLE TRIGGER USER');
  try { await db`UPDATE scopeflow.versions SET decided = ${old}, decision_context = ${context} WHERE project_id = ${p.id}`; } finally { await db.unsafe('ALTER TABLE scopeflow.versions ENABLE TRIGGER USER'); }
  await applyRetention(db);
  const c = JSON.parse((await one('SELECT decision_context AS c FROM scopeflow.versions WHERE project_id=$1', [p.id])).c);
  assert.deepEqual([c.user_agent, c.other], ['redacted', 'kept']);
  const again = c.redacted_at; await applyRetention(db);
  assert.equal(JSON.parse((await one('SELECT decision_context AS c FROM scopeflow.versions WHERE project_id=$1', [p.id])).c).redacted_at, again, 'once');
});

test('JOB-16: 500 projects that cannot be deleted do not keep a later one waiting', async () => {
  const who = 'stuck-owner-' + tag;
  await db`INSERT INTO scopeflow.account_settings (owner,draft_expiry_days,updated) VALUES (${who},30,${iso()})`;
  await db`INSERT INTO scopeflow.projects (id,owner,latest,created,archived) SELECT 'stuck-' || g || '-' || ${tag}::text, ${who}, 1, ${iso(-300)}, ${iso(-200)} FROM generate_series(1,500) g`;
  await db`INSERT INTO scopeflow.projects (id,owner,latest,created,archived) VALUES (${'later-' + tag},${who},1,${iso(-300)},${iso(-100)})`;
  const quiet = console.error; console.error = () => {};
  let r;
  try { r = await failing('projects', "OLD.id LIKE 'stuck-%'", () => applyRetention(db), 'DELETE'); } finally { console.error = quiet; }
  assert.equal(r.failed, 500);
  assert.equal(jobs.outcomeOf(r), 'failed');
  assert.equal(await one('SELECT id FROM scopeflow.projects WHERE id=$1', ['later-' + tag]), undefined);
  assert.equal((await applyRetention(db)).failed, 0);
  assert.equal(await one('SELECT id FROM scopeflow.projects WHERE owner=$1', [who]), undefined);
});

test('JOB-16: replaced subscriptions that keep failing do not keep the others from being cancelled', async () => {
  await db`INSERT INTO scopeflow.billing_superseded (provider,subscription,owner,replaced_by,superseded_at) SELECT 'nowhere', 'dead-' || g || '-' || ${tag}::text, 'x', 'y', ${iso(-9)} FROM generate_series(1,200) g`;
  await db`INSERT INTO scopeflow.billing_superseded (provider,subscription,owner,replaced_by,superseded_at) VALUES ('stripe',${'sub_local_' + tag},'x','y',${iso()})`;
  const quiet = console.error; console.error = () => {};
  try { for (let k = 0; k < 30 && !(await one('SELECT cancelled_at AS c FROM scopeflow.billing_superseded WHERE subscription=$1', ['sub_local_' + tag])).c; k++) await billing.cancelSuperseded(); }
  finally { console.error = quiet; // Such rows cannot be deleted any more (VER-05); the disposable database's owner clears the fixtures.
    await db.begin(async tx => { await tx`SELECT set_config('scopeflow.allow_delete','on',true)`; await tx`DELETE FROM scopeflow.billing_superseded WHERE provider = 'nowhere'`; }); }
  assert.ok((await one('SELECT cancelled_at AS c FROM scopeflow.billing_superseded WHERE subscription=$1', ['sub_local_' + tag])).c);
});
