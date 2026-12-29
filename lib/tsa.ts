import {createHash, randomBytes, verify as verifySignature, X509Certificate} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {rootCertificates} from 'node:tls';
import {concat, content, fromHex, hex, int, nul, oid, oidString, parse, seq, bool, octets, type Node} from './der';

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
const SIGNED_DATA = '1.2.840.113549.1.7.2';
const CONTENT_TYPE = '1.2.840.113549.1.9.3';
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const SIGNING_CERTIFICATE = '1.2.840.113549.1.9.16.2.12', SIGNING_CERTIFICATE_V2 = '1.2.840.113549.1.9.16.2.47';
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
export type TimestampToken = {token: Uint8Array; gen_time: string; digest: string; policy: string; serial: string; nonce: string | null; tsa: string | null};

const is = (n: Node | undefined, tag: number, cls = 0): n is Node => !!n && n.cls === cls && n.tag === tag;
const isOid = (n: Node | undefined, dotted: string) => is(n, 6) && oidString(n) === dotted;
/**
 * REC-01: the parts of a TimeStampToken, each read from its one place in the CMS structure. What is
 * read and what the signature covers must be the same bytes: a TSTInfo anywhere else is not signed.
 *   ContentInfo { signedData, [0] SignedData { version, digestAlgorithms SET, encapContentInfo, [0] certificates?, [1] crls?, signerInfos SET } }
 */
function tokenParts(root: Node) {
  const [type, wrapped] = root.children ?? [], signedData = is(wrapped, 0, 2) ? wrapped.children?.[0] : undefined;
  const [version, algorithms, encap] = signedData?.children ?? [], infos = signedData?.children?.at(-1), signer = infos?.children?.[0];
  const holder = encap?.children?.[1], tstInfo = is(holder, 0, 2) ? holder.children?.[0] : undefined;
  if (!is(root, 16) || !isOid(type, SIGNED_DATA) || !is(signedData, 16) || !is(version, 2) || !is(algorithms, 17) || !is(encap, 16) || !isOid(encap.children?.[0], TST_INFO)
    || !is(tstInfo, 4) || tstInfo.constructed || !is(infos, 17) || infos.children?.length !== 1 || !is(signer, 16)) throw new TsaError('Not a timestamp token.');
  return {signedData, tstInfo: content(tstInfo), signer};
}

/** Reads a TimeStampToken (CMS ContentInfo): its TSTInfo fields, and checks that it covers `digestHex`. */
export function readToken(token: Uint8Array, digestHex?: string): TimestampToken {
  const root = parse(token);
  const info = parse(tokenParts(root).tstInfo);
  // TSTInfo: version, policy, messageImprint, serialNumber, genTime, then optionals, of which only the nonce is an INTEGER.
  const [, policy, imprint, serial, genTime, ...rest] = info.children ?? [];
  const nonce = rest.find(n => is(n, 2));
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
  return {token, gen_time, digest, policy: oidString(policy), serial: hex(content(serial)), nonce: nonce ? hex(content(nonce)) : null, tsa};
}

/** Every certificate the token carries. */
function certificatesOf(root: Node): Uint8Array[] {
  return tokenParts(root).signedData.children!.find(c => is(c, 0, 2))?.children?.map(c => c.bytes) ?? [];
}
/** The certificate that signed: the one signerInfo names by issuer and serial number. The set has no promised order. */
function signerCertificate(root: Node): Uint8Array | null {
  const certs = certificatesOf(root);
  const [issuer, serial] = tokenParts(root).signer.children?.[1]?.children ?? [];
  const same = (a: Node, b: Node | undefined) => !!b && hex(a.bytes) === hex(b.bytes);
  const fields = (cert: Uint8Array) => { const tbs = parse(cert).children![0].children!, i = tbs[0].cls === 2 ? 1 : 0; return {serial: tbs[i], issuer: tbs[i + 2]}; };
  if (!serial) return certs.length === 1 ? certs[0] : null;
  const named = certs.filter(c => same(fields(c).serial, serial));
  // An authority may write the same issuer name in another string type, so an exact match wins and is not demanded.
  return named.find(c => same(fields(c).issuer, issuer)) ?? named[0] ?? null;
}
/** REC-14: the signed ESSCertID names the certificate by its fingerprint. When it is there, it must be this one. */
function namesCertificate(attrs: Node, cert: Uint8Array): boolean {
  for (const [type, fallback] of [[SIGNING_CERTIFICATE, 'sha1'], [SIGNING_CERTIFICATE_V2, 'sha256']]) {
    const id = attrs.children!.find(a => isOid(a.children![0], type))?.children![1].children![0].children![0].children![0];
    if (!id) continue;
    const alg = is(id.children![0], 16) ? HASHES[oidString(id.children![0].children![0])] : fallback, print = id.children!.find(c => is(c, 4));
    if (!alg || !print || createHash(alg).update(cert).digest('hex') !== hex(content(print))) return false;
  }
  return true;
}

const TIME_STAMPING = '1.3.6.1.5.5.7.3.8';
const EXT_KEY_USAGE = '2.5.29.37';
/** RFC 3161 2.3: the certificate may do nothing but timestamp, and says so in a critical extension (openssl ts -verify asks the same). */
function onlyTimestamps(cert: X509Certificate): boolean {
  if (cert.keyUsage?.length !== 1 || cert.keyUsage[0] !== TIME_STAMPING) return false;
  const extensions = parse(new Uint8Array(cert.raw)).children![0].children!.find(c => is(c, 3, 2))?.children?.[0];
  const usage = extensions?.children?.find(e => isOid(e.children?.[0], EXT_KEY_USAGE));
  return is(usage?.children?.[1], 1) && content(usage.children![1])[0] !== 0;
}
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
    if (!onlyTimestamps(cert)) return false;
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
    const root = parse(token), {tstInfo, signer} = tokenParts(root);
    const digestAlg = signerDigest(signer);
    const attrs = signer.children!.find(c => is(c, 0, 2) && c.constructed);
    const sig = signer.children!.find(c => is(c, 4));
    const cert = signerCertificate(root);
    if (!digestAlg || !attrs || !sig || !cert) return false;
    const attribute = (type: string) => attrs.children!.find(a => isOid(a.children![0], type))?.children![1].children![0];
    const md = attribute(MESSAGE_DIGEST), type = attribute(CONTENT_TYPE);
    if (!md || hex(content(md)) !== createHash(digestAlg).update(tstInfo).digest('hex')) return false;
    if ((type && !isOid(type, TST_INFO)) || !namesCertificate(attrs, cert)) return false;
    // Signed attributes are signed as an explicit SET OF (tag 0x31), not the [0] IMPLICIT form stored.
    const signed = concat(Uint8Array.of(0x31), attrs.bytes.subarray(1));
    return verifySignature(digestAlg, signed, new X509Certificate(cert).publicKey, content(sig));
  } catch { return false; }
}
const signerDigest = (signer: Node): string | undefined => HASHES[oidString(signer.children![2].children![0])];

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
  // REC-01: RFC 3161 2.4.2: an answer to a request with a nonce carries the same nonce, so an old answer cannot be replayed.
  if (read.nonce !== hex(content(parse(int(nonce))))) throw new TsaError('The timestamp authority answered another request.');
  if (!verifyToken(token)) throw new TsaError('The timestamp token signature did not verify.');
  // REC-14: a token already stored keeps verifying; a new one is not accepted over SHA-1.
  if (signerDigest(tokenParts(parse(token)).signer) === 'sha1') throw new TsaError('The timestamp authority still signs with SHA-1.');
  return {...read, tsa_url: config.url};
}
