// Daily retention, run by the app itself (lib/jobs/index.ts) or by scripts/redact-expired.mjs. Same rules
// as lib/retention.ts, from the shared SQL in lib/retention-sql.ts:
//  * client network data: after a project's retention_days, else the owner's context_retention_days,
//    else SCOPEFLOW_CONTEXT_RETENTION_DAYS, the IP address and user agent stored with client
//    decisions and client ledger entries become "redacted" (signed fields stay untouched);
//  * archived drafts: with the owner's draft_expiry_days set, archived projects that never got a
//    client decision or ledger entry are deleted that many days after archiving;
//  * unsaved scope drafts kept with the account are removed after 90 days without an edit;
//  * H10 (WS-08): projects of closed accounts (tombstones) are purged after their retain_until.
// Projects on legal hold are skipped by all of them. M32/M26b: this job is where redaction runs;
// reading the project list never redacts. Default retention: 180 days (SCOPEFLOW_CONTEXT_RETENTION_DAYS).
import type {Row, Sql} from './sql';
import {postgresQuery} from '../../db/client';
import {deleteDraftQuery, expiredDraftsQuery, expiredTombstonesQuery, purgeTombstoneQuery, redactionQueries, RETENTION_PAGE, serverRetentionDefault, staleUnsavedDraftsQuery} from '../retention-sql';

const run = (tx: Sql, [text, params]: [string, unknown[]]) => tx.unsafe(postgresQuery(text), params);

export async function applyRetention(sql: Sql) {
  const serverDefault = serverRetentionDefault(process.env);
  const at = new Date().toISOString();
  const q = redactionQueries(null, serverDefault, at);
  const {versions, entries} = await sql.begin(async tx => {
    await tx.unsafe("SELECT set_config('scopeflow.redact', 'on', true)");
    return {versions: (await run(tx, q.versions)).count, entries: (await run(tx, q.entries)).count + (await run(tx, q.side)).count};
  });
  // Deletions run inside SECURITY DEFINER functions (migration 0022a); this job never sets the bypass.
  let failed = 0;
  /** JOB-16: page after page, stepping over the rows that stayed, so ones that cannot be deleted never hold up the rest. */
  const each = async (what: string, page: (skip: number) => [string, unknown[]], remove: (row: Row) => Promise<boolean>) => {
    let removed = 0, stayed = 0;
    for (;;) {
      const rows = await run(sql, page(stayed));
      for (const row of rows) {
        try { if (await remove(row)) removed++; else stayed++; }
        catch (e) { stayed++; failed++; console.error(what + ' skipped a project:', e instanceof Error ? e.message : 'unknown'); }
      }
      if (rows.length < RETENTION_PAGE) return removed;
    }
  };
  const drafts = await each('Draft expiry', skip => expiredDraftsQuery(null, at, skip), async ({id, owner}) => (await run(sql, deleteDraftQuery(id, owner)))[0]?.deleted === true);
  const unsaved = (await run(sql, staleUnsavedDraftsQuery(at))).count;
  const purged = await each('Closed-account purge', skip => expiredTombstonesQuery(at, skip), async ({id}) => (await run(sql, purgeTombstoneQuery(id, at)))[0]?.purged === true);
  return {redacted_versions: versions, redacted_entries: entries, expired_drafts: drafts, stale_unsaved_drafts: unsaved, purged_closed_projects: purged, failed, server_default_retention_days: serverDefault, at};
}
