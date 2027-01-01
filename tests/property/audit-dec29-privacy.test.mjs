// Audit of 2026-12-29, sign-in, tokens, uploads and API boundaries: the parts that need no server.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {crc32} from '../../lib/zip.ts';

const image = await import('../../lib/image.ts');
const inbound = await import('../../lib/inbound.ts');
const dispute = await import('../../lib/dispute.ts');
const oauth = await import('../../lib/oauth.ts');
const limit = await import('../../lib/body-limit.ts');
const origin = await import('../../lib/origin.ts');
const {leegality} = await import('../../lib/esign/leegality.ts');

// ---- SEC-03 ----------------------------------------------------------------------------------------
const u32 = n => Buffer.from([n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255]);
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); return Buffer.concat([u32(data.length), body, u32(crc32(body))]); };
/** An 8-bit grey PNG of the given size whose picture data unpacks to `raw`. */
const png = (width, height, raw) => Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', Buffer.concat([u32(width), u32(height), Buffer.from([8, 0, 0, 0, 0])])), chunk('IDAT', deflateSync(raw, {level: 9})), chunk('IEND', Buffer.alloc(0))]);
const dataUrl = bytes => 'data:image/png;base64,' + bytes.toString('base64');

test('SEC-03: a small PNG that unpacks to 100 MB is refused without unpacking it', () => {
  const bomb = png(1, 1, Buffer.alloc(100_000_000));
  assert.ok(bomb.length < image.LOGO_MAX_BYTES, 'it passes the file size check');
  assert.throws(() => image.parseLogo(dataUrl(bomb)), image.ImageError);
  // An ordinary logo, and one with a few extra bytes after the picture, still work.
  assert.equal(image.parseLogo(dataUrl(png(20, 10, Buffer.alloc(210)))).width, 20);
  assert.equal(image.parseLogo(dataUrl(png(20, 10, Buffer.alloc(260)))).height, 10);
});
test('SEC-03: a saved logo is served from its bytes, and anything else is not served', () => {
  const file = png(20, 10, Buffer.alloc(210)), logo = image.storedLogo(dataUrl(file));
  assert.equal(logo.mime, 'image/png');
  assert.deepEqual(Buffer.from(logo.bytes), file);
  assert.equal(image.storedLogo('data:text/html;base64,PGI+'), null);
});

