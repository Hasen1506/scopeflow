import {X509Certificate, createHmac, createPublicKey, timingSafeEqual, verify} from 'node:crypto';

// Provider bounce and complaint webhooks (SF-19, M19; WS-06), parsed into one shape that feeds the
// shared suppression list. Pure: signature checks and payload parsing, unit tested.
//   resend    Svix-signed (RESEND_WEBHOOK_SECRET, "whsec_…"): email.bounced, email.complained
//   postmark  basic auth with SCOPEFLOW_MAIL_WEBHOOK_SECRET as the password: Bounce, SpamComplaint
//   ses       SNS HTTPS subscription with ?token=SCOPEFLOW_SES_WEBHOOK_TOKEN (S11), Amazon's own signature on the
//             message (JOB-12), and the topic ARN in SCOPEFLOW_SES_SNS_TOPIC_ARN when set: Bounce (Permanent), Complaint

export type MailEvent = {id: string; reason: 'hard_bounce' | 'complaint'; addresses: string[]};
const eq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Svix (Resend) signature: HMAC-SHA256 of "<id>.<timestamp>.<body>" with the base64 secret, within 5 minutes. */
export function svixValid(body: string, headers: {id: string | null; timestamp: string | null; signature: string | null}, secret: string, now = Date.now()) {
  if (!headers.id || !headers.timestamp || !headers.signature || !secret) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${headers.id}.${headers.timestamp}.${body}`).digest('base64');
  return headers.signature.split(' ').some(part => { const [v, sig] = part.split(','); return v === 'v1' && !!sig && eq(sig, expected); });
}
export function svixSign(body: string, id: string, timestamp: number, secret: string) {
  return 'v1,' + createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${timestamp}.${body}`).digest('base64');
}
export function basicPasswordValid(header: string | null, secret: string) {
  const m = /^basic\s+(.+)$/i.exec(header?.trim() ?? '');
  if (!m || !secret) return false;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  return colon >= 0 && eq(decoded.slice(colon + 1), secret);
}
export const tokenValid = (given: string | null, secret: string) => !!given && !!secret && eq(given, secret);

const list = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).map(x => typeof x === 'string' ? x : (x as {emailAddress?: unknown})?.emailAddress).filter((x): x is string => typeof x === 'string' && x.includes('@')).map(x => (x.match(/<([^<>]+)>/)?.[1] ?? x).trim().toLowerCase());

