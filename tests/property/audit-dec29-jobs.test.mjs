// The Dec 29 audit, background jobs and messages: the pure rules. The database side is in tests/ws-audit-dec29-jobs.mjs.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const [rules, mail, router, wa, hooks, sms, delivery, readiness, retention, jobs] = await Promise.all(['reminder-rules', 'mail', 'mail-router', 'whatsapp', 'mail-events', 'sms', 'notify-delivery', 'readiness', 'retention-sql', 'jobs/index'].map(f => import(`../../lib/${f}.ts`)));
const message = {subject: 's', text: 't', html: '<p>t</p>'};
const answer = (status, body = {}) => async () => new Response(JSON.stringify(body), {status});
const mailEnv = {SCOPEFLOW_MAIL_FROM: 'Test <a@mail.example>', RESEND_API_KEY: 'x', POSTMARK_SERVER_TOKEN: 'y'};

test('JOB-01: expected TDS is read in paise, so a tax of 1,000 rupees is 1,000 and never 1,00,000', () => {
  assert.equal(rules.tdsExpected({currency: 'INR', tds: {amount: 100000, rate_pct: 2}, total: 59000}), 1000);
  // The unpaid invoice of the audit: 59,000 open, 1,000 of it TDS. It is chased for the cash part.
  assert.deepEqual(rules.invoicePlan({open: 59000, tds: rules.tdsExpected({currency: 'INR', tds: {amount: 100000}}), status: 'open'}), {kind: 'payment', chase: 58000});
});

test('JOB-07: a queued notice is tried again after a failure or a sending limit, and not for ever', () => {
  const now = Date.parse('2026-12-29T10:00:00Z'), e = {attempts: 1, created: '2026-12-29T09:59:00Z'};
  for (const status of ['sent', 'dev_log', 'queued', 'refused', 'suppressed', 'no_provider']) assert.equal(delivery.afterNotify({status}, e, now).status, 'done', status);
  assert.equal(delivery.afterNotify({status: 'skipped'}, e, now).status, 'skipped');
  assert.deepEqual(delivery.afterNotify({status: 'failed'}, e, now), {status: 'pending', attempts: 1, next: '2026-12-29T10:01:00.000Z'});
  assert.equal(delivery.afterNotify({status: 'failed'}, {...e, attempts: 6}, now).status, 'failed', 'six tries in all');
  assert.deepEqual(delivery.afterNotify({status: 'capped'}, e, now), {status: 'pending', attempts: 0, next: '2026-12-29T11:00:00.000Z'}, 'a limit is not a failed try');
  assert.equal(delivery.afterNotify({status: 'capped'}, {...e, created: '2026-12-25T00:00:00Z'}, now).status, 'failed', 'old news is dropped');
});

test('JOB-10: a rate limit (429) is temporary: mail goes to the next provider, WhatsApp says so', async () => {
  const configs = router.providerConfigs(mailEnv);
  await assert.rejects(mail.sendMail(configs.resend, 'c@client.example', message, 'k', {fetchImpl: answer(429, {message: 'Too many requests'})}), e => e.retryable === true && e.status === 429);
  await assert.rejects(mail.sendMail(configs.resend, 'c@client.example', message, 'k', {fetchImpl: answer(422)}), e => e.retryable === false);
  const send = (config, to, m, o) => mail.sendMail(config, to, m, o.idempotencyKey, {fetchImpl: config.provider === 'resend' ? answer(429) : answer(200, {MessageID: 'pm1', ErrorCode: 0})});
  const r = await router.routeMail({cls: 'transactional', to: 'c@client.example', message, configs, breaker: new router.CircuitBreaker(), send});
  assert.deepEqual([r.status, r.provider], ['sent', 'postmark']);
  const cloud = wa.cloudConfig({WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_ACCESS_TOKEN: 't'});
  await assert.rejects(wa.sendCloud(cloud, '+919876543210', {type: 'text', text: 'x'}, answer(429)), e => e.retryable === true);
  await assert.rejects(wa.sendCloud(cloud, '+919876543210', {type: 'text', text: 'x'}, answer(400)), e => e.retryable === false);
});

