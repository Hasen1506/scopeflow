// Signing with a key inside Google Cloud KMS: the same signatures, checked before they are used, and no
// quiet fall-back to anything weaker when the service fails or is set up wrongly.
import '../support/fc-setup.mjs';
import '../support/property.mjs';
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {generateKeyPairSync, sign} from 'node:crypto';

const S = await import('../../lib/signing.ts');
const K = await import('../../lib/kms.ts');
const {toResponse} = await import('../../lib/errors.ts');

const inside = generateKeyPairSync('ed25519'), other = generateKeyPairSync('ed25519');
const x = k => k.publicKey.export({format: 'jwk'}).x;
const NAME = 'projects/p-1/locations/asia-south1/keyRings/records/cryptoKeys/seal/cryptoKeyVersions/1';
let answer = 'sign', calls = 0;
const server = createServer(async (req, res) => {
  calls++;
  const body = JSON.parse(Buffer.concat(await req.toArray()).toString());
  assert.equal(req.url, `/v1/${NAME}:asymmetricSign`);
  if (answer === 'down') { res.writeHead(503); return res.end(); }
  if (answer === 'denied') { res.writeHead(403); return res.end(); }
  const key = answer === 'other' ? other : inside;
  res.end(JSON.stringify({name: NAME, signature: sign(null, Buffer.from(body.data, 'base64'), key.privateKey).toString('base64')}));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
after(() => server.close());
const env = {NODE_ENV: 'production', APP_URL: 'http://localhost:5173', SCOPEFLOW_KMS_EMULATOR: `http://127.0.0.1:${server.address().port}`, SCOPEFLOW_SIGNING_KMS_KEY: NAME, SCOPEFLOW_SIGNING_PUBLIC_KEY: x(inside)};
async function withEnv(set, fn) {
  const saved = {...process.env};
  for (const k of Object.keys(process.env)) if (k.startsWith('SCOPEFLOW_')) delete process.env[k];
  Object.assign(process.env, set);
  try { return await fn(); } finally { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); }
}
const message = S.anchorMessage('a'.repeat(64));

test('a seal made inside KMS is an ordinary Ed25519 seal, checkable with the published key', () => withEnv(env, async () => {
  assert.deepEqual([S.signingStatus(), S.signingKeyPlace(), S.signingBlocked()], ['dedicated', 'cloud_kms', false]);
  answer = 'sign';
  const seal = await S.sealRecord(message);
  assert.equal(S.verifyRecordDetailed(message, seal), 'valid');
  assert.equal(S.verifyRecordDetailed(message + '!', seal), 'invalid');
  assert.equal(S.publicSigningKey().x, x(inside));
  assert.equal(S.publishedKeys()[0].kid, seal.split('.')[0]);
}));

test('records sealed with the earlier secret keep verifying once only its public key is kept', async () => {
  const secret = 'an-earlier-signing-secret-0123456789abcdef';
  const old = await withEnv({NODE_ENV: 'production', SCOPEFLOW_SIGNING_SECRET: secret}, () => S.sealRecord(message));
  await withEnv(env, () => assert.equal(S.verifyRecordDetailed(message, old), 'unknown_key'));
  await withEnv({...env, SCOPEFLOW_SIGNING_RETIRED_KEYS: S.publicKeyOfSecret(secret)}, () => assert.equal(S.verifyRecordDetailed(message, old), 'valid'));
});

test('no answer, a refusal or a signature from another key: nothing is sealed and the caller hears 503', () => withEnv({...env, SCOPEFLOW_SIGNING_SECRET: 'a-secret-that-must-not-take-over-0123456789'}, async () => {
  const quiet = console.error; console.error = () => {};
  try {
    for (answer of ['down', 'denied', 'other']) {
      calls = 0;
      const error = await S.sealRecord(message).then(() => assert.fail(answer + ' was accepted'), e => e);
      assert.equal(error.name, 'SigningFailed');
      assert.equal(calls, answer === 'down' ? 2 : 1, 'only an outage is tried again');
      const r = toResponse(error);
      assert.equal(r.status, 503);
      assert.equal((await r.json()).code, 'signing_unavailable');
    }
  } finally { console.error = quiet; answer = 'sign'; }
}));

test('a half-made KMS set-up is off, never the weaker secret; the stand-in works only on localhost', () => {
  const secret = {SCOPEFLOW_SIGNING_SECRET: 'a-secret-that-must-not-take-over-0123456789'};
  for (const broken of [{SCOPEFLOW_SIGNING_PUBLIC_KEY: ''}, {SCOPEFLOW_SIGNING_PUBLIC_KEY: 'nonsense'}, {SCOPEFLOW_SIGNING_KMS_KEY: 'projects/p/locations/l'}]) {
    const e = {...env, ...secret, ...broken};
    assert.equal(S.signingSource(e), 'off');
    assert.equal(S.signingBlocked(e), true);
  }
  assert.equal(K.kmsConfig({...env, APP_URL: 'https://contractlock.ai.studio'}).url, 'https://cloudkms.googleapis.com');
});
