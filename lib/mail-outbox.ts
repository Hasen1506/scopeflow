import {getDatabase as db} from '../db/client'; // not ./server: the reminders script loads this file outside Next
import {activePlan} from './plans';
import type {SignatureEmail} from './mail';
import {parseRoutes, providerConfigs, retryDelayMs, routeMail, sharedBreaker, type MailClass, type RouteResult} from './mail-router';

// The mail outbox (SF-19, M19; WS-06). Every email ContractLock sends on an owner's behalf is one row
// in scopeflow.mail_outbox: rendered once, checked against the suppression list and the anti-abuse
// caps, sent through the mail router (failover between providers) and retried from the row.
//
// Caps (M19): per owner per UTC day (plan-based, default 50, SCOPEFLOW_LIMIT_MAIL_PER_DAY) and
// per recipient per owner per day (3, SCOPEFLOW_LIMIT_MAIL_PER_RECIPIENT). `auth` mail (codes) is
// metered by WS-02 instead and is not counted here.
// Without any provider configured, rows stay `no_provider` (the UI offers mailto/WhatsApp), except
// in local dev mode (SCOPEFLOW_OTP_DEV=1 on a localhost APP_URL) where they are recorded as
// `dev_log`: rendered and kept, never sent. Tests read the outbox as the mail double.

type Env = Record<string, string | undefined>;
const PLAN_DAILY: Record<string, number> = {beta: 50, free: 50, solo: 200};
export function ownerDailyCap(env: Env = process.env) {
  const n = Number(env.SCOPEFLOW_LIMIT_MAIL_PER_DAY);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : PLAN_DAILY[activePlan(env).id] ?? 50;
}
export function recipientDailyCap(env: Env = process.env) {
  const n = Number(env.SCOPEFLOW_LIMIT_MAIL_PER_RECIPIENT);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 3;
}
export function mailDevMode(env: Env = process.env) {
  if (env.SCOPEFLOW_OTP_DEV !== '1') return false;
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.APP_URL ?? '').hostname); } catch { return false; }
}

export class MailCapError extends Error {
  code: 'daily_cap' | 'recipient_cap' | 'email_unverified'; retryAfter: number;
  constructor(code: MailCapError['code'], message: string, retryAfter: number) { super(message); this.code = code; this.retryAfter = retryAfter; }
}
const dayStart = (now = Date.now()) => new Date(Math.floor(now / 86400_000) * 86400_000).toISOString();
const secondsToMidnight = (now = Date.now()) => Math.max(60, Math.ceil(((Math.floor(now / 86400_000) + 1) * 86400_000 - now) / 1000));
const COUNTED = "status IN ('queued','sent','dev_log','failed')";

/** Throws MailCapError when `owner` may not send another email today (to `recipient`), or has not
 *  confirmed their own address yet: otherwise anyone could mail strangers under a made-up identity. */