test('JOB-12: an Amazon message counts only with Amazon’s own signature over it', async () => {
  const {generateKeyPairSync, sign} = await import('node:crypto'), M = await import('../../lib/mail-events.ts');
  const pair = generateKeyPairSync('rsa', {modulusLength: 2048}), pem = pair.publicKey.export({type: 'spki', format: 'pem'}), other = generateKeyPairSync('rsa', {modulusLength: 2048}).publicKey.export({type: 'spki', format: 'pem'});
  const message = {Type: 'Notification', MessageId: 'm1', TopicArn: 'arn:t', Subject: 'Hi', Message: 'text', Timestamp: '2027-01-02T03:04:05.000Z'};
  // The text to sign, written out as Amazon documents it.
  const text = 'Message\ntext\nMessageId\nm1\nSubject\nHi\nTimestamp\n2027-01-02T03:04:05.000Z\nTopicArn\narn:t\nType\nNotification\n';
  for (const [SignatureVersion, hash] of [['1', 'RSA-SHA1'], ['2', 'RSA-SHA256']]) {
    const good = {...message, SignatureVersion, Signature: sign(hash, Buffer.from(text), pair.privateKey).toString('base64')};
    assert.equal(M.snsSignatureValid(good, pem), true);
    assert.equal(M.snsSignatureValid(good, other), false);
    for (const k of Object.keys(message)) assert.equal(M.snsSignatureValid({...good, [k]: k === 'Type' ? 'SubscriptionConfirmation' : message[k] + 'x'}, pem), false, k);
    assert.equal(M.snsSignatureValid({...good, SignatureVersion: '3'}, pem), false);
  }
  const confirm = {Type: 'SubscriptionConfirmation', MessageId: 'm', Token: 't', TopicArn: 'a', Message: 'x', SubscribeURL: 'https://sns.eu-west-1.amazonaws.com/?a', Timestamp: 'z'};
  assert.equal(M.snsSignedText(confirm), 'Message\nx\nMessageId\nm\nSubscribeURL\nhttps://sns.eu-west-1.amazonaws.com/?a\nTimestamp\nz\nToken\nt\nTopicArn\na\nType\nSubscriptionConfirmation\n');
  assert.ok(M.snsCertUrl('https://sns.ap-south-1.amazonaws.com/SimpleNotificationService-0123abcd.pem'));
  for (const url of ['http://sns.ap-south-1.amazonaws.com/SimpleNotificationService-1.pem', 'https://sns.evil.example/SimpleNotificationService-1.pem', 'https://sns.x.amazonaws.com.evil.example/SimpleNotificationService-1.pem', 'https://evil.s3.amazonaws.com/SimpleNotificationService-1.pem', 'https://sns.x.amazonaws.com/other.pem', 'https://a@sns.x.amazonaws.com/SimpleNotificationService-1.pem', 'http://127.0.0.1:9/x.pem', '', null]) assert.equal(M.snsCertUrl(url), null, String(url));
});
test('JOB-12: Postmark reports without an id are not taken for repeats of each other', () => {
  const report = extra => hooks.parsePostmark({RecordType: 'Bounce', Type: 'HardBounce', Email: 'x@y.example', ...extra});
  assert.equal(report({}).id, '');
  assert.equal(report({ID: 0, MessageID: ''}).id, '');
  assert.equal(report({ID: 42}).id, '42:Bounce');
});

test('JOB-13: a malformed WhatsApp delivery is read as far as it goes and never throws', () => {
  const good = {value: {messages: [null, 7, {id: 'wamid.1', from: '919876543210', type: 'text', text: {body: 'Hello'}}]}};
  for (const changes of [7, 'text', {a: 1}, true, null, undefined]) assert.deepEqual(wa.parseWebhook({entry: [{changes}, null, {changes: [null, good]}]}).map(m => m.id), ['wamid.1'], JSON.stringify(changes));
});

test('JOB-15: a run that did only part of its work counts as failed; the reconcile script says when it cannot run', () => {
  assert.equal(jobs.outcomeOf({sent: 3, failed: 1}), 'failed');
  for (const detail of [{sent: 3, failed: 0}, {sent: 3}, null, undefined, 'text']) assert.equal(jobs.outcomeOf(detail), 'ok');
  const r = spawnSync(process.execPath, ['scripts/reconcile-payments.mjs'], {encoding: 'utf8', env: {PATH: process.env.PATH}});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /SCOPEFLOW_CRON_SECRET/);
});