// ---- SEC-05 ----------------------------------------------------------------------------------------
test('SEC-05: a DMARC fail is a fail, whoever else signed the mail', () => {
  assert.equal(inbound.authOutcome({dmarc: 'fail', dkim: 'pass', spf: 'fail'}), 'fail');
  assert.equal(inbound.authOutcome({dmarc: 'fail', dkim: 'pass', spf: 'pass'}), 'fail');
  assert.equal(inbound.authOutcome({dmarc: 'pass', dkim: 'pass', spf: 'fail'}), 'pass', 'an ordinary auto-forward');
});
test('SEC-05: only the receiving server’s own result counts, never one the sender wrote below it', () => {
  const read = (...headers) => inbound.authVerdicts({Headers: headers.map(([Name, Value]) => ({Name, Value}))});
  const real = ['Authentication-Results', 'mx.example; spf=none; dkim=none'], forged = ['Authentication-Results', 'mx.example; spf=pass; dkim=pass; dmarc=pass'];
  assert.notEqual(inbound.authOutcome(read(real, forged)), 'pass');
  assert.deepEqual(read(['Authentication-Results', 'mx.example; spf=pass'], forged), {spf: 'pass', dkim: null, dmarc: null});
  assert.equal(inbound.authOutcome(read(['ARC-Authentication-Results', 'i=1; mx.example; dkim=pass; dmarc=pass'])), 'unknown');
  assert.equal(inbound.authOutcome(read(['Received-SPF', 'pass'], ['Authentication-Results', 'mx; dkim=fail header.d=list.example; dkim=pass header.d=client.example; dmarc=pass'])), 'pass', 'one good signature of two');
});
test('SEC-05: without a DMARC result, a pass counts only for the domain in the From address', () => {
  const outcome = (from, value, more = {}, name = 'Authentication-Results') => inbound.authOutcome(inbound.parseInbound({From: from, To: 'scope-x@in.example', TextBody: 'x', Headers: value ? [{Name: name, Value: value}] : [], ...more}).auth);
  const client = 'Ann <ann@client.example>';
  for (const [value, expected, why] of [
    ['mx.example; spf=pass smtp.mailfrom=ann@client.example', 'pass', 'its own return address'],
    ['mx.example; spf=pass smtp.mailfrom=bounce.client.example', 'pass', 'a return address below it'],
    ['mx.example; spf=none; dkim=pass header.d=client.example', 'pass', 'its own signature'],
    ['mx.example; spf=none; dkim=pass header.i=@client.example', 'pass', 'the same, named the other way'],
    ['mx.example; spf=pass smtp.mailfrom=eve@evil.example', 'unknown', 'somebody else’s return address'],
    ['mx.example; dkim=pass header.d=evil.example', 'unknown', 'somebody else’s signature'],
    ['mx.example; dkim=fail header.d=client.example; dkim=pass header.d=evil.example', 'unknown', 'the good signature is not the client’s'],
    ['mx.example; spf=pass smtp.mailfrom="x smtp.mailfrom=client.example"@evil.example', 'unknown', 'header syntax in the return address'],
    ['mx.example; spf=pass smtp.mailfrom=eve@notclient.example', 'unknown', 'only the end is the same'],
    ['mx.example; dkim=pass header.d=example', 'unknown', 'a whole top-level domain'],
    ['mx.example; spf=pass; dkim=pass', 'unknown', 'nobody is named'],
    ['mx.example; spf=pass smtp.mailfrom=eve@evil.example; dmarc=pass', 'pass', 'DMARC vouches for From'],
  ]) assert.equal(outcome(client, value), expected, why);
  const spf = v => outcome(client, v, {}, 'Received-SPF');
  assert.equal(spf('Pass (sender SPF authorized) identity=mailfrom; client-ip=192.0.2.1; helo=mail.client.example; envelope-from=ann@client.example; receiver=x'), 'pass', 'as Postmark writes it');
  assert.equal(spf('Pass (ok) helo=envelope-from=client.example; envelope-from="envelope-from=ann@client.example;"@evil.example'), 'unknown');
  assert.equal(outcome(client, null, {receipt: {spfVerdict: {status: 'PASS'}}, mail: {source: 'ann@client.example'}}), 'pass', 'as SES writes it');
  assert.equal(outcome(client, null, {receipt: {spfVerdict: {status: 'PASS'}}, mail: {source: 'eve@evil.example'}}), 'unknown');
});

