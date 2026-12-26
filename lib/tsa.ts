import {createHash, randomBytes, verify as verifySignature, X509Certificate} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {rootCertificates} from 'node:tls';
import {concat, content, find, fromHex, hex, int, nul, oid, oidString, parse, seq, bool, octets, type Node} from './der';

// RFC 3161 trusted timestamps: the outside witness. ContractLock sends a record's fingerprint (SHA-256,
// nothing else) to a timestamp authority. The token that comes back is the authority's own signature
// over that fingerprint and a time, so anyone can check with `openssl ts -verify` that the record
// existed then. Whoever runs ContractLock could sign a rewritten record, but could not date it to the
// past. A production server uses DigiCert's public authority unless SCOPEFLOW_TSA_URL names another one
// (or is `off`). SCOPEFLOW_TSA_AUTH (optional) is sent as the Authorization header.
//
// A token only counts when the authority's certificate leads to a certificate authority this server
// trusts: the public ones Node ships, plus SCOPEFLOW_TSA_CA (PEM text or a file) for a private or
// self-rooted authority such as FreeTSA. Anyone can sign a date with a certificate they made up.

const SHA256 = '2.16.840.1.101.3.4.2.1';
const TST_INFO = '1.2.840.113549.1.9.16.1.4';
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const HASHES: Record<string, string> = {'2.16.840.1.101.3.4.2.1': 'sha256', '2.16.840.1.101.3.4.2.2': 'sha384', '2.16.840.1.101.3.4.2.3': 'sha512', '1.3.14.3.2.26': 'sha1'};
type Env = Record<string, string | undefined>;

