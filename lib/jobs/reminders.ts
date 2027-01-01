// Automatic reminders, run by the app itself (lib/jobs/index.ts) or by scripts/send-reminders.mjs. For every owner who
// turned on "Remind clients automatically" (business_profiles.auto_remind_days), emails a reminder
// for each latest version still awaiting a decision once it has waited that many days since it was
// saved or last emailed. Same limits as the manual button (lib/mail.ts): at most one email a day
// and three reminders per version; archived projects, revoked links and projects without a client
// email are skipped. Needs SCOPEFLOW_MAIL_FROM and a mail provider.
//
// Then, for the same owners, payment reminders for overdue invoices (Net-X): what the client's own
// page shows as overdue under the agreement in force (clientInvoices(): payments, credit notes,
// receipt vouchers and TDS certificates across versions). An invoice past its due date gets a reminder on the day after it falls
// due and then every auto_remind_days, at most three in all (scopeflow.invoice_reminders).
// `dryRun` lists what would be sent and changes nothing.
//
// WS-06: reminders are `bulk` mail (lib/mail-router.ts: SES first, then Resend; SCOPEFLOW_MAIL_ROUTES)
// with failover, a List-Unsubscribe header (one click stops reminders only), the shared suppression
// list (bounces, complaints, unsubscribes) and the per-recipient daily cap; each one is a row in
// scopeflow.mail_outbox, which sends it once and retries it (lib/mail-outbox.ts). An invoice's expected TDS is never chased: an invoice whose open amount is
// no more than its TDS (paid net of TDS, awaiting the certificate) gets no payment reminder, and the
// amount in a reminder excludes the TDS portion. Instead, such an invoice gets a TDS-certificate
// (Form 16A) reminder at most once a quarter once the certificate is due, four at most
// (lib/reminder-rules.ts). Projects whose owner deleted their account (tombstoned,
// projects.owner_deleted, WS-08) and projects with client notices switched off (notify_client) get
// no reminders.
import type {Row, Sql} from './sql';
import {formatMoney} from '../currency';
import {autoReminderDue, brandEmail, invoiceReminderEmail, localMail, reminderEmail, tdsCertificateEmail, unsubscribeHeaders, type SignatureEmail} from '../mail';
import {blocks, MailCapError, MAX_ATTEMPTS, recipientDailyCap, reminderKey, sendViaOutbox, suppression} from '../mail-outbox';
import {routeFor} from '../mail-router';
import {unsubscribeUrl} from '../unsubscribe';
import {invoiceReminderDue} from '../invoice-status';
import {clientInvoices, todayIn} from '../invoice-server';
import type {LedgerEntry} from '../ledger';
import type {Scope} from '../scope';
import {invoicePlan, tdsCertificateReminderKey, tdsQuarterOf} from '../reminder-rules';

type DueInvoice = Row & {open: number; days_overdue: number; sent: number};
type Certificate = Row & {tds: number; quarter: string; quarter_label: string};

/** 8:00 to 20:00 where the project is. */
export function daytime(zone: string | null, now: number) {
  let hour: number;
  try { hour = Number(new Intl.DateTimeFormat('en-GB', {timeZone: zone || 'UTC', hour: '2-digit', hourCycle: 'h23'}).format(new Date(now))); } catch { return true; }
  return hour >= 8 && hour < 20;
}
type Bulk = {owner: string; project_id: string; event: string; to: string; message: SignatureEmail; dedupe: string; fromName: string | null; replyTo: string | null};
/**
 * One bulk email through the outbox. `sent`: a provider took it (or dev log recorded it), with its send time;
 * `queued`: the outbox is still retrying it, so bookkeeping waits; `skipped`: a limit, the suppression list or too
 * many failed tries hold it back for now; `failed`: tried again on the next run.
 */
