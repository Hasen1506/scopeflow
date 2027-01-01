import {z} from 'zod';
import {lockKey} from '@/db/client';
import {getUser} from '@/lib/auth/server';
import {db, json, body, safeOrigin, allowWrite, failure} from '@/lib/server';
import {publicUrl} from '@/lib/origin';
import {brandEmail, clientEmailSchema, mailConfig, mailtoLink, signatureEmail, localMail, reminderEmail, reminderBlock, unsubscribeHeaders, MAX_REMINDERS} from '@/lib/mail';
import {checkCaps, knownDomain, MailCapError, reminderKey, sendViaOutbox} from '@/lib/mail-outbox';
import {routeFor} from '@/lib/mail-router';
import {unsubscribeUrl} from '@/lib/unsubscribe';
import {recordOwnerContact} from '@/lib/owner-contact';
import {markSent} from '@/lib/review-link';
import {loadBrand} from '@/lib/brand-server';
import type {Scope} from '@/lib/scope';
type Ctx = {params: Promise<{id: string}>};

const requestSchema = z.object({
  version: z.number().int().min(1),
  email: clientEmailSchema.optional(),
  reminder: z.boolean().optional(),
  // M19: the owner confirms the first email to a recipient domain they never emailed through ContractLock.
  confirm_new_domain: z.literal(true).optional(),
}).strict();
type ProjectRow = {latest: number; archived: string | null; client_email: string | null; last_sent: string | null; sent_version: number | null; reminders: number};
const sendState = (p: Pick<ProjectRow, 'last_sent' | 'sent_version' | 'reminders'>) => ({last_sent: p.last_sent ?? null, sent_version: p.sent_version ?? null, reminders: p.reminders ?? 0, max_reminders: MAX_REMINDERS});