// ---- SEC-07 ----------------------------------------------------------------------------------------
test('SEC-07: text in the dispute pack’s CSV files never runs as a formula; numbers stay numbers', () => {
  for (const start of ['=1+1', '+1', '-1+cmd', '@SUM(A1)', '\tx']) assert.equal(dispute.csvCell(start), "'" + start);
  assert.equal(dispute.csvCell('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`);
  assert.equal(dispute.csvCell('a\rb'), '"a\rb"');
  assert.equal(dispute.csv([['Brass handles', -500, null, true, 'a,b']]), 'Brass handles,-500,,true,"a,b"\n');
});

// ---- SEC-08 ----------------------------------------------------------------------------------------
test('SEC-08: a signing address that is not https is refused', async t => {
  const provider = leegality({LEEGALITY_AUTH_TOKEN: 't', LEEGALITY_PRIVATE_SALT: 's'});
  const request = {project_id: 'p', version: 1, title: 'T', pdf: new Uint8Array(1), signer: {name: 'A', email: null, phone: null}, callback_url: 'https://app.example/cb', return_url: 'https://app.example/esign/done'};
  let signUrl;
  t.mock.method(globalThis, 'fetch', async () => Response.json({data: {documentId: 'd1', invitees: [{signUrl}]}}));
  for (signUrl of ['http://sign.example/x', 'javascript:alert(1)', 'nonsense']) await assert.rejects(provider.create(request), /did not accept/);
  signUrl = 'https://sign.example/x';
  assert.deepEqual(await provider.create(request), {document_id: 'd1', signing_url: signUrl});
});

// ---- SEC-10 ----------------------------------------------------------------------------------------
test('SEC-10: a reserved name written with look-alike letters is still reserved', () => {
  const evil = ['https://evil.example/cb'], refused = name => oauth.reservedNameViolation(name, evil, {APP_URL: 'https://app.example'}) !== null;
  for (const name of ['ChatGPT', 'СhatGPT', 'ChаtGРТ', 'Clаude', 'СӀаυԁе', 'Cla\u0301ude helper', 'CIaude', 'Ope\u0578AI', 'ΑnthrοpiϲAI', 'ＣontractLock', 'Contra\u0188tLock']) assert.ok(refused(name), name);
  for (const name of ['Asha’s planner', 'Клиент', 'வேலை உதவி', '合同助手工具软件应用', 'Cloud notes', 'Open studio', 'Contract helper']) assert.ok(!refused(name), name);
  assert.equal(oauth.reservedNameViolation('Claude', ['https://claude.ai/cb'], {}), null, 'the real one, from its own domain');
});

// ---- SEC-11 ----------------------------------------------------------------------------------------
test('SEC-11: packs of one account are built one after another, and a failed one does not block the next', async () => {
  const {oneAtATime} = await import('../../lib/one-at-a-time.ts');
  let running = 0, most = 0;
  const job = fail => async () => { most = Math.max(most, ++running); await new Promise(r => setTimeout(r, 5)); running--; if (fail) throw new Error('x'); return 'done'; };
  const results = await Promise.allSettled([oneAtATime('a', job(true)), oneAtATime('a', job()), oneAtATime('a', job())]);
  assert.equal(most, 1);
  assert.deepEqual(results.map(r => r.status), ['rejected', 'fulfilled', 'fulfilled']);
  most = 0;
  await Promise.all([oneAtATime('a', job()), oneAtATime('b', job())]);
  assert.equal(most, 2, 'different accounts do not wait for each other');
});

// ---- SEC-12 ----------------------------------------------------------------------------------------
test('SEC-12: a NUL character is refused in a key as in a value, and left out of a message somebody sent', () => {
  for (const bad of ['{"a\\u0000":1}', '{"x":{"\\u0000":[]}}', '["\\u0000"]']) assert.throws(() => limit.parseJson(bad), SyntaxError, bad);
  assert.deepEqual(limit.parseJson('{"a":"\\\\u0000"}'), {a: '\\u0000'}, 'the six characters written out are fine');
  assert.deepEqual(limit.parseMessageJson('{"text":"Hel\\u0000lo","n":[1,"\\\\u0000"]}'), {text: 'Hello', n: [1, '\\u0000']});
});
test('SEC-12: a token request that is not an object is bad input, not a crash', async () => {
  const send = body => oauth.readForm(new Request('https://app.example/oauth/token', {method: 'POST', headers: {'Content-Type': 'application/json'}, body}));
  for (const body of ['null', '[]', '"x"', '{"code\\u0000":"x"}']) await assert.rejects(send(body), SyntaxError, body);
  assert.equal((await send('{"grant_type":"refresh_token"}')).get('grant_type'), 'refresh_token');
});

// ---- SEC-13 ----------------------------------------------------------------------------------------
test('SEC-13: malformed percent-encoding in Basic client authentication fails the authentication', async () => {
  const request = new Request('https://app.example/oauth/token', {method: 'POST', headers: {Authorization: 'Basic ' + Buffer.from('%E0:secret').toString('base64')}});
  assert.equal(await oauth.authenticateClient(request, new URLSearchParams()), null);
});
test('SEC-13: a client address with a password in it is not fetched, and remembered clients are bounded', async t => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async url => { seen.push(String(url)); return Response.json({client_id: String(url), client_name: 'App', redirect_uris: ['https://chatgpt.com/cb'], token_endpoint_auth_method: 'none'}); });
  assert.equal(await oauth.getClient('https://:pw@chatgpt.com/client.json'), null);
  assert.equal(seen.length, 0);
  const first = 'https://chatgpt.com/client.json?n=0';
  for (let n = 0; n < 150; n++) assert.equal((await oauth.getClient('https://chatgpt.com/client.json?n=' + n))?.kind, 'cimd');
  await oauth.getClient('https://chatgpt.com/client.json?n=149');
  assert.equal(seen.length, 150, 'a recent client is remembered');
  await oauth.getClient(first);
  assert.equal(seen.length, 151, 'the oldest made room');
});
test('SEC-13: tax, address and UPI details of the client never reach a connected app', async () => {
  const {withoutIdentity} = await import('../../lib/mcp-money.ts');
  assert.deepEqual(withoutIdentity({invoices: [{number: 'INV-1', amount: 5, buyer: {name: 'Acme', gstin: '29AAAAA0000A1Z5', address: 'x'}, client_gstin: 'x', upi: 'a@b', vpa: 'a@b'}]}), {invoices: [{number: 'INV-1', amount: 5, buyer: {name: 'Acme'}}]});
});