async function sendBulk(sql: Sql, origin: string, {owner, project_id, event, to, message, dedupe, fromName, replyTo}: Bulk): Promise<{status: 'sent' | 'queued' | 'skipped' | 'failed'; at?: string | null}> {
  const rcpt = to.trim().toLowerCase();
  const reason = await suppression(rcpt);
  if (blocks(reason, 'bulk')) { console.error(JSON.stringify({project_id, skipped: 'suppressed', reason})); return {status: 'skipped'}; }
  // D8: a rolling 24 hours, not since UTC midnight (05:30 IST), so the cap cannot reset mid-morning.
  const since = new Date(Date.now() - 86400_000).toISOString();
  const [count] = await sql`SELECT COUNT(*)::int AS n FROM scopeflow.mail_outbox WHERE owner = ${owner} AND recipient = ${rcpt} AND class <> 'auth' AND created >= ${since} AND status IN ('queued','sent','dev_log','failed') AND dedupe_key IS DISTINCT FROM ${dedupe}`;
  if (count.n >= recipientDailyCap()) { console.error(JSON.stringify({project_id, skipped: 'recipient_cap'})); return {status: 'skipped'}; }
  try {
    const row = await sendViaOutbox({owner, project_id, event, cls: 'bulk', to: rcpt, message, headers: unsubscribeHeaders(unsubscribeUrl(rcpt, origin)), fromName, replyTo, dedupeKey: dedupe, again: true});
    if (row.status === 'sent' || row.status === 'dev_log') return {status: 'sent', at: row.sent};
    if (row.status === 'queued') return {status: 'queued'};
    if (row.status === 'suppressed') return {status: 'skipped'};
    console.error(JSON.stringify({project_id, error: row.last_error}));
    return {status: row.duplicate && row.attempts >= MAX_ATTEMPTS ? 'skipped' : 'failed'};
  } catch (e) {
    if (e instanceof MailCapError) { console.error(JSON.stringify({project_id, skipped: e.code})); return {status: 'skipped'}; }
    throw e;
  }
}
/** The owner's brand for the email header (lib/mail.ts brandEmail), from the business profile columns. */
const brandOf = (origin: string, r: Row) => (r.brand_color || r.logo_hash) ? {name: r.business_name ?? '', color: r.brand_color, logoUrl: r.logo_hash ? `${origin}/api/brand/${r.logo_hash}` : null} : null;

