// Signing with a key that never leaves Google Cloud KMS. The app runs on Cloud Run, so the service's own
// identity signs in to KMS; there is no key file to leak. Setup steps: docs/signing-key.md.
//
//   SCOPEFLOW_SIGNING_KMS_KEY     projects/P/locations/L/keyRings/R/cryptoKeys/K/cryptoKeyVersions/N
//                                 (algorithm EC_SIGN_ED25519: PureEdDSA over the message itself, the same
//                                 signature lib/signing.ts makes with a secret)
//   SCOPEFLOW_SIGNING_PUBLIC_KEY  its public half (base64url x), printed by `npm run signing-key`. It is
//                                 configured, not fetched, so checking a record never waits on KMS and a
//                                 key swapped inside KMS is noticed at the first signature.
type Env = Record<string, string | undefined>;
export type KmsConfig = {key: string; publicKey: string; url: string; emulator: boolean};
const NAME = /^projects\/[\w:.-]+\/locations\/[\w-]+\/keyRings\/[\w-]+\/cryptoKeys\/[\w-]+\/cryptoKeyVersions\/\d+$/;

/** A stand-in for tests, accepted only when the app itself runs on this machine. */
function emulator(env: Env) {
  const url = env.SCOPEFLOW_KMS_EMULATOR?.trim();
  if (!url || env.RENDER || env.K_SERVICE || env.CLOUD_RUN_JOB || env.FLY_APP_NAME || env.RAILWAY_ENVIRONMENT) return null;
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.APP_URL ?? '').hostname) ? url.replace(/\/$/, '') : null; } catch { return null; }
}
export function kmsConfig(env: Env = process.env): KmsConfig | null {
  const key = env.SCOPEFLOW_SIGNING_KMS_KEY?.trim(), publicKey = env.SCOPEFLOW_SIGNING_PUBLIC_KEY?.trim();
  if (!key || !publicKey || !NAME.test(key)) return null;
  const local = emulator(env);
  return {key, publicKey, url: local ?? 'https://cloudkms.googleapis.com', emulator: !!local};
}

let token: {value: string; until: number} | null = null;
async function accessToken() {
  if (token && token.until > Date.now() + 60_000) return token.value;
  const {applicationDefault} = await import('firebase-admin/app');
  const t = await applicationDefault().getAccessToken();
  token = {value: t.access_token, until: Date.now() + t.expires_in * 1000};
  return token.value;
}

/** Asks KMS for an Ed25519 signature over `message`. One retry: a signature is safe to ask for twice. */
export async function kmsSign(config: KmsConfig, message: Uint8Array, {fetchImpl = fetch, getToken = accessToken}: {fetchImpl?: typeof fetch; getToken?: () => Promise<string>} = {}): Promise<Buffer> {
  const authorization = config.emulator ? 'Bearer local' : 'Bearer ' + await getToken();
  let last = 'no answer';
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetchImpl(`${config.url}/v1/${config.key}:asymmetricSign`, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: authorization}, body: JSON.stringify({data: Buffer.from(message).toString('base64')}), signal: AbortSignal.timeout(8000)});
    } catch { last = 'no answer'; continue; }
    if (response.ok) {
      const {signature} = await response.json() as {signature?: string};
      const bytes = Buffer.from(signature ?? '', 'base64');
      if (bytes.length !== 64) throw new Error('KMS answered without an Ed25519 signature; the key must use EC_SIGN_ED25519.');
      return bytes;
    }
    last = 'HTTP ' + response.status;
    if (response.status < 500 && response.status !== 429) break;
  }
  throw new Error('KMS: ' + last);
}
