import { getConnection } from '../../db/connection.mjs';
import { db } from '../server';
import { IDEMPOTENCY_TTL_MS } from '../idempotency';
import { posthogBatch, posthogConfig, type EventRow } from '../analytics';
import type { Sql } from './sql';

/** One-time codes hold the client's e-mail address or phone number in plain text. What a decision needs is in its own record, so the code's row goes after this many days (SEC-02). */
export const OTP_KEEP_DAYS = 30;

/** Expired idempotency keys (M28), OAuth codes a day past expiry (used ones are kept that long for replay detection, M23), expired OAuth tokens cron runs older than 90 days (M31), one-time codes older than 30 days (unless the project is on legal hold), files uploaded a day ago that nothing kept and WhatsApp message ids after 30 days. Idempotent. */
export async function housekeeping() {
  const now = Date.now();
  const [keys, codes, tokens, runs, files, seen, otps, accounts] = await db().batch([
    db().prepare('DELETE FROM scopeflow.idempotency_keys WHERE created < ?').bind(new Date(now - IDEMPOTENCY_TTL_MS).toISOString()),
    db().prepare('DELETE FROM oauth_codes WHERE expires < ?').bind(new Date(now - 86400_000).toISOString()),
    db().prepare('DELETE FROM oauth_tokens WHERE expires < ?').bind(new Date(now).toISOString()),
    db().prepare('DELETE FROM scopeflow.cron_runs WHERE started < ?').bind(new Date(now - 90 * 86400_000).toISOString()),
    db().prepare('DELETE FROM scopeflow.side_files WHERE entry_seq IS NULL AND created < ?').bind(new Date(now - 86400_000).toISOString()),
    // Meta stops repeating a message after a week.
    db().prepare('DELETE FROM scopeflow.wa_seen WHERE created < ?').bind(new Date(now - 30 * 86400_000).toISOString()),
    db().prepare('DELETE FROM review_otps o WHERE o.created < ? AND NOT EXISTS (SELECT 1 FROM versions v JOIN projects p ON p.id=v.project_id WHERE v.id=o.version_id AND p.legal_hold)').bind(new Date(now - OTP_KEEP_DAYS * 86400_000).toISOString()),
    // MON-PAY-02: kept at least a week after the account was closed, and longer (up to 30 days) while an unpaid order could still settle.
    db().prepare("DELETE FROM scopeflow.payment_accounts a USING scopeflow.owner_tombstones t WHERE t.owner=a.owner AND a.status='disconnected' AND a.disconnected_at<=t.deleted AND a.disconnected_at < ? AND NOT EXISTS (SELECT 1 FROM scopeflow.payments x WHERE x.account_id=a.id AND x.status='created' AND x.created::timestamptz > ?::timestamptz)").bind(new Date(now - 7 * 86400_000).toISOString(), new Date(now - 30 * 86400_000).toISOString()),
  ]);
  return { idempotency_keys: keys.meta.changes, oauth_codes: codes.meta.changes, oauth_tokens: tokens.meta.changes, cron_runs: runs.meta.changes, unkept_files: files.meta.changes, whatsapp_ids: seen.meta.changes, one_time_codes: otps.meta.changes, closed_payment_accounts: accounts.meta.changes };
}

/** SF-14: sends new events to PostHog (EU) when POSTHOG_KEY is set, in batches of 500, and purges events older than 400 days either way. */
export async function exportAnalytics(): Promise<{ exported: number; purged: number; export?: string; error?: string }> {
  const purged = await db().prepare("DELETE FROM scopeflow.analytics_events WHERE created < now() - interval '400 days'").run();
  const config = posthogConfig();
  if (!config) return { exported: 0, purged: purged.meta.changes, export: 'off' };
  let exported = 0;
  for (let round = 0; round < 20; round++) {
    // JOB-15: the batch stays locked while it is sent, and a second export skips it, so no event is sent twice.
    const sent = await (getConnection() as unknown as Sql).begin(async tx => {
      const rows = await tx.unsafe('SELECT id, event, owner, project_id, props, created::text AS created FROM scopeflow.analytics_events WHERE exported IS NULL ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED') as unknown as EventRow[];
      if (!rows.length) return 0;
      const r = await fetch(config.host + '/batch/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(posthogBatch(rows, config.key)), signal: AbortSignal.timeout(15000) });
      if (!r.ok) return `PostHog refused the batch (HTTP ${r.status}).`;
      await tx.unsafe('UPDATE scopeflow.analytics_events SET exported=now() WHERE id = ANY($1)', [rows.map(x => x.id)]);
      return rows.length;
    });
    if (typeof sent === 'string') return { exported, purged: purged.meta.changes, error: sent };
    if (!sent) break;
    exported += sent;
  }
  return { exported, purged: purged.meta.changes, export: 'posthog' };
}