export async function sendReminders(sql: Sql, {origin, dryRun = false, quietAtNight = false}: {origin: string; dryRun?: boolean; quietAtNight?: boolean}): Promise<Record<string, unknown>> {
  if (!routeFor('bulk').length && !dryRun) return {sent: 0, skipped: 'email delivery is not configured'};
  // JOB-02: without the secret for unsubscribe links not one reminder can be written. That fails the whole
  // run, loudly, instead of every email quietly.
  if (!dryRun) unsubscribeUrl('check@example.test', origin);
  const cols = new Set((await sql`SELECT column_name FROM information_schema.columns WHERE table_schema = 'scopeflow' AND table_name = 'projects' AND column_name IN ('owner_deleted', 'notify_client')`).map(r => r.column_name));
  // WS-08 tombstones: a project whose owner deleted their account is read-only and never chased.
  // (Fixed SQL text only: db/connection.mjs's tagged template binds values, it has no fragments.)
  const live = cols.has('owner_deleted') ? ' AND p.owner_deleted IS NULL' : '';
  const noticesOn = cols.has('notify_client') ? ' AND p.notify_client' : '';
  const rows = await sql.unsafe(`SELECT p.id, p.owner, p.client_email, p.last_sent, p.sent_version, p.reminders, p.timezone, v.version, v.token, v.content, v.created, b.auto_remind_days, b.business_name, b.brand_color, b.logo_hash, b.reply_to, COALESCE(oc.email_verified, false) AS verified, oc.email AS owner_email
    FROM scopeflow.projects p JOIN scopeflow.versions v ON v.project_id = p.id AND v.version = p.latest
    JOIN scopeflow.business_profiles b ON b.owner = p.owner LEFT JOIN scopeflow.owner_contacts oc ON oc.owner = p.owner
    WHERE b.auto_remind_days IS NOT NULL AND p.archived IS NULL AND v.status = 'pending' AND v.revoked = 0 AND p.client_email IS NOT NULL${live}${noticesOn}`);
  const now = Date.now();
  const {due: overdue, certificates: missing, unreadable} = await overdueInvoices(sql, now, live + noticesOn);
  // From the app itself the job runs at any hour: nobody is emailed at night, their next turn is hours away.
  const awake = (zone: string | null) => !quietAtNight || daytime(zone, now);
  const invoiceDue = overdue.filter(i => awake(i.timezone)), certificates = missing.filter(i => awake(i.timezone));
  const due = rows.filter(r => awake(r.timezone) && autoReminderDue({last_sent: r.last_sent, sent_version: r.sent_version, reminders: r.reminders, version: r.version, created: r.created, auto_days: r.auto_remind_days}, now));
  if (dryRun) return {dry_run: true, due: due.map(r => ({project_id: r.id, version: r.version, to: r.client_email})), invoices: invoiceDue.map(i => ({project_id: i.project_id, number: i.number, to: i.client_email, days_overdue: i.days_overdue})), tds_certificates: certificates.map(i => ({project_id: i.project_id, number: i.number, to: i.client_email, quarter: i.quarter}))};
  let sent = 0, queued = 0, failed = unreadable, skipped = 0;
  /** One reminder; `used` marks its turn as taken once delivered, so the next one gets a turn of its own. One that fails stops no other. */
  const turn = async (what: Record<string, unknown>, send: () => ReturnType<typeof sendBulk>, used?: (at: string) => Promise<unknown>) => {
    try {
      const outcome = await send();
      if (outcome.status === 'failed') failed++;
      if (outcome.status === 'skipped') skipped++;
      if (outcome.status === 'queued') queued++;
      if (outcome.status !== 'sent') return false;
      await used?.(outcome.at ?? new Date().toISOString());
      return true;
    } catch (e) {
      failed++;
      console.error(JSON.stringify({...what, error: e instanceof Error ? e.message.slice(0, 200) : 'send failed'}));
      return false;
    }
  };
  for (const r of due) {
    if (await turn({project_id: r.id}, () => {
      const content = JSON.parse(r.content);
      const message = brandEmail(localMail('reminder', content.language, {client: content.client, title: content.title, link: `${origin}/review/${r.token}`}) ?? reminderEmail({title: content.title, client: content.client, version: r.version, reviewUrl: `${origin}/review/${r.token}`, days: Math.floor((now - Date.parse(r.created)) / 86400_000)}), brandOf(origin, r));
      return sendBulk(sql, origin, {owner: r.owner, project_id: r.id, event: 'scope_reminder', to: r.client_email, message, dedupe: reminderKey(r.id, r.version, r.client_email, r.last_sent), fromName: r.verified ? r.business_name : null, replyTo: r.reply_to || (r.verified ? r.owner_email : null)});
      // Same bookkeeping as the manual reminder; the WHERE clause keeps a concurrent manual send from being double counted.
    }, at => sql`UPDATE scopeflow.projects SET last_sent = ${at}, reminders = CASE WHEN sent_version = ${r.version} THEN reminders + 1 ELSE 1 END, sent_version = ${r.version}
        WHERE id = ${r.id} AND last_sent IS NOT DISTINCT FROM ${r.last_sent}`)) sent++;
  }
  let invoiceSent = 0;
  for (const i of invoiceDue) {
    if (await turn({invoice: i.number}, () => {
      const message = brandEmail(localMail('reminder', i.language, {client: i.client, title: i.title, number: i.number, amount: money(i.open, i.currency), link: `${origin}/review/${i.token}`, seller: i.seller}) ?? invoiceReminderEmail({title: i.title, client: i.client, number: i.number, amount: money(i.open, i.currency), due: i.due, days: i.days_overdue, reviewUrl: `${origin}/review/${i.token}`, seller: i.seller}), brandOf(origin, i));
      return sendBulk(sql, origin, {owner: i.owner, project_id: i.project_id, event: 'payment_reminder', to: i.client_email, message, dedupe: `payment_reminder:${i.project_id}:${i.seq}:${i.sent + 1}`, fromName: i.verified ? i.business_name : null, replyTo: i.reply_to || (i.verified ? i.owner_email : null)});
    }, at => sql`INSERT INTO scopeflow.invoice_reminders (invoice_id, sent) SELECT ${i.id}, ${at} WHERE (SELECT COUNT(*) FROM scopeflow.invoice_reminders WHERE invoice_id = ${i.id}) = ${i.sent}::int`)) invoiceSent++;
  }
  let certificateSent = 0;
  for (const i of certificates) {
    if (await turn({invoice: i.number}, () => {
      const message = brandEmail(tdsCertificateEmail({title: i.title, client: i.client, seller: i.seller, number: i.number, amount: money(i.tds, i.currency), quarter: i.quarter_label, reviewUrl: `${origin}/review/${i.token}`}), brandOf(origin, i));
      return sendBulk(sql, origin, {owner: i.owner, project_id: i.project_id, event: 'tds_certificate_reminder', to: i.client_email, message, dedupe: `tds_certificate:${i.project_id}:${i.seq}:${i.quarter}`, fromName: i.verified ? i.business_name : null, replyTo: i.reply_to || (i.verified ? i.owner_email : null)});
    })) certificateSent++;
  }
  return {sent, queued, failed, skipped, checked: rows.length, invoice_reminders: invoiceSent, invoices_overdue: invoiceDue.length, tds_certificate_reminders: certificateSent};
}


function money(amount: number, currency: string) {
  try { return formatMoney(amount, currency); }
  catch { return `${amount.toFixed(2)} ${currency}`; }
}

/**
 * Overdue invoices of owners with automatic reminders on, whose clients have an email and an
 * approved review link (`due`), and invoices paid net of TDS whose certificate reminder is due
 * this quarter (`certificates`). `filter` adds the tombstone and notify_client conditions.
 *
 * JOB-03: what is open comes from clientInvoices(), the numbers on the client's own page, under the
 * agreement in force: a newer draft does not stop the reminders, and an unpaid invoice of a version
 * that was replaced is still chased.
 */
