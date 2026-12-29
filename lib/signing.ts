import {createHash, createPrivateKey, createPublicKey, hkdfSync, sign, verify, type KeyObject} from 'node:crypto';
import {kmsConfig, kmsSign} from './kms';

// SF-04: server signatures over every decision anchor and ledger entry hash.
//
// The signing key never lives in the database. It is one of:
//  * a key inside Google Cloud KMS (SCOPEFLOW_SIGNING_KMS_KEY, lib/kms.ts): nobody can copy it, and
//    Google logs each use. This is the stronger choice;
//  * a key derived from SCOPEFLOW_SIGNING_SECRET (at least 32 characters).
// Both make the same Ed25519 signatures, so records made with one keep verifying after moving to the
// other: list the earlier public key in SCOPEFLOW_SIGNING_RETIRED_KEYS and destroy the old secret.
// Someone who can rewrite rows and recompute the hash chain still cannot produce valid signatures, so
// the server and the client review page both detect the tampering. The public keys are published at
// /api/signing-key so a saved receipt can be checked independently.

const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex');
type PublicKey = {publicKey: KeyObject; x: string; kid: string};
type PrivateKey = PublicKey & {privateKey: KeyObject};
const derived = new Map<string, PrivateKey>();
const imported = new Map<string, PublicKey | null>();
const kidOf = (x: string) => createHash('sha256').update(x).digest('hex').slice(0, 16);

function derive(secret: string): PrivateKey {
  const known = derived.get(secret);
  if (known) return known;
  const seed = Buffer.from(hkdfSync('sha256', secret, 'scopeflow', 'scopeflow-record-signing-v1', 32));
  const privateKey = createPrivateKey({key: Buffer.concat([PKCS8_ED25519, seed]), format: 'der', type: 'pkcs8'});
  const publicKey = createPublicKey(privateKey);
  const x = (publicKey.export({format: 'jwk'}) as {x: string}).x;
  const key = {privateKey, publicKey, x, kid: kidOf(x)};
  derived.set(secret, key);
  return key;
}
/** An Ed25519 public key from its base64url `x`, or null when it is not one. */
function fromPublic(x: string): PublicKey | null {
  if (imported.has(x)) return imported.get(x)!;
  let key: PublicKey | null = null;
  try { if (/^[A-Za-z0-9_-]{43}$/.test(x)) key = {publicKey: createPublicKey({key: {kty: 'OKP', crv: 'Ed25519', x}, format: 'jwk'}), x, kid: kidOf(x)}; } catch { key = null; }
  imported.set(x, key);
  return key;
}
const usable = (value: string | undefined): value is string => !!value && value.length >= 32;
type Env = Record<string, string | undefined>;
/** The Cloud KMS key and its public half, when both are set and readable. */
function kmsKey(env: Env) {
  const config = kmsConfig(env), key = config ? fromPublic(config.publicKey) : null;
  return config && key ? {config, key} : null;
}
/** Where new signatures come from. A half-configured KMS key counts as off, never as the weaker secret. */
export function signingSource(env: Env = process.env): 'dedicated' | 'off' {
  if (env.SCOPEFLOW_SIGNING_KMS_KEY?.trim()) return kmsKey(env) ? 'dedicated' : 'off';
  return usable(env.SCOPEFLOW_SIGNING_SECRET) ? 'dedicated' : 'off';
}
/** Which kind of key signs, for the setup check: a copyable secret, or a key nobody can take out. */
export function signingKeyPlace(env: Env = process.env): 'cloud_kms' | 'secret' | 'none' {
  return signingSource(env) === 'off' ? 'none' : env.SCOPEFLOW_SIGNING_KMS_KEY?.trim() ? 'cloud_kms' : 'secret';
}
/**
 * C1: the signing status. `previous_only` means only retired keys are set (records still verify,
 * nothing new can be sealed). In production anything but `dedicated` fails closed (signingBlocked).
 */
export function signingStatus(env: Env = process.env): 'dedicated' | 'previous_only' | 'off' {
  if (signingSource(env) === 'dedicated') return 'dedicated';
  return verificationKeys(env).size ? 'previous_only' : 'off';
}
/** C1: true when a new record must not be created because it could not be sealed. */
export function signingBlocked(env: Env = process.env) {
  return env.NODE_ENV === 'production' && signingStatus(env) !== 'dedicated';
}
type Trust = 'current' | 'legacy';
/**
 * C6: keys accepted for verification, by key id: the current key, retired secrets
 * (SCOPEFLOW_SIGNING_SECRET_PREVIOUS) and retired public keys (SCOPEFLOW_SIGNING_RETIRED_KEYS), all
 * comma-separated and fully trusted, so rotation never looks like tampering. A retired public key
 * written as `legacy:<key>` (records sealed before the dedicated key existed) verifies as `legacy_key`.
 */
