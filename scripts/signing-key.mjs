// Prints the public half of a signing key, in the form the app's variables take. Never prints a secret.
//   npm run signing-key -- kms-public.pem     the PEM from `gcloud kms keys versions get-public-key`:
//                                             use as SCOPEFLOW_SIGNING_PUBLIC_KEY
//   npm run signing-key -- --from-secret      reads the current SCOPEFLOW_SIGNING_SECRET from the
//                                             environment: use in SCOPEFLOW_SIGNING_RETIRED_KEYS once the
//                                             secret itself is no longer needed
// Steps: docs/signing-key.md.
import {createHash, createPublicKey, hkdfSync, createPrivateKey} from 'node:crypto';
import {readFileSync} from 'node:fs';

const fail = message => { console.error(message); process.exit(1); };
const [arg] = process.argv.slice(2);
let key;
if (arg === '--from-secret') {
  const secret = process.env.SCOPEFLOW_SIGNING_SECRET ?? '';
  if (secret.length < 32) fail('Set SCOPEFLOW_SIGNING_SECRET (at least 32 characters) in the environment first.');
  // The same derivation as lib/signing.ts derive().
  const seed = Buffer.from(hkdfSync('sha256', secret, 'scopeflow', 'scopeflow-record-signing-v1', 32));
  key = createPublicKey(createPrivateKey({key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8'}));
} else if (arg) {
  try { key = createPublicKey(readFileSync(arg, 'utf8')); } catch { fail(`${arg} is not a public key in PEM form.`); }
} else fail('Usage: npm run signing-key -- <public-key.pem> | --from-secret');
if (key.asymmetricKeyType !== 'ed25519') fail(`This is an ${key.asymmetricKeyType} key. Create the KMS key with the algorithm EC_SIGN_ED25519.`);
const {x} = key.export({format: 'jwk'});
console.log(JSON.stringify({public_key: x, key_id: createHash('sha256').update(x).digest('hex').slice(0, 16)}, null, 1));