async function overdueInvoices(sql: Sql, now: number, filter: string) {
  const projects = await sql.unsafe(`SELECT p.id, p.owner, p.client_email, p.timezone, v.version, v.token, v.content, b.auto_remind_days, b.business_name, b.brand_color, b.logo_hash, b.reply_to, COALESCE(oc.email_verified, false) AS verified, oc.email AS owner_email
    FROM scopeflow.projects p JOIN scopeflow.business_profiles b ON b.owner = p.owner LEFT JOIN scopeflow.owner_contacts oc ON oc.owner = p.owner
    JOIN scopeflow.versions v ON v.project_id = p.id AND v.version = (SELECT max(a.version) FROM scopeflow.versions a WHERE a.project_id = p.id AND a.status = 'approved')
    WHERE b.auto_remind_days IS NOT NULL AND p.archived IS NULL AND p.client_email IS NOT NULL AND v.revoked = 0 AND EXISTS (SELECT 1 FROM scopeflow.invoices i WHERE i.project_id = p.id)${filter}`);
  const due: DueInvoice[] = [], certificates: Certificate[] = [];
  let unreadable = 0;
  for (const p of projects) {
    try {
      const content = JSON.parse(p.content) as Scope;
      const entries = (await sql`SELECT seq, kind, baseline_version, actor, payload, prev_hash, hash, created FROM scopeflow.ledger_entries WHERE project_id = ${p.id} ORDER BY seq`).map(e => ({...e, payload: JSON.parse(e.payload)}) as unknown as LedgerEntry);
      const views = await clientInvoices(p.id, p.version, entries, p.timezone, content);
      const rows = await sql`SELECT i.id, i.seq, i.issued, i.content, ARRAY(SELECT r.sent FROM scopeflow.invoice_reminders r WHERE r.invoice_id = i.id) AS reminders FROM scopeflow.invoices i WHERE i.project_id = ${p.id}`;
      const certSent = await sql`SELECT dedupe_key FROM scopeflow.mail_outbox WHERE project_id = ${p.id} AND event = 'tds_certificate_reminder' AND status IN ('sent', 'dev_log', 'queued')`;
      const today = todayIn(p.timezone);
      for (const v of views) {
        const i = rows.find(x => x.seq === v.seq)!, c = JSON.parse(i.content) as Row, sent = i.reminders as string[];
        // `open` leaves out the TDS the client withholds; invoicePlan() starts from both together.
        // Use v.tds.amount (already reduced for credit notes by clientInvoices()), not raw uncredited c.
        const tds = v.tds?.amount ?? 0, credited = v.tds?.credited ?? 0, withheld = Math.min(Math.max(0, tds - credited), v.open_with_tds);
        const plan = v.open > 0 || v.status === 'paid_net_of_tds' ? invoicePlan({open: v.open + withheld, tds, credited, status: v.status}) : {kind: 'none' as const};
        const base = {language: content.language ?? null, timezone: p.timezone, id: i.id, owner: p.owner, seq: v.seq, project_id: p.id, number: v.number, currency: v.currency, client_email: p.client_email, token: p.token, title: c.project?.title ?? '', client: c.client?.name ?? '', seller: p.business_name ?? '', business_name: p.business_name, brand_color: p.brand_color, logo_hash: p.logo_hash, reply_to: p.reply_to, verified: p.verified, owner_email: p.owner_email};
        if (plan.kind === 'tds_certificate') {
          // Never chase the TDS the client withholds; ask for the certificate once a quarter instead.
          const used = certSent.filter(r => String(r.dedupe_key ?? '').startsWith(`tds_certificate:${p.id}:${v.seq}:`)).map(r => String(r.dedupe_key).split(':').pop() ?? '');
          const issued = String(c.issued ?? i.issued ?? '').slice(0, 10), quarter = tdsCertificateReminderKey(issued, today, used);
          if (quarter) certificates.push({...base, tds: plan.tds, quarter, quarter_label: tdsQuarterOf(issued)?.label ?? ''});
        } else if (plan.kind === 'payment' && invoiceReminderDue(v, sent, p.auto_remind_days, now)) due.push({...base, open: plan.chase, due: v.due, days_overdue: v.days_overdue, sent: sent.length});
      }
    } catch (e) {
      unreadable++;
      console.error(JSON.stringify({project_id: p.id, error: e instanceof Error ? e.message.slice(0, 200) : 'invoices could not be read'}));
    }
  }
  return {due, certificates, unreadable};
}