export const DEFAULT_TSA = 'http://timestamp.digicert.com';
/** A real deployment: tests and local servers never contact a public authority by default. */
function publicServer(env: Env) {
  if (env.NODE_ENV !== 'production') return false;
  try { return !['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.APP_URL ?? '').hostname); } catch { return false; }
}
export function tsaConfig(env: Env = process.env) {
  const url = env.SCOPEFLOW_TSA_URL?.trim() || (publicServer(env) ? DEFAULT_TSA : '');
  if (!url || url.toLowerCase() === 'off') return null;
  try { const u = new URL(url); if (!['https:', 'http:'].includes(u.protocol)) return null; } catch { return null; }
  return {url, auth: env.SCOPEFLOW_TSA_AUTH?.trim() || null};
}

/** DER TimeStampReq for a SHA-256 digest (hex), with a nonce and certReq so the token carries the TSA certificate. */
export function timestampRequest(digestHex: string, nonce: Uint8Array = randomBytes(8)) {
  return seq(int(1), seq(seq(oid(SHA256), nul()), octets(fromHex(digestHex))), int(nonce), bool(true));
}

export class TsaError extends Error {}
export type TimestampToken = {token: Uint8Array; gen_time: string; digest: string; policy: string; serial: string; tsa: string | null};

/** Reads a TimeStampToken (CMS ContentInfo): its TSTInfo fields, and checks that it covers `digestHex`. */
export function readToken(token: Uint8Array, digestHex?: string): TimestampToken {
  const root = parse(token);
  const tstOid = find(root, n => n.tag === 6 && oidString(n) === TST_INFO);
  if (!tstOid) throw new TsaError('Not a timestamp token.');
  // encapContentInfo: SEQUENCE { OID id-ct-TSTInfo, [0] EXPLICIT OCTET STRING (TSTInfo DER) }
  const encap = find(root, n => n.tag === 16 && n.children?.[0] === tstOid) ?? find(root, n => !!n.children?.includes(tstOid));
  const wrapped = encap?.children?.[1]?.children?.[0];
  if (!wrapped) throw new TsaError('Timestamp token has no TSTInfo.');
  const info = parse(content(wrapped));
  const [, policy, imprint, serial, genTime] = info.children ?? [];
  const algo = oidString(imprint.children![0].children![0]);
  const digest = hex(content(imprint.children![1]));
  if (algo !== SHA256) throw new TsaError('Timestamp token does not use SHA-256.');
  if (digestHex && digest !== digestHex) throw new TsaError('Timestamp token covers a different fingerprint.');
  const g = new TextDecoder().decode(content(genTime));
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\.\d+)?Z$/.exec(g);
  if (!m) throw new TsaError('Timestamp token has an unreadable time.');
  const gen_time = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7] ?? ''}Z`).toISOString();
  // The TSA's name, when its certificate is included.
  let tsa: string | null = null;
  const cert = signerCertificate(root);
  if (cert) { try { tsa = new X509Certificate(cert).subject.replace(/\n/g, ', '); } catch { tsa = null; } }
  return {token, gen_time, digest, policy: oidString(policy), serial: hex(content(serial)), tsa};
}

/** Every certificate the token carries. SignedData ::= SEQUENCE { version, digestAlgorithms SET, encapContentInfo, [0] certificates, ..., signerInfos SET } */
function certificatesOf(root: Node): Uint8Array[] {
  const signedData = root.children?.[1]?.children?.[0];
  return signedData?.children?.find(c => c.cls === 2 && c.tag === 0)?.children?.map(c => c.bytes) ?? [];
}
/** The certificate that signed: the one signerInfo names by serial number. The set has no promised order. */
function signerCertificate(root: Node): Uint8Array | null {
  const certs = certificatesOf(root);
  const sid = root.children?.[1]?.children?.[0]?.children?.at(-1)?.children?.[0]?.children?.[1];
  const serial = sid?.children?.[1] ? hex(sid.children[1].bytes) : null;
  const serialOf = (cert: Uint8Array) => { const tbs = parse(cert).children![0].children!; return hex(tbs[tbs[0].cls === 2 ? 1 : 0].bytes); };
  return (serial ? certs.find(c => serialOf(c) === serial) : certs.length === 1 ? certs[0] : null) ?? null;
}

const TIME_STAMPING = '1.3.6.1.5.5.7.3.8';
let publicRoots: X509Certificate[] | null = null;
const extraRoots = new Map<string, X509Certificate[]>();
function trustedRoots(env: Env): X509Certificate[] {
  const setting = env.SCOPEFLOW_TSA_CA?.trim() ?? '';
  if (setting && !extraRoots.has(setting)) {
    try {
      const pem = (setting.includes('-----BEGIN') ? setting : readFileSync(setting, 'utf8')).replace(/\\n/g, '\n');
      extraRoots.set(setting, [...pem.matchAll(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)].map(m => new X509Certificate(m[0])));
    } catch (e) { console.warn('ContractLock: SCOPEFLOW_TSA_CA could not be read:', e instanceof Error ? e.message : 'unknown'); }
  }
  publicRoots ??= rootCertificates.map(pem => new X509Certificate(pem));
  return [...(extraRoots.get(setting) ?? []), ...publicRoots];
}
/**
 * Whether the token's signer leads to a certificate authority this server trusts, with every
 * certificate valid at the token's time and the signer allowed to issue timestamps. Revocation is not
 * checked (`openssl ts -verify -crl_check` can).
 */
export function authorityTrusted(token: Uint8Array, env: Env = process.env): boolean {
  try {
    const root = parse(token), at = Date.parse(readToken(token).gen_time), first = signerCertificate(root);
    if (!first) return false;
    const roots = trustedRoots(env), carried = certificatesOf(root).map(c => new X509Certificate(c));
    let cert = new X509Certificate(first);
    if (!cert.keyUsage?.includes(TIME_STAMPING)) return false;
    for (let depth = 0; depth < 6; depth++) {
      if (at < Date.parse(cert.validFrom) || at > Date.parse(cert.validTo)) return false;
      const here = cert, print = cert.fingerprint256;
      if (roots.some(r => r.fingerprint256 === print)) return true;
      const issues = (c: X509Certificate) => c.ca && c.fingerprint256 !== print && here.checkIssued(c) && here.verify(c.publicKey);
      const anchor = roots.find(issues);
      if (anchor) return at >= Date.parse(anchor.validFrom) && at <= Date.parse(anchor.validTo);
      const next = carried.find(issues);
      if (!next) return false;
      cert = next;
    }
    return false;
  } catch { return false; }
}

/**
 * Checks the TSA's signature on the token with the certificate it carries: the signed messageDigest
 * matches the TSTInfo and the signature verifies. Whose certificate it is: authorityTrusted().
 */
export function verifyToken(token: Uint8Array): boolean {
  try {
    const root = parse(token);
    const signedData = root.children![1].children![0];
    const encap = signedData.children![2];
    const tstInfo = content(encap.children![1].children![0]);
    const signer = signedData.children!.at(-1)!.children![0];
    const digestAlg = HASHES[oidString(signer.children![2].children![0])];
    const attrs = signer.children!.find(c => c.cls === 2 && c.tag === 0 && c.constructed);
    const sig = signer.children!.find(c => c.tag === 4 && c.cls === 0);
    const cert = signerCertificate(root);
    if (!digestAlg || !attrs || !sig || !cert) return false;
    const md = attrs.children!.find(a => oidString(a.children![0]) === MESSAGE_DIGEST);
    if (!md || hex(content(md.children![1].children![0])) !== createHash(digestAlg).update(tstInfo).digest('hex')) return false;
    // Signed attributes are signed as an explicit SET OF (tag 0x31), not the [0] IMPLICIT form stored.
    const signed = concat(Uint8Array.of(0x31), attrs.bytes.subarray(1));
    return verifySignature(digestAlg, signed, new X509Certificate(cert).publicKey, content(sig));
  } catch { return false; }
}

/** Asks the configured TSA to timestamp `digestHex`. Throws TsaError with a safe message. */
export async function requestTimestamp(digestHex: string, config = tsaConfig(), fetchImpl: typeof fetch = fetch): Promise<TimestampToken & {tsa_url: string}> {
  if (!config) throw new TsaError('No timestamp authority is configured (SCOPEFLOW_TSA_URL).');
  const nonce = randomBytes(8);
  let response: Response;
  try {
    response = await fetchImpl(config.url, {method: 'POST', headers: {'Content-Type': 'application/timestamp-query', Accept: 'application/timestamp-reply', ...(config.auth ? {Authorization: config.auth} : {})}, body: Buffer.from(timestampRequest(digestHex, nonce)), signal: AbortSignal.timeout(15000)});
  } catch { throw new TsaError('The timestamp authority could not be reached.'); }
  if (!response.ok) throw new TsaError(`The timestamp authority refused the request (HTTP ${response.status}).`);
  const reply = new Uint8Array(await response.arrayBuffer());
  let root: Node;
  try { root = parse(reply); } catch { throw new TsaError('The timestamp authority returned an unreadable reply.'); }
  const status = root.children?.[0]?.children?.[0];
  if (!status || content(status)[0] > 1) throw new TsaError('The timestamp authority did not grant the request.');
  const tokenNode = root.children?.[1];
  if (!tokenNode) throw new TsaError('The timestamp authority returned no token.');
  const token = reply.slice(tokenNode.start, tokenNode.end);
  const read = readToken(token, digestHex);
  if (!verifyToken(token)) throw new TsaError('The timestamp token signature did not verify.');
  return {...read, tsa_url: config.url};
}
