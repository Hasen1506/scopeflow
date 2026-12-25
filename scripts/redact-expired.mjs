// Daily retention from a runner with database access: lib/jobs/retention.ts has the rules. The app also
// runs this job by itself (lib/jobs/index.ts). Needs DATABASE_URL.
import {registerHooks} from 'node:module';
// lib/*.ts use extensionless relative imports; resolve them to .ts files.
registerHooks({resolve(specifier, context, next) {
  if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) { try { return next(specifier + '.ts', context); } catch { /* fall through */ } }
  return next(specifier, context);
}});
const {createConnection} = await import('../db/connection.mjs');
const {applyRetention} = await import('../lib/jobs/retention.ts');

const sql = createConnection();
try { console.log(JSON.stringify(await applyRetention(sql))); } finally { await sql.end(); }