test('JOB-16: after the cooldown one failed trial opens the breaker again; a success closes it', () => {
  let t = 0;
  const b = new router.CircuitBreaker(3, 1000, () => t);
  for (let i = 0; i < 3; i++) b.failure('ses');
  assert.equal(b.isOpen('ses'), true);
  t = 1001; assert.equal(b.isOpen('ses'), false, 'one trial');
  b.failure('ses'); assert.equal(b.isOpen('ses'), true, 'the trial failed');
  t = 2002; b.success('ses'); b.failure('ses'); assert.equal(b.isOpen('ses'), false, 'counting starts again');
});

test('JOB-16: basic auth needs a user name part, and a job secret at least 16 characters', () => {
  const basic = s => 'Basic ' + Buffer.from(s).toString('base64');
  assert.equal(hooks.basicPasswordValid(basic('hook:the-secret'), 'the-secret'), true);
  assert.equal(hooks.basicPasswordValid(basic(':the-secret'), 'the-secret'), true);
  assert.equal(hooks.basicPasswordValid(basic('the-secret'), 'the-secret'), false);
  const ask = secret => readiness.cronAuthorized(new Request('http://localhost/', {headers: {Authorization: 'Bearer ' + secret}}), {SCOPEFLOW_CRON_SECRET: secret});
  assert.equal(ask('short'), null);
  assert.equal(ask('long-enough-secret'), true);
  assert.equal(readiness.cronAuthorized(new Request('http://localhost/', {headers: {Authorization: 'Bearer wrong-enough-secre'}}), {SCOPEFLOW_CRON_SECRET: 'long-enough-secret'}), false);
  assert.equal(readiness.cronAuthorized(new Request('http://localhost/', {headers: {Authorization: 'Bearer long-enough-secret'}}), {SCOPEFLOW_CRON_SECRET: 'long-enough-secret', SCOPEFLOW_ADMIN_TOKEN: 'another-admin-token'}), true, 'the operator token does not replace it');
});

test('JOB-16: owner text has no link however its dot is written, and a sender name no control characters', () => {
  for (const dot of ['.', '\u3002', '\uff0e', '\uff61', '\u2024']) {
    const out = mail.linkFree(`Pay at evil${dot}example now`);
    assert.equal(out, 'Pay at evil[.]example now', escape(dot));
    assert.equal(mail.linkFree(out), out);
  }
  assert.equal(mail.linkFree('完了。次の作業'), '完了。次の作業', 'an ordinary Japanese sentence stays');
  const from = mail.brandedFrom('ContractLock <a@mail.example>', 'Acme\u0000\u0007\u001b\u0085\u2028 Studio');
  assert.equal(from, '"Acme Studio via ContractLock" <a@mail.example>');
});

test('JOB-16: a code that Meta cannot deliver goes through Twilio’s WhatsApp sender when there is one', async () => {
  const env = {WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_ACCESS_TOKEN: 't', WHATSAPP_OTP_TEMPLATE: 'code'};
  const twilio = {TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_WHATSAPP_FROM: '+15550002', TWILIO_WHATSAPP_CONTENT_SID: 'HX1'};
  const calls = [];
  const fetchImpl = async url => { calls.push(new URL(url).hostname); return String(url).includes('twilio') ? new Response('{"sid":"SM1"}', {status: 201}) : new Response('{}', {status: 500}); };
  const sent = await sms.sendOtpMessage('whatsapp', '+919876543210', '123456', {env: {...env, ...twilio}, fetchImpl});
  assert.equal(sent.provider, 'twilio');
  assert.deepEqual(calls, ['graph.facebook.com', 'api.twilio.com']);
  await assert.rejects(sms.sendOtpMessage('whatsapp', '+919876543210', '123456', {env, fetchImpl}), sms.OtpTransportError);
});

test('JOB-16: the lists of expired projects can be read page by page', () => {
  for (const q of [retention.expiredDraftsQuery(null, '2026-12-29T00:00:00Z', 7), retention.expiredTombstonesQuery('2026-12-29T00:00:00Z', 7)]) assert.match(q[0], /, (p\.)?id LIMIT 500 OFFSET 7$/);
});
