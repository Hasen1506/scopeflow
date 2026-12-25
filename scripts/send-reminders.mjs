// Automatic reminders from a runner with database access: lib/jobs/reminders.ts has the rules. The app
// also runs this job by itself (lib/jobs/index.ts). Needs DATABASE_URL, APP_URL, SCOPEFLOW_MAIL_FROM and a
// mail provider. `--dry-run` lists what would be sent and changes nothing.
import {registerHooks} from 'node:module';
// lib/*.ts use extensionless relative imports; resolve them to .ts files.
registerHooks({resolve(specifier, context, next) {
  if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) { try { return next(specifier + '.ts', context); } catch { /* fall through */ } }
  return next(specifier, context);
}});
const {createConnection} = await import('../db/connection.mjs');
const {sendReminders} = await import('../lib/jobs/reminders.ts');

const origin = process.env.APP_URL?.trim().replace(/\/$/, '');
if (!origin) { console.error('Set APP_URL to the public origin so reminders can link to the review page.'); process.exit(1); }
const sql = createConnection();
try { console.log(JSON.stringify(await sendReminders(sql, {origin, dryRun: process.argv.includes('--dry-run')}))); }
finally { await sql.end(); }