export async function checkCaps(owner: string, recipient: string, env: Env = process.env) {
  const contact = await db().prepare('SELECT email_verified FROM scopeflow.owner_contacts WHERE owner=?').bind(owner).first<{email_verified: boolean}>();
  if (contact && !contact.email_verified) throw new MailCapError('email_unverified', 'Confirm your own email address before ContractLock emails anyone for you: open the link we sent when you signed up, then sign in once more. Until then, copy the review link and send it yourself.', 60);
  const since = dayStart();
  const row = await db().prepare(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE recipient=?)::int AS to_recipient FROM scopeflow.mail_outbox WHERE owner=? AND class<>'auth' AND created>=? AND ${COUNTED}`)
    .bind(recipient.toLowerCase(), owner, since).first<{total: number; to_recipient: number}>();
  const cap = ownerDailyCap(env), per = recipientDailyCap(env);
  if ((row?.total ?? 0) >= cap) throw new MailCapError('daily_cap', `You have sent ${cap} emails today, the daily limit for your plan. Share the link on WhatsApp or copy it instead; the limit resets at midnight UTC.`, secondsToMidnight());
  if ((row?.to_recipient ?? 0) >= per) throw new MailCapError('recipient_cap', `This client has already had ${per} emails from you today. Share the link on WhatsApp or copy it instead.`, secondsToMidnight());
}

/** Has `owner` ever emailed an address at `domain` through ContractLock? (New-domain confirmation, M19.) */
export async function knownDomain(owner: string, domain: string) {
  const row = await db().prepare(`SELECT 1 AS ok FROM scopeflow.mail_outbox WHERE owner=? AND recipient_domain=? AND status IN ('sent','dev_log') LIMIT 1`).bind(owner, domain.toLowerCase()).first<{ok: number}>();
  return !!row;
}

/** Suppressed addresses: hard bounces and complaints block every class; unsubscribes block bulk only. */
export async function suppression(address: string): Promise<string | null> {
  const row = await db().prepare('SELECT reason FROM scopeflow.mail_suppressions WHERE address=?').bind(address.toLowerCase()).first<{reason: string}>();
  return row?.reason ?? null;
}
export const blocks = (reason: string | null, cls: MailClass) => !!reason && (reason !== 'unsubscribed' || cls === 'bulk');
export async function suppress(address: string, reason: 'hard_bounce' | 'complaint' | 'unsubscribed' | 'manual', provider: string | null) {
  const a = address.trim().toLowerCase();
  if (!a.includes('@') || a.length > 254) return false;
  // A bounce or complaint upgrades an unsubscribe; nothing downgrades a bounce.
  await db().prepare(`INSERT INTO scopeflow.mail_suppressions AS s (address,reason,provider,created) VALUES (?,?,?,?) ON CONFLICT (address) DO UPDATE SET reason=excluded.reason, provider=excluded.provider, created=excluded.created WHERE s.reason='unsubscribed' AND excluded.reason<>'unsubscribed'`)
    .bind(a, reason, provider, new Date().toISOString()).run();
  return true;
}

export type OutboxInput = {
  owner: string | null; project_id: string | null; event: string; cls: MailClass; to: string; message: SignatureEmail;
  headers?: Record<string, string> | null; fromName?: string | null; replyTo?: string | null; dedupeKey?: string | null;
  /** Skip the per-owner caps (system mail such as codes and notices to an old address). */
  uncapped?: boolean;
  /** JOB-05: a message with this dedupe key that failed or was refused goes out again (at most MAX_ATTEMPTS in all, then not for a week). */
  again?: boolean;
};
export type OutboxRow = {id: string; status: string; provider: string | null; provider_message_id: string | null; attempts: number; last_error: string | null; recipient: string; event: string; created: string; sent: string | null};

const ROW = 'id,status,provider,provider_message_id,attempts,last_error,recipient,event,created,sent';
type StoredRow = OutboxRow & {class: MailClass; subject: string; body_text: string; body_html: string; headers: string | null; from_name: string | null; reply_to: string | null};
const byKey = (key: string) => db().prepare(`SELECT ${ROW} FROM scopeflow.mail_outbox WHERE dedupe_key=?`).bind(key).first<OutboxRow>();
const byId = (id: string) => db().prepare(`SELECT ${ROW} FROM scopeflow.mail_outbox WHERE id=?`).bind(id).first<OutboxRow>();

/** The first try and the five retries of retryDelayMs(). */
export const MAX_ATTEMPTS = 6;
// JOB-04: whoever sends a row takes it first, in one statement: the try is counted and next_attempt moves
// past the longest send (three providers, 10 seconds each). A second sender finds nothing to take; if the
// first one dies, the row is due again when the lease ends.
const LEASE_MS = 5 * 60_000;
const RETRYABLE = ['failed', 'refused'], START_OVER_MS = 7 * 86400_000;
const leaseEnd = () => new Date(Date.now() + LEASE_MS).toISOString();

/** One dedupe key per reminder, the same for the owner's button and the daily job: it changes only once a reminder is counted (JOB-11). */
export const reminderKey = (projectId: string, version: number, email: string, lastSent: string | null) => `remind:${projectId}:${version}:${email.trim().toLowerCase()}:${lastSent ?? 'first'}`;

/** Inserts the message (once per dedupe key) and tries to deliver it now. Returns the row. */
export async function sendViaOutbox(input: OutboxInput, env: Env = process.env): Promise<OutboxRow & {duplicate: boolean}> {
  const to = input.to.trim().toLowerCase(), domain = to.split('@')[1] ?? '', headers = input.headers ? JSON.stringify(input.headers) : null;
  let existing = input.dedupeKey ? await byKey(input.dedupeKey) : null;
  // Given up on a week ago: a message that is still wanted starts over (the old row stays, without the key).
  if (existing && input.again && RETRYABLE.includes(existing.status) && Date.parse(existing.created) < Date.now() - START_OVER_MS) {
    await db().prepare(`UPDATE scopeflow.mail_outbox SET dedupe_key=NULL WHERE id=? AND status IN ('failed','refused')`).bind(existing.id).run();
    existing = null;
  }
  if (existing) {
    if (!input.again || !RETRYABLE.includes(existing.status) || existing.attempts >= MAX_ATTEMPTS) return {...existing, duplicate: true};
    const back = await db().prepare(`UPDATE scopeflow.mail_outbox SET status='queued', next_attempt=NULL, recipient=?, recipient_domain=?, subject=?, body_text=?, body_html=?, headers=? WHERE id=? AND status IN ('failed','refused') RETURNING id`)
      .bind(to, domain, input.message.subject, input.message.text, input.message.html, headers, existing.id).first();
    return {...await deliver(existing.id, env), duplicate: !back};
  }
  if (!input.uncapped && input.owner && input.cls !== 'auth') await checkCaps(input.owner, to, env);
  const row = await db().prepare(`INSERT INTO scopeflow.mail_outbox (id,owner,project_id,event,class,recipient,recipient_domain,subject,body_text,body_html,headers,from_name,reply_to,dedupe_key,status,created,attempts,next_attempt)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'queued',?,1,?) ON CONFLICT DO NOTHING RETURNING *`)
    .bind(crypto.randomUUID(), input.owner, input.project_id, input.event, input.cls, to, domain, input.message.subject, input.message.text, input.message.html,
      headers, input.fromName ?? null, input.replyTo ?? null, input.dedupeKey ?? null, new Date().toISOString(), leaseEnd()).first<StoredRow>();
  if (!row) return {...(await byKey(input.dedupeKey ?? ''))!, duplicate: true};
  return {...await attempt(row, env), duplicate: false};
}

/** Delivers (or retries) one queued row, unless another sender has it. Returns the row as it is then. */
export async function deliver(id: string, env: Env = process.env): Promise<OutboxRow> {
  const row = await db().prepare("UPDATE scopeflow.mail_outbox SET attempts=attempts+1, next_attempt=? WHERE id=? AND status='queued' AND (next_attempt IS NULL OR next_attempt<=?) RETURNING *").bind(leaseEnd(), id, new Date().toISOString()).first<StoredRow>();
  return row ? attempt(row, env) : (await byId(id))!;
}

/** One try with a row this caller has taken (its try is already counted). */
async function attempt(row: StoredRow, env: Env): Promise<OutboxRow> {
  const finish = async (status: string, fields: {provider?: string | null; message_id?: string | null; error?: string | null; next?: string | null} = {}) => {
    const sent = status === 'sent' || status === 'dev_log' ? new Date().toISOString() : null;
    // Only the current holder writes the outcome; a message that did go out is recorded either way.
    return await db().prepare(`UPDATE scopeflow.mail_outbox SET status=?, provider=?, provider_message_id=?, last_error=?, next_attempt=?, sent=? WHERE id=? AND status='queued' AND (attempts=? OR ?='sent') RETURNING ${ROW}`)
      .bind(status, fields.provider ?? null, fields.message_id ?? null, fields.error ?? null, fields.next ?? null, sent, row.id, row.attempts, status).first<OutboxRow>() ?? (await byId(row.id))!;
  };
  // A server that died during every try never recorded an outcome.
  if (row.attempts > MAX_ATTEMPTS) return finish('failed', {error: row.last_error ?? 'Every try was interrupted.'});
  const reason = await suppression(row.recipient);
  if (blocks(reason, row.class)) return finish('suppressed', {error: `The address is on the suppression list (${reason}).`});
  let result: RouteResult;
  try {
    result = await routeMail({cls: row.class, to: row.recipient, message: {subject: row.subject, text: row.body_text, html: row.body_html}, configs: providerConfigs(env), routes: parseRoutes(env.SCOPEFLOW_MAIL_ROUTES), breaker: sharedBreaker,
      idempotencyKey: `scopeflow-outbox-${row.id}`, fromName: row.from_name, replyTo: row.reply_to, headers: row.headers ? JSON.parse(row.headers) as Record<string, string> : null});
  } catch (e) {
    // JOB-08: a row that cannot be read (its headers, say) uses up its own tries and holds up no other.
    result = {status: 'failed', provider: null, id: null, attempts: [], error: `The message could not be prepared: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown error'}`};
  }
  if (result.status === 'sent') return finish('sent', {provider: result.provider, message_id: result.id});
  if (result.status === 'no_provider') {
    if (mailDevMode(env)) {
      console.info(`[scopeflow:mail-dev] ${row.event} to ${row.recipient.replace(/^(.).*@/, '$1***@')} recorded, not sent (dev mode)`);
      return finish('dev_log', {provider: 'dev_log'});
    }
    return finish('no_provider', {error: result.error});
  }
  if (result.status === 'refused') return finish('refused', {provider: result.provider, error: result.error});
  const delay = retryDelayMs(row.attempts);
  return delay === null ? finish('failed', {error: result.error}) : finish('queued', {error: result.error, next: new Date(Date.now() + delay).toISOString()});
}

/** Retries rows whose next attempt is due (cron and the notifications route). Starts nothing new after `budgetMs`. */
export async function retryDue(limit = 25, env: Env = process.env, budgetMs = 20_000) {
  const begun = Date.now();
  const rows = await db().prepare("SELECT id FROM scopeflow.mail_outbox WHERE status='queued' AND (next_attempt IS NULL OR next_attempt<=?) ORDER BY created LIMIT ?").bind(new Date().toISOString(), limit).all<{id: string}>();
  const out: OutboxRow[] = [];
  for (const r of rows.results) {
    if (Date.now() - begun > budgetMs) break;
    try { out.push(await deliver(r.id, env)); } catch (e) { console.error('[scopeflow:mail] a retry failed', r.id, e instanceof Error ? e.message : 'unknown'); }
  }
  return out;
}

/** Clears stored bodies 30 days after delivery (the row and its status stay for the caps and the UI). */
export async function pruneBodies(days = 30) {
  return db().prepare("UPDATE scopeflow.mail_outbox SET subject=NULL, body_text=NULL, body_html=NULL WHERE status<>'queued' AND created<? AND body_text IS NOT NULL").bind(new Date(Date.now() - days * 86400_000).toISOString()).run();
}
