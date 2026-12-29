#!/usr/bin/env node
// M31/H15: cron runner. `node scripts/cron.mjs <job> [<job> ...]`
//
// Each job runs in its own child process, so one job throwing (for example reminders when mail is
// misconfigured) never stops the next one (for example reconcile). Every run is recorded in
// scopeflow.cron_runs (start, end, status, exit code, the last lines of output), which
// /api/readiness turns into "last run / stale / failed" per job. Render runs one cron service per
// job group (render.yaml); every job is idempotent, so a retry is harmless. A job that another runner, or
// the app itself (lib/jobs/index.ts), is running right now is left to it, and one that hangs is stopped
// after 15 minutes (JOB-15).
// Exits non-zero when any job failed, after all of them ran.
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createConnection} from '../db/connection.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const here = (name) => path.join(root, 'scripts', name);

/** Job name → script. `cron-call.mjs <path>` POSTs to the web service with the operator token. */
export const JOBS = {
  notify: [here('drain-notifications.mjs')],
  retention: [here('redact-expired.mjs')],
  reminders: [here('send-reminders.mjs'), '--quiet-at-night'],
  reconcile: [here('reconcile-payments.mjs')],
  'check-models': [here('check-models.mjs')],
  heads: [here('cron-call.mjs'), 'heads'],
  analytics: [here('cron-call.mjs'), 'analytics'],
  housekeeping: [here('cron-call.mjs'), 'housekeeping'],
};

const TIMEOUT_MS = 15 * 60_000;
/** A run still marked as running after an hour is taken for dead, as in lib/jobs/index.ts. */
const DEAD_MS = 60 * 60_000;

function runChild(argv, env, timeoutMs) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, argv, {env, stdio: ['ignore', 'pipe', 'pipe']});
    let tail = '';
    const keep = chunk => { const text = chunk.toString(); process.stdout.write(text); tail = (tail + text).slice(-2000); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => { tail += `\nstopped after ${Math.round(timeoutMs / 1000)} seconds`; child.kill('SIGKILL'); }, timeoutMs);
    child.on('error', e => { clearTimeout(timer); tail += String(e); resolve({code: 1, tail}); });
    child.on('close', code => { clearTimeout(timer); resolve({code: code ?? 1, tail}); });
  });
}

/**
 * Runs the jobs one after another, each in its own process, recording each in cron_runs.
 * `scripts` overrides a job's script (tests); `sql` reuses a connection.
 */
export async function runJobs(names, {scripts = {}, env = process.env, sql = null, timeoutMs = TIMEOUT_MS} = {}) {
  const db = sql ?? createConnection(env.DATABASE_URL);
  const results = [];
  try {
    for (const job of names) {
      const argv = scripts[job] ? [].concat(scripts[job]) : JOBS[job];
      const id = randomUUID();
      const started = new Date().toISOString();
      if (!argv) {
        await db`INSERT INTO scopeflow.cron_runs (id, job, started, finished, status, exit_code, detail) VALUES (${id}, ${job}, ${started}, ${started}, 'failed', ${2}, ${'unknown job'})`;
        results.push({job, status: 'failed', code: 2});
        continue;
      }
      // The same lock as claim() in lib/jobs/index.ts: looking and claiming are one step.
      const [mine] = await db.begin(async tx => {
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'scopeflow:job:' + job}, 0))`;
        return tx`INSERT INTO scopeflow.cron_runs (id, job, started, status) SELECT ${id}, ${job}, ${started}, 'running'
          WHERE NOT EXISTS (SELECT 1 FROM scopeflow.cron_runs WHERE job = ${job} AND status = 'running' AND started > ${new Date(Date.now() - DEAD_MS).toISOString()}) RETURNING id`;
      });
      if (!mine) {
        console.log(JSON.stringify({cron: job, status: 'skipped', reason: 'already running'}));
        results.push({job, status: 'skipped', code: 0});
        continue;
      }
      const {code, tail} = await runChild(argv, env, timeoutMs);
      const status = code === 0 ? 'ok' : 'failed';
      await db`UPDATE scopeflow.cron_runs SET finished=${new Date().toISOString()}, status=${status}, exit_code=${code}, detail=${tail.slice(-2000)} WHERE id=${id}`;
      console.log(JSON.stringify({cron: job, status, exit_code: code}));
      results.push({job, status, code});
    }
  } finally {
    if (!sql) await db.end();
  }
  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2);
  if (!names.length) { console.error(`Usage: node scripts/cron.mjs <job> [...]; jobs: ${Object.keys(JOBS).join(', ')}`); process.exit(2); }
  const results = await runJobs(names);
  process.exit(results.every(r => r.status !== 'failed') ? 0 : 1);
}