export function verificationKeys(env: Env = process.env) {
  const map = new Map<string, {key: PublicKey; trust: Trust}>();
  const kms = kmsKey(env);
  if (kms) map.set(kms.key.kid, {key: kms.key, trust: 'current'});
  for (const secret of [env.SCOPEFLOW_SIGNING_SECRET, ...(env.SCOPEFLOW_SIGNING_SECRET_PREVIOUS ?? '').split(',').map(x => x.trim())].filter(usable)) {
    const key = derive(secret); map.set(key.kid, {key, trust: 'current'});
  }
  for (const entry of (env.SCOPEFLOW_SIGNING_RETIRED_KEYS ?? '').split(',').map(x => x.trim()).filter(Boolean)) {
    const legacy = entry.startsWith('legacy:'), key = fromPublic(legacy ? entry.slice(7) : entry);
    if (key && !map.has(key.kid)) map.set(key.kid, {key, trust: legacy ? 'legacy' : 'current'});
  }
  return map;
}

export const anchorMessage = (anchor: string) => 'scopeflow-anchor-v1:' + anchor;
export const entryMessage = (hash: string) => 'scopeflow-entry-v1:' + hash;

/** The signer could not be reached. Every signing path answers 503 and saves nothing. */
export class SigningFailed extends Error { constructor() { super('Signing is unavailable.'); this.name = 'SigningFailed'; } }

/** Base64url Ed25519 signature prefixed with the key id, made with the secret; null when no secret signs here. */
export function signRecord(message: string) {
  if (signingKeyPlace() !== 'secret') return null;
  const k = derive(process.env.SCOPEFLOW_SIGNING_SECRET!);
  return k.kid + '.' + sign(null, Buffer.from(message), k.privateKey).toString('base64url');
}
/**
 * What the server uses to sign: the Cloud KMS key when one is set, else the secret. Null only when
 * signing is not configured. A KMS that fails, or answers with another key's signature, throws
 * SigningFailed: a record is never saved without the seal the server promises.
 */
export async function sealRecord(message: string): Promise<string | null> {
  const kms = kmsKey(process.env);
  if (!kms) return signRecord(message);
  let value: Buffer;
  try { value = await kmsSign(kms.config, Buffer.from(message)); } catch (e) { console.error('ContractLock signing (Cloud KMS) failed:', e instanceof Error ? e.message.slice(0, 200) : 'unknown'); throw new SigningFailed(); }
  if (!verify(null, Buffer.from(message), kms.key.publicKey, value)) { console.error('ContractLock signing (Cloud KMS): SCOPEFLOW_SIGNING_PUBLIC_KEY is not the public half of SCOPEFLOW_SIGNING_KMS_KEY.'); throw new SigningFailed(); }
  return kms.key.kid + '.' + value.toString('base64url');
}

export type SignatureState = 'valid' | 'invalid' | 'unsigned';
export type SignatureCheck = 'valid' | 'legacy_key' | 'unknown_key' | 'invalid' | 'unsigned';
/** C6: the full answer: which kind of key sealed it, if any we trust. */
export function verifyRecordDetailed(message: string, signature: string | null | undefined, env: Env = process.env): SignatureCheck {
  if (!signature) return 'unsigned';
  const [kid, value, ...more] = signature.split('.');
  const k = verificationKeys(env).get(kid);
  // REC-16: exactly <key id>.<signature>, so one record has one seal.
  if (!value || more.length || !/^[A-Za-z0-9_-]{86}$/.test(value)) return 'invalid';
  if (!k) return 'unknown_key';
  try {
    return verify(null, Buffer.from(message), k.key.publicKey, Buffer.from(value, 'base64url')) ? (k.trust === 'current' ? 'valid' : 'legacy_key') : 'invalid';
  } catch {
    return 'invalid';
  }
}
/** Integrity answer for seals and chains: an allow-listed legacy key still counts as valid; an untrusted key does not. */
export function verifyRecord(message: string, signature: string | null | undefined): SignatureState {
  const state = verifyRecordDetailed(message, signature);
  return state === 'legacy_key' ? 'valid' : state === 'unknown_key' ? 'invalid' : state;
}

export function publicSigningKey(env: Env = process.env) {
  const k = signingSource(env) === 'off' ? null : kmsKey(env)?.key ?? derive(env.SCOPEFLOW_SIGNING_SECRET!);
  return k ? {kty: 'OKP', crv: 'Ed25519', x: k.x, kid: k.kid, alg: 'EdDSA', use: 'sig'} : null;
}
/** Every key a receipt may have been sealed with (current first), each marked current or legacy, for /api/signing-key. */
export function publishedKeys(env: Env = process.env) {
  const current = publicSigningKey(env);
  const rest = [...verificationKeys(env).entries()].filter(([kid]) => kid !== current?.kid).map(([kid, {key, trust}]) => ({kty: 'OKP', crv: 'Ed25519', x: key.x, kid, alg: 'EdDSA', use: 'sig', status: trust === 'current' ? 'retired' : 'legacy'}));
  return [...(current ? [current] : []), ...rest];
}
/** The public half of the key a secret derives, for SCOPEFLOW_SIGNING_RETIRED_KEYS (scripts/signing-key.mjs). */
export const publicKeyOfSecret = (secret: string) => (usable(secret) ? derive(secret).x : null);
export function signingConfigured() { return signingSource() !== 'off'; }
