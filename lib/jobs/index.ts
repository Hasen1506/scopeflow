// The scheduled work, run by the app itself.
//
// Every job here used to need a scheduler with a secret and sometimes a database password; on a host
// without one, nothing was reminded, no list of records was published and no client data expired, and
// nobody was told. Now POST /api/jobs/tick does whatever is due. The workspace calls it when an owner opens
// the app and .github/workflows/cron.yml calls it every hour; neither needs a secret, because a caller can
// only make due work happen on time. Runs are claimed in scopeflow.cron_runs under a lock, so two callers,
// or a separate scheduler (scripts/cron.mjs), never do the same job twice.
import {getConnection} from '../../db/connection.mjs';
import {getDatabase as db} from '../../db/client';
import {checkModels} from '../llm';
import {publishDigest} from '../heads';
import {pruneBodies} from '../mail-outbox';
import {drainNotifyEvents} from '../notify';
import {housekeeping, exportAnalytics} from './housekeeping';
import {reconcilePayments} from './reconcile';
import {sendReminders} from './reminders';
import {applyRetention} from './retention';
import type {Sql} from './sql';

const sql = () => getConnection() as unknown as Sql;
const yesterday = () => new Date(Date.now() - 86400_000).toISOString().slice(0, 10);

/** Model retirement warnings, kept for /api/readiness and cleared when a model is fine again. */
async function modelWarnings() {
  const results = await checkModels(process.env, {chain: true});
  for (const r of results) {
    const key = `model-check:${r.provider}:${r.model}`;
    if (r.warning) await db().prepare("INSERT INTO scopeflow.readiness_warnings (key,source,message,at) VALUES (?,'ai',?,?) ON CONFLICT (key) DO UPDATE SET message=excluded.message,at=excluded.at").bind(key, r.warning, new Date().toISOString()).run();
    else await db().prepare('DELETE FROM scopeflow.readiness_warnings WHERE key=? OR key=?').bind(key, `model:${r.provider}:${r.model}`).run();
  }
  return {checked: results.length, warnings: results.filter(r => r.warning).length};
}

type Job = {
  /** Minutes between runs. */ every: number;
  run: (origin: string) => Promise<unknown>;
};
/** In the order they run. What a client is waiting for goes first. */
export const JOBS: Record<string, Job> = {
  notify: {every: 10, run: async () => { const sent = await drainNotifyEvents({limit: 100, budgetMs: 8_000}); await pruneBodies(); return {processed: sent.length, delivered: sent.filter(r => r.delivered).length, failed: sent.filter(r => r.status === 'failed').length}; }},
  heads: {every: 6 * 60, run: async () => { const d = await publishDigest(yesterday()); return {date: d.date, projects: d.projects, signed: !!d.signature, timestamped: !!d.tsa_token}; }},
  reminders: {every: 4 * 60, run: origin => sendReminders(sql(), {origin, quietAtNight: true})},
  reconcile: {every: 6 * 60, run: async () => { const r = await reconcilePayments(); return {repaired: r.repaired, checked: r.checked, unreachable: r.unreachable, refunds: r.refunds.length, inbox_failed: r.inbox.failed, failed: r.unreachable + r.inbox.failed}; }},
  retention: {every: 20 * 60, run: () => applyRetention(sql())},
  housekeeping: {every: 20 * 60, run: housekeeping},
  analytics: {every: 20 * 60, run: async () => { const r = await exportAnalytics(); if (r.error) throw new Error(r.error); return r; }},
  'check-models': {every: 20 * 60, run: modelWarnings},
};
/** A failed run is tried again after this long; one still marked as running after it is taken for dead. */
const RETRY_MINUTES = 60;

/** Claims `job` when it is due: the run's id, or null. A lock makes the check and the claim one step. */
export async function claim(job: string, every: number, now = Date.now()): Promise<string | null> {
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const row = await db().prepare(`INSERT INTO scopeflow.cron_runs (id,job,started,status) SELECT ?,?,?,'running'
    WHERE NOT EXISTS (SELECT 1 FROM scopeflow.cron_runs WHERE job=? AND ((status='ok' AND started>?) OR (status<>'ok' AND started>?))) RETURNING id`)
    .bind(crypto.randomUUID(), job, new Date(now).toISOString(), job, ago(every), ago(Math.min(every, RETRY_MINUTES))).lock('scopeflow:job:' + job).first<{id: string}>();
  return row?.id ?? null;
}

/** JOB-15: a run that returns `failed: n` did part of its work: it counts as failed, keeps its detail, and is tried again sooner. */
export const outcomeOf = (detail: unknown): 'ok' | 'failed' => Number((detail as {failed?: unknown} | null)?.failed) > 0 ? 'failed' : 'ok';

export type JobResult = {job: string; status: 'ok' | 'failed'; detail: unknown};
/** Runs what is due, one after another (least-recently-run first so no fast job starves older ones), starting nothing new after `budgetMs`. */
export async function runDueJobs(origin: string, {budgetMs = 20_000}: {budgetMs?: number} = {}): Promise<JobResult[]> {
  const begun = Date.now(), done: JobResult[] = [];
  const lastRows = await db().prepare('SELECT job, max(started) AS last_started FROM scopeflow.cron_runs GROUP BY job').all<{job: string; last_started: string}>();
  const lastBy = new Map(lastRows.results.map(r => [r.job, r.last_started]));
  const ordered = Object.entries(JOBS).sort(([a], [b]) => (lastBy.get(a) ?? '').localeCompare(lastBy.get(b) ?? ''));
  for (const [job, {every, run}] of ordered) {
    if (Date.now() - begun > budgetMs) break;
    const id = await claim(job, every);
    if (!id) continue;
    let status: JobResult['status'] = 'ok', detail: unknown;
    try { detail = await run(origin); status = outcomeOf(detail); } catch (e) { status = 'failed'; detail = {error: e instanceof Error ? e.message.slice(0, 500) : 'failed'}; console.error(`ContractLock job ${job} failed`, detail); }
    await db().prepare('UPDATE scopeflow.cron_runs SET finished=?,status=?,exit_code=?,detail=? WHERE id=?').bind(new Date().toISOString(), status, status === 'ok' ? 0 : 1, JSON.stringify(detail ?? null).slice(0, 2000), id).run();
    done.push({job, status, detail});
  }
  return done;
}
