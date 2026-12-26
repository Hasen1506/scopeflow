// RFC 3161 timestamps (lib/tsa.ts, lib/der.ts) against a real openssl TSA: our request is accepted,
// the token is read and its signature verified, and openssl independently verifies the same token.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fc} from '../support/property.mjs';
import {makeTsa} from '../support/tsa.mjs';

const der = await import('../../lib/der.ts');
const tsa = await import('../../lib/tsa.ts');
const authority = makeTsa();

test('DER: integers, OIDs and lengths round-trip through the parser', () => {
  fc.assert(fc.property(fc.bigInt({min: 0n, max: 2n ** 200n}), n => {
    const node = der.parse(der.int(n));
    assert.equal(node.tag, 2);
    assert.equal(BigInt('0x' + (der.hex(der.content(node)) || '0')), n);
  }));
  assert.equal(der.oidString(der.parse(der.oid('1.2.840.113549.1.9.16.1.4'))), '1.2.840.113549.1.9.16.1.4');
  const long = der.octets(new Uint8Array(70000));
  assert.equal(der.parse(long).length, 70000);
  assert.throws(() => der.parse(Uint8Array.of(0x30, 0x05, 0x01)), /beyond/);
});

test('config: off without SCOPEFLOW_TSA_URL; only http(s) URLs', () => {
  assert.equal(tsa.tsaConfig({}), null);
  assert.equal(tsa.tsaConfig({SCOPEFLOW_TSA_URL: 'ftp://x'}), null);
  assert.deepEqual(tsa.tsaConfig({SCOPEFLOW_TSA_URL: 'https://freetsa.org/tsr', SCOPEFLOW_TSA_AUTH: 'Basic abc'}), {url: 'https://freetsa.org/tsr', auth: 'Basic abc'});
});

test('a token from an RFC 3161 authority covers the fingerprint, verifies here and with openssl', async () => {
  const digest = createHash('sha256').update('scopeflow-anchor').digest('hex');
  const t = await tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, authority.fetchImpl);
  assert.equal(t.digest, digest);
  assert.equal(t.policy, '1.2.3.4.1');
  assert.match(t.tsa, /ContractLock Test TSA/);
  assert.ok(Math.abs(Date.parse(t.gen_time) - Date.now()) < 120000, t.gen_time);
  assert.ok(tsa.verifyToken(t.token));
  assert.ok(authority.opensslVerify(t.token, digest), 'openssl ts -verify accepts the token');
  assert.ok(!authority.opensslVerify(t.token, digest.replace(/^./, c => c === 'a' ? 'b' : 'a')), 'and rejects another fingerprint');
  assert.throws(() => tsa.readToken(t.token, '0'.repeat(64)), /different fingerprint/);
  // Any flipped byte in the signed content breaks our signature check.
  const tampered = Uint8Array.from(t.token);
  const at = Buffer.from(tampered).indexOf(Buffer.from(digest, 'hex'));
  tampered[at] ^= 1;
  assert.equal(tsa.verifyToken(tampered), false);
});

// Anyone can make a certificate that says "timestamping" and sign any date with it. Such a token used to
// count as valid, so whoever runs the database could have dated a rewritten record to the past.
test('a token counts only when its authority leads to a certificate authority this server trusts', async () => {
  const digest = createHash('sha256').update('scopeflow-anchor').digest('hex');
  const own = await tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, authority.fetchImpl);
  assert.equal(tsa.verifyToken(own.token), true, 'the signature itself is fine');
  assert.equal(tsa.authorityTrusted(own.token, {}), false, 'a made-up authority is not believed');
  assert.equal(tsa.authorityTrusted(own.token, {SCOPEFLOW_TSA_CA: authority.cert}), true, 'unless the operator names it');
  // Real answers of two public authorities to the same request (recorded 25 December 2026).
  const fixture = name => new Uint8Array(readFileSync(new URL(`../fixtures/tsa/${name}.der`, import.meta.url)));
  const recorded = createHash('sha256').update('contractlock-test-fixture').digest('hex');
  for (const name of ['digicert', 'freetsa']) {
    assert.equal(tsa.readToken(fixture(name), recorded).gen_time.slice(0, 10), '2026-12-25');
    assert.equal(tsa.verifyToken(fixture(name)), true, name);
  }
  assert.match(tsa.readToken(fixture('digicert')).tsa, /DigiCert/);
  assert.equal(tsa.authorityTrusted(fixture('digicert'), {}), true, 'DigiCert leads to a public root');
  assert.equal(tsa.authorityTrusted(fixture('freetsa'), {}), false, 'FreeTSA is its own root: SCOPEFLOW_TSA_CA is needed');
});

test('a public server has a witness without any set-up; tests and local servers never call one', () => {
  assert.equal(tsa.tsaConfig({NODE_ENV: 'production', APP_URL: 'https://contractlock.ai.studio'}).url, tsa.DEFAULT_TSA);
  assert.equal(tsa.tsaConfig({NODE_ENV: 'production', APP_URL: 'https://contractlock.ai.studio', SCOPEFLOW_TSA_URL: 'off'}), null);
  assert.equal(tsa.tsaConfig({NODE_ENV: 'production', APP_URL: 'http://localhost:5173'}), null);
  assert.equal(tsa.tsaConfig({NODE_ENV: 'development', APP_URL: 'https://contractlock.ai.studio'}), null);
});

test('authority failures become safe TsaErrors', async () => {
  const digest = 'ab'.repeat(32);
  await assert.rejects(tsa.requestTimestamp(digest, null), /No timestamp authority/);
  await assert.rejects(tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, async () => { throw new Error('ECONNRESET'); }), /could not be reached/);
  await assert.rejects(tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, async () => new Response('no', {status: 500})), /HTTP 500/);
  await assert.rejects(tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, async () => new Response(Uint8Array.of(1, 2, 3))), /unreadable|did not grant/);
});
