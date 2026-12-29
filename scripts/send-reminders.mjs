// Automatic reminders from a runner with database access: lib/jobs/reminders.ts has the rules. The app
// also runs this job by itself (lib/jobs/index.ts). Needs DATABASE_URL, APP_URL, SCOPEFLOW_MAIL_FROM and a
// mail provider. `--dry-run` lists what would be sent and changes nothing;
// `--quiet-at-night` leaves out projects where it is not between 8:00 and 20:00, for a run that repeats.
import {registerHooks} from 'node:module';
// lib/*.ts use extensionless relative imports and `@/` for the project root; resolve them to files.
registerHooks({resolve(specifier, context, next) {
  if (specifier.startsWith('@/')) specifier = new URL('../' + specifier.slice(2), import.meta.url).href;
  if (/^(\.{1,2}\/|file:)/.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) { try { return next(specifier + '.ts', context); } catch { /* fall through */ } }
  return next(specifier, context);
}});
const {getConnection} = await import('../db/connection.mjs');
const {sendReminders} = await import('../lib/jobs/reminders.ts');

const origin = process.env.APP_URL?.trim().replace(/\/$/, '');
if (!origin) { console.error('Set APP_URL to the public origin so reminders can link to the review page.'); process.exit(1); }
const sql = getConnection(); // the pool lib/ uses too
try {
  const result = await sendReminders(sql, {origin, dryRun: process.argv.includes('--dry-run'), quietAtNight: process.argv.includes('--quiet-at-night')});
  console.log(JSON.stringify(result));
  // JOB-02: a run that could not send something says so to the scheduler.
  if (result.failed) process.exitCode = 1;
}
finally { await sql.end(); }