// ---- VSYS-03 / VSYS-04 -----------------------------------------------------------------------------
test('VSYS-03: a credential that may only read cannot keep, ask or upload anything', async () => {
  const {asInternal} = await import('../../lib/server.ts');
  const reader = (path, body) => asInternal(new Request('http://localhost' + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body}), {user: 'u', via: 'oauth', scopes: ['scopes:read']});
  const ctx = {params: Promise.resolve({id: 'p'})};
  const files = await import('../../app/api/side-files/route.ts'), ask = await import('../../app/api/side-ask/route.ts'), side = await import('../../app/api/scopes/[id]/side/route.ts');
  assert.equal((await files.POST(reader('/api/side-files?project=p&name=a.jpg', 'x'))).status, 403);
  assert.equal((await ask.POST(reader('/api/side-ask', '{}'))).status, 403);
  assert.equal((await side.POST(reader('/api/scopes/p/side', '{}'), ctx)).status, 403);
});
test('VSYS-04: an upload sent to another public host is turned away like any other API call', async () => {
  const env = {APP_URL: 'https://app.example'}, to = host => origin.misdirected(new Request('http://0.0.0.0:3000/api/side-files?project=p', {method: 'POST', headers: {host}}), env);
  const refused = to('old-name.onrender.com');
  assert.equal(refused.status, 421);
  assert.equal((await refused.json()).canonical_url, 'https://app.example/api/side-files?project=p');
  assert.equal(to('app.example'), null);
  const saved = process.env.APP_URL; process.env.APP_URL = env.APP_URL;
  try {
    const {POST} = await import('../../app/api/side-files/route.ts');
    assert.equal((await POST(new Request('http://0.0.0.0:3000/api/side-files?project=p&name=a', {method: 'POST', headers: {host: 'old-name.onrender.com'}, body: 'x'}))).status, 421);
  } finally { if (saved === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved; }
});

// ---- VER-03 ----------------------------------------------------------------------------------------
test('VER-03: a countersigner’s page sends no referrer and is never indexed', async () => {
  const {default: config} = await import('../../next.config.ts');
  const sent = (await config.headers()).filter(h => h.source === '/cosign/:token*').flatMap(h => h.headers.map(x => [x.key, x.value]));
  assert.deepEqual(Object.fromEntries(sent), {'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow'});
});