export function parseResend(raw: unknown, id: string): MailEvent | null {
  const r = raw as {type?: string; data?: {to?: unknown; bounce?: {type?: string}}};
  if (r?.type === 'email.complained') return {id, reason: 'complaint', addresses: list(r.data?.to)};
  // Resend reports permanent bounces as "Permanent"; a transient bounce is not suppressed.
  if (r?.type === 'email.bounced' && !/transient|temporary|soft/i.test(r.data?.bounce?.type ?? '')) return {id, reason: 'hard_bounce', addresses: list(r.data?.to)};
  return null;
}
const POSTMARK_HARD = new Set(['HardBounce', 'BadEmailAddress', 'ManuallyDeactivated', 'Blocked', 'SpamNotification']);
export function parsePostmark(raw: unknown): MailEvent | null {
  const r = raw as {RecordType?: string; Type?: string; Email?: string; ID?: number | string; MessageID?: string};
  // Without an id nothing says two reports are the same one, so there is no key to tell repeats by.
  const ref = String(r?.ID || r?.MessageID || ''), id = ref && ref + ':' + (r?.RecordType ?? '');
  if (r?.RecordType === 'SpamComplaint' || r?.Type === 'SpamComplaint') return {id, reason: 'complaint', addresses: list(r.Email)};
  if (r?.RecordType === 'Bounce' && POSTMARK_HARD.has(r.Type ?? '')) return {id, reason: 'hard_bounce', addresses: list(r.Email)};
  return null;
}
export type SnsEnvelope = {Type?: string; MessageId?: string; TopicArn?: string; SubscribeURL?: string; Message?: string; Subject?: string; Timestamp?: string; Token?: string; Signature?: string; SignatureVersion?: string; SigningCertURL?: string};
/** The certificate that signed an SNS message, only ever from Amazon's own address. */
export function snsCertUrl(url: unknown) {
  try {
    const u = new URL(typeof url === 'string' ? url : '');
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && !u.search && !u.hash && /^sns\.[a-z0-9-]+\.amazonaws\.com$/.test(u.hostname) && /^\/SimpleNotificationService-[A-Za-z0-9]+\.pem$/.test(u.pathname) ? u.toString() : null;
  } catch { return null; }
}
/** The text Amazon signs: these fields, in this order, each as its name and its value on a line of their own. */
export function snsSignedText(e: SnsEnvelope) {
  const fields = e.Type === 'Notification' ? ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'] as const : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'] as const;
  return fields.filter(k => typeof e[k] === 'string').map(k => `${k}\n${e[k]}\n`).join('');
}
/** Signature version 1 is RSA with SHA-1, version 2 with SHA-256. Validates X.509 certificate dates when a certificate is provided. */
export function snsSignatureValid(e: SnsEnvelope, pem: string) {
  const digest = e.SignatureVersion === '1' ? 'RSA-SHA1' : e.SignatureVersion === '2' ? 'RSA-SHA256' : null;
  if (!digest || typeof e.Signature !== 'string') return false;
  try {
    const cert = pem.includes('BEGIN CERTIFICATE') ? new X509Certificate(pem) : null;
    if (cert) {
      const now = Date.now(), from = Date.parse(cert.validFrom), to = Date.parse(cert.validTo);
      if (!Number.isFinite(from) || !Number.isFinite(to) || now < from || now > to) return false;
    }
    const key = cert ? cert.publicKey : createPublicKey(pem);
    return verify(digest, Buffer.from(snsSignedText(e)), key, Buffer.from(e.Signature, 'base64'));
  } catch { return false; }
}
const certificates = new Map<string, string>();
const badCerts = new Map<string, number>();
const MAX_CERT_BYTES = 20_000;
async function readCappedText(r: Response, max: number): Promise<string | null> {
  const len = Number(r.headers.get('content-length') ?? 0);
  if (len > max) return null;
  if (!r.body) { const t = await r.text().catch(() => ''); return t.length <= max ? t : null; }
  const reader = r.body.getReader(), chunks: Uint8Array[] = []; let total = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
/** 'valid', 'invalid', or 'unreachable' when the certificate could not be read, so Amazon should send the message again. */
export async function snsVerdict(e: SnsEnvelope): Promise<'valid' | 'invalid' | 'unreachable'> {
  const url = snsCertUrl(e.SigningCertURL);
  if (!url) return 'invalid';
  const hostRegion = /^https:\/\/sns\.([a-z0-9-]+)\.amazonaws\.com\//.exec(url)?.[1];
  const arnRegion = typeof e.TopicArn === 'string' ? /^arn:aws[^:]*:sns:([a-z0-9-]+):/.exec(e.TopicArn)?.[1] : undefined;
  if (hostRegion && arnRegion && hostRegion !== arnRegion) return 'invalid';
  const badAt = badCerts.get(url);
  if (badAt && Date.now() - badAt < 60_000) return 'invalid';
  let pem = certificates.get(url);
  if (!pem) {
    const r = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(5000)}).catch(() => null);
    if (r?.status === 403 || r?.status === 404) { if (badCerts.size >= 50) badCerts.clear(); badCerts.set(url, Date.now()); return 'invalid'; }
    const text = r?.ok ? await readCappedText(r, MAX_CERT_BYTES) : null;
    if (!text || (!text.includes('-----BEGIN CERTIFICATE-----') && !text.includes('-----BEGIN PUBLIC KEY-----'))) return 'unreachable';
    pem = text;
    if (certificates.size >= 20) certificates.clear();
    certificates.set(url, pem);
  }
  return snsSignatureValid(e, pem) ? 'valid' : 'invalid';
}
export function parseSes(envelope: SnsEnvelope): MailEvent | null {
  if (envelope.Type !== 'Notification' || !envelope.Message) return null;
  let m: {notificationType?: string; eventType?: string; bounce?: {bounceType?: string; bouncedRecipients?: unknown}; complaint?: {complainedRecipients?: unknown}};
  try { m = JSON.parse(envelope.Message); } catch { return null; }
  const type = m.notificationType ?? m.eventType;
  if (type === 'Complaint') return {id: envelope.MessageId ?? '', reason: 'complaint', addresses: list(m.complaint?.complainedRecipients)};
  if (type === 'Bounce' && m.bounce?.bounceType === 'Permanent') return {id: envelope.MessageId ?? '', reason: 'hard_bounce', addresses: list(m.bounce?.bouncedRecipients)};
  return null;
}
/** SNS subscription confirmation URLs must be AWS's own clean HTTPS endpoint. */
export function snsConfirmUrl(url: string | undefined) {
  try {
    const u = new URL(url ?? '');
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && !u.hash && /^sns\.[a-z0-9-]+\.amazonaws\.com$/.test(u.hostname) ? u.toString() : null;
  } catch { return null; }
}
