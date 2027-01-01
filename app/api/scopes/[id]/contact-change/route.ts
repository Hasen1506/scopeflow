import {z} from 'zod';
import {appendFileSync} from 'node:fs';
import {lockKey, type Sql} from '@/db/client';
import {getConnection} from '@/db/connection.mjs';
import {db, json, body, safeOrigin, ownerAuth, allowWrite, failure} from '@/lib/server';
import {clientEmailSchema} from '@/lib/mail';
import {contactMessage} from '@/lib/contact';
import {sealRecord} from '@/lib/signing';
import {otpDevMode} from '@/lib/otp';
import {notify} from '@/lib/notify';
import {getUser} from '@/lib/auth/server';
import {dayInZone, maskAddress} from '@/lib/evidence';
import {requireFreshSession, signingBlocked, signingUnavailable} from '@/lib/identity';
type Ctx = {params: Promise<{id: string}>};

const input = z.object({
  email: clientEmailSchema.optional(),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter the phone number in international form, e.g. +919876543210').optional(),
  reason: z.string().trim().min(3, 'Say why the contact changes (the old address is told).').max(300),
  confirm: z.literal(true),
}).strict().refine(x => (x.email !== undefined) !== (x.phone !== undefined), 'Change either the email or the phone, one at a time.');