// "Send for signature": emails the latest pending version's review link to the client.
// Review links are bearer secrets, so this is limited to the signed-in website owner
// (never an API token or connector), exactly like showing the link (SF-02).
// With {reminder: true} it sends a shorter reminder instead: at most one email a day per version and
// MAX_REMINDERS reminders per version. Only emails the provider accepted are tracked (last_sent).
//
// WS-06: M18, the route never changes the client's address: an `email` other than the one on file
// is refused with 409 contact_mismatch (change it through the contact-change flow, WS-02). M19, mail
// goes through the outbox and the mail router (failover between providers) inside fixed templates,
// with per-owner and per-recipient daily caps (429), a one-time confirmation for a new recipient
// domain (409 confirm_new_domain), List-Unsubscribe on reminders, and the suppression list.
async function browserUser(request: Request) {
  if (request.headers.has('authorization')) return null;
  return getUser();
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    const user = await browserUser(request);
    if (!user) return json({error: 'Sign in to send review links.'}, 401);
    const {id} = await ctx.params;
    const project = await db().prepare('SELECT client_email,last_sent,sent_version,reminders FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, user.userId).first<ProjectRow>();
    if (!project) return json({error: 'Project not found.'}, 404);
    return json({configured: mailConfig() !== null, client_email: project.client_email ?? '', ...sendState(project)});
  } catch (e) { return failure(e); }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const user = await browserUser(request);
    if (!user) return json({error: 'Sign in to send review links.'}, 401);
    const {id} = await ctx.params;
    const project = await db().prepare('SELECT latest,archived,client_email,last_sent,sent_version,reminders FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, user.userId).first<ProjectRow>();
    if (!project) return json({error: 'Project not found.'}, 404);
    if (project.archived) return json({error: 'This project is archived. Restore it before sending it for signature.'}, 409);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const input = requestSchema.safeParse(raw);
    if (!input.success) return json({error: input.error.issues.map(i => i.message).join('; ')}, 400);
    if (!await allowWrite('mail:' + user.userId, 10)) return json({error: 'Send limit reached. Try again in a minute.'}, 429);

    const row = await db().prepare('SELECT version,token,revoked,status,content,created FROM versions WHERE project_id=? AND version=?').bind(id, input.data.version).first<{version: number; token: string; revoked: number; status: string; content: string; created: string}>();
    if (!row) return json({error: 'Version not found.'}, 404);
    if (row.version !== project.latest) return json({error: `Version ${project.latest} is the latest. Send that version instead.`}, 409);
    if (row.status !== 'pending') return json({error: 'This version already has a client decision.'}, 409);
    if (row.revoked) return json({error: 'This review link is revoked. Replace the link before sending it.'}, 409);
    const reminder = input.data.reminder === true;
    if (reminder) {
      const blocked = reminderBlock(sendState(project), row.version);
      if (blocked) return json({...blocked, ...sendState(project)}, blocked.code === 'recently_sent' ? 429 : 409);
    }

    // M18: the address on file is the only destination. A different one is refused, never saved.
    const onFile = project.client_email || '';
    if (input.data.email && onFile && input.data.email !== onFile) {
      return json({error: 'This project’s client email is on file and cannot be changed from Send. Use “Change client contact” on the project: the old address is told about the change.', code: 'contact_mismatch', contact_change: `/api/scopes/${id}/contact-change`, client_email: onFile}, 409);
    }
    const email = onFile || input.data.email || '';
    if (!email) return json({error: 'Add the client’s email address first.', code: 'email_required'}, 400);
    const content = JSON.parse(row.content) as Scope;
    const reviewUrl = publicUrl(request, '/review/' + row.token);
    const wording = await db().prepare('SELECT email_subject,email_body FROM account_settings WHERE owner=?').bind(user.userId).first<{email_subject: string | null; email_body: string | null}>();
    const [brand, contact] = await Promise.all([loadBrand(user.userId), recordOwnerContact(user.userId, user.email)]);
    const words = {client: content.client, title: content.title, link: reviewUrl}, ownWords = !!(wording?.email_subject || wording?.email_body);
    const message = brandEmail((reminder || !ownWords) && localMail(reminder ? 'reminder' : 'scope', content.language, words) || (reminder
      ? reminderEmail({title: content.title, client: content.client, version: row.version, reviewUrl, days: Math.floor((Date.now() - Date.parse(row.created)) / 86400_000)})
      : signatureEmail({title: content.title, client: content.client, version: row.version, reviewUrl, template: {subject: wording?.email_subject ?? undefined, body: wording?.email_body ?? undefined}})),
      brand && {name: brand.name, color: brand.color, logoUrl: brand.logoHash ? publicUrl(request, '/api/brand/' + brand.logoHash) : null});
    const fallback = {review_url: reviewUrl, mailto: mailtoLink(email, message)};
    try { await checkCaps(user.userId, email); } catch (e) {
      if (e instanceof MailCapError) return json({error: e.message, code: e.code, to: email, ...fallback}, e.code === 'email_unverified' ? 403 : 429, {'Retry-After': String(e.retryAfter)});
      throw e;
    }
    const cls = reminder ? 'bulk' as const : 'transactional' as const;
    if (!routeFor(cls).length) {
      // AGR-07: the owner sends it from their own mail app, so the client has the link: contact and roles are fixed now.
      await markSent(id, row.version, 'email');
      return json({sent: false, configured: false, reminder, to: email, ...fallback, ...sendState(project)});
    }
    const domain = email.split('@')[1] ?? '';
    if (!input.data.confirm_new_domain && !await knownDomain(user.userId, domain)) {
      return json({error: `You have not emailed anyone at ${domain} through ContractLock before. Check the address, then confirm to send.`, code: 'confirm_new_domain', domain, to: email}, 409);
    }
    try {
      const sent = await sendViaOutbox({owner: user.userId, project_id: id, event: reminder ? 'scope_reminder' : 'review_link', cls, to: email, message,
        headers: reminder ? unsubscribeHeaders(unsubscribeUrl(email, publicUrl(request, '/').replace(/\/$/, ''))) : null,
        // M19: "<Business> via ContractLock" only once the owner's own address is verified.
        fromName: contact?.verified ? brand?.name : null, replyTo: brand?.replyTo || (contact?.verified ? contact.email : null),
        // JOB-11: two reminders at the same moment, or one beside the daily job's, are one email.
        dedupeKey: reminder ? reminderKey(id, row.version, email, project.last_sent) : `send:${id}:${row.version}:${email}:${Math.floor(Date.now() / 60000)}`, again: reminder});
      if (reminder && sent.duplicate && sent.status === 'queued') return json({error: 'This reminder is already on its way.', code: 'recently_sent', queued: true, to: email, ...sendState(project)}, 429);
      if (sent.status !== 'sent') {
        const why = sent.status === 'suppressed' ? 'This address bounced or complained before, so ContractLock will not email it.' : sent.last_error ?? 'The email providers did not accept the message.';
        return json({error: why + ' Copy the link or use your mail app instead.', code: sent.status === 'suppressed' ? 'suppressed' : 'mail_failed', sent: false, configured: true, queued: sent.status === 'queued', to: email, ...fallback}, 502);
      }
      await markSent(id, row.version, 'email');
      const tracked = await db().prepare('UPDATE projects SET last_sent=?, reminders=CASE WHEN ? AND sent_version=? THEN reminders+1 WHEN ? THEN 1 ELSE 0 END, sent_version=? WHERE id=? AND owner=? AND owner_deleted IS NULL AND (NOT ? OR last_sent IS NOT DISTINCT FROM ?) RETURNING last_sent,sent_version,reminders')
        // One reminder is counted once, whichever request or job gets here first.
        .bind(new Date().toISOString(), reminder, row.version, reminder, row.version, id, user.userId, reminder, project.last_sent).lock(lockKey('project', id)).first<ProjectRow>();
      return json({sent: true, configured: true, reminder, to: email, provider: sent.provider, message_id: sent.provider_message_id, ...sendState(tracked ?? project)});
    } catch (e) {
      if (e instanceof MailCapError) return json({error: e.message, code: e.code}, 429, {'Retry-After': String(e.retryAfter)});
      throw e;
    }
  } catch (e) { return failure(e); }
}