// C5 (§6.2.3): the only way to change a locked client contact. A freshly signed-in browser session
// only (M16). The OLD address gets a notice, the change is a signed contact_history record shown in
// the client's timeline, and later receipts show the new "on file since" date.
export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (!auth) return json({error: 'Sign in required.'}, 401);
    const refused = await requireFreshSession(auth);
    if (refused) return refused;
    const {id} = await ctx.params;
    if (!await allowWrite('owner:' + auth.user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const parsed = input.safeParse(raw);
    if (!parsed.success) return json({error: parsed.error.issues.map(i => i.message).join('; '), code: 'invalid_input'}, 400);
    const p = await db().prepare('SELECT id,client_email,client_phone,contact_since,require_otp,otp_channel,timezone,(SELECT content FROM versions WHERE project_id=projects.id ORDER BY version DESC LIMIT 1) AS content FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, auth.user).first<{id: string; client_email: string | null; client_phone: string | null; contact_since: string | null; require_otp: boolean; otp_channel: string | null; timezone: string | null; content: string | null}>();
    if (!p) return json({error: 'Project not found.'}, 404);
    const field = parsed.data.email !== undefined ? 'email' : 'phone';
    const next = (field === 'email' ? parsed.data.email : parsed.data.phone) || null;
    const old = field === 'email' ? p.client_email : p.client_phone;
    if ((next ?? null) === (old ?? null)) return json({error: 'That is already the contact on file.', code: 'unchanged'}, 400);
    if (!next && p.require_otp && (field === 'email') === ((p.otp_channel ?? 'email') === 'email')) return json({error: 'The one-time code is sent there. Turn the identity check off first, or give the new address.', code: 'otp_needs_contact'}, 400);
    if (signingBlocked()) return signingUnavailable();
    const kind = field === 'email' ? 'email' : 'sms';
    const at = new Date().toISOString();
    const record = {project_id: id, field, from_masked: old ? maskAddress(kind, old) : null, to_masked: next ? maskAddress(kind, next) : null, reason: parsed.data.reason, at};
    const signature = await sealRecord(await contactMessage(record));
    // The notice to the old address (WS-06 delivers notify()).
    const owner = await getUser().catch(() => null);
    const title = (() => { try { return (JSON.parse(p.content ?? '{}') as {title?: string}).title ?? 'your project'; } catch { return 'your project'; } })();
    const text = `The contact for ${title} was changed from this address to ${record.to_masked ?? 'none'} on ${dayInZone(at, p.timezone)}. If you didn't expect this, reply to ${owner?.email ?? 'the creator'}.`;
    // "On file since" speaks of the address codes go to, so a change of the other one leaves it as it is.
    const since = (field === 'email') === ((p.otp_channel ?? 'email') === 'email') ? (next ? at : null) : p.contact_since;
    let notice: {event: string; to: string | null; delivered: boolean; channel: string} = {event: 'contact_changed_old_address', to: record.from_masked, delivered: false, channel: 'none'};
    const savedNotice = old && field === 'email' ? {event: notice.event, to: notice.to, outbox: `${notice.event}:${id}:${at}`} : notice;
    // JOB-14: lock the project and re-check the snapshot so concurrent contact/OTP edits never overwrite or leave stale history.
    const conflict = await getConnection().begin(async (tx: Sql) => {
      await tx.unsafe('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey('project', id)]);
      const cur = (await tx.unsafe('SELECT client_email,client_phone,contact_since,require_otp,otp_channel,owner_deleted FROM scopeflow.projects WHERE id=$1 AND owner=$2', [id, auth.user]))[0];
      if (!cur || cur.owner_deleted !== null) return 'missing';
      const curOld = field === 'email' ? cur.client_email : cur.client_phone;
      if ((curOld ?? null) !== (old ?? null) || (cur.contact_since ?? null) !== (p.contact_since ?? null) || Boolean(cur.require_otp) !== Boolean(p.require_otp) || (cur.otp_channel ?? null) !== (p.otp_channel ?? null)) return 'changed';
      await tx.unsafe(`UPDATE scopeflow.projects SET ${field === 'email' ? 'client_email' : 'client_phone'}=$1,contact_since=$2 WHERE id=$3 AND owner=$4`, [next, since, id, auth.user]);
      await tx.unsafe("UPDATE scopeflow.review_otps SET expires=least(expires,$1),consumed=coalesce(consumed,$1) WHERE action<>'cosign' AND version_id IN (SELECT id FROM scopeflow.versions WHERE project_id=$2)", [at, id]);
      await tx.unsafe('INSERT INTO scopeflow.contact_history (id,project_id,field,from_masked,to_masked,reason,at,signature,notice) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [crypto.randomUUID(), id, field, record.from_masked, record.to_masked, record.reason, at, signature, JSON.stringify(savedNotice)]);
      return null;
    });
    if (conflict === 'missing') return json({error: 'Project not found.'}, 404);
    if (conflict === 'changed') return json({error: 'The contact changed while saving. Reload and try again.', code: 'conflict'}, 409);
    // JOB-14: the old address hears about it only once the change is saved. The history row cannot change
    // afterwards, so email changes name the outbox row (its dedupe key) that says what became of the email.
    if (old && field === 'email') {
      const sent = await notify('contact_changed_old_address', {project_id: id, owner: auth.user, to: old, data: {title, field, from_masked: record.from_masked, to_masked: record.to_masked, at, reason: record.reason, reply_to: owner?.email ?? null, text}})
        .catch(e => { console.error('ContractLock contact-change notice failed', JSON.stringify({project_id: id, error: e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200)})); return null; });
      notice = {...notice, delivered: !!sent?.delivered, channel: sent?.channel ?? 'log'};
    }
    // Local/CI only: the mail stub log (the same dev log one-time codes go to), so tests can read the notice.
    if (old && otpDevMode() && process.env.SCOPEFLOW_OTP_DEV_LOG) { try { appendFileSync(process.env.SCOPEFLOW_OTP_DEV_LOG, JSON.stringify({kind: 'notice', event: 'contact_changed_old_address', project_id: id, to: old, text, at}) + '\n'); } catch { /* dev log only */ } }
    return json({changed: true, field, contact_since: since, contact_history: {...record, signature}, notice});
  } catch (e) {
    if (String(e).includes('closed this account')) return json({error: 'This account is closed; the project is read-only.', code: 'account_closed'}, 409);
    return failure(e);
  }
}
