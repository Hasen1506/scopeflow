// LED-01: SQL_* deployments (Cloud Run) once wrote to the `public` schema, without the guards that
// protect signed records. The migration must build the real schema in both ways of connecting, refuse
// to hide data left in `public`, and move it only when asked, exactly and all at once.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import pg from 'pg';
import {database} from './support.mjs';

const NAME = `scopeflow_public_${process.pid}`;
let admin, url, client;
const env = extra => { const e = {...process.env, ...extra}; delete e.DATABASE_MIGRATION_URL; return e; };
/** Runs the migration as Cloud Run would: SQL_* variables and no DATABASE_URL. */
function migrate(...args) {
  const e = env({SQL_HOST: url.hostname, SQL_USER: url.username, SQL_PASSWORD: decodeURIComponent(url.password), SQL_DB_NAME: NAME});
  delete e.DATABASE_URL;
  const r = spawnSync(process.execPath, ['scripts/migrate.mjs', ...args], {encoding: 'utf8', env: e});
  return {code: r.status, out: r.stdout + r.stderr};
}
before(async () => {
  admin = await database();
  await admin.query(`CREATE DATABASE ${NAME}`);
  url = new URL(process.env.DATABASE_URL); url.pathname = '/' + NAME;
  client = new pg.Client({connectionString: url.href}); await client.connect();
});
after(async () => { await client?.end(); await admin?.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`); await admin?.end?.(); });

test('data in the public schema is not hidden, and is moved exactly when asked', async () => {
  // The old state: every table in `public`, no guards.
  const files = readdirSync('db/migrations').filter(f => f.endsWith('.sql')).sort();
  await client.query('CREATE SCHEMA scopeflow; CREATE TABLE scopeflow._migrations (name text PRIMARY KEY, checksum text NOT NULL)');
  for (const f of files) await client.query(readFileSync('db/migrations/' + f, 'utf8'));
  const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='scopeflow'")).rows.map(r => r.tablename);
  for (const t of tables) await client.query(`CREATE TABLE public."${t}" (LIKE scopeflow."${t}" INCLUDING DEFAULTS)`);
  await client.query('DROP SCHEMA scopeflow CASCADE');
  await client.query(`INSERT INTO public.projects (id,owner,latest,created) VALUES ('p1','o1',1,'2026-11-01T00:00:00.000Z')`);
  await client.query(`INSERT INTO public.versions (id,project_id,version,token,content,status,signer,created,decided,signature) VALUES ('v1','p1',1,repeat('a',64),'{"title":"Signed"}','approved','Ada','2026-11-01T00:00:00.000Z','2026-11-02T00:00:00.000Z','kid.sig')`);
  await client.query(`INSERT INTO public.ledger_entries (id,project_id,seq,kind,baseline_version,actor,payload,prev_hash,hash,created,signature) VALUES ('e1','p1',1,'goodwill',1,'owner','{"title":"x"}',repeat('0',64),repeat('b',64),'2026-11-03T00:00:00.000Z','kid.sig')`);

  const refused = migrate();
  assert.notEqual(refused.code, 0); assert.match(refused.out, /1 project\(s\) in the "public" schema/);
  assert.equal((await client.query("SELECT to_regnamespace('scopeflow') AS s")).rows[0].s, null, 'nothing was changed');

  const moved = migrate('--adopt-public');
  assert.equal(moved.code, 0, moved.out); assert.match(moved.out, /versions: 1 row\(s\) moved/);
  for (const t of ['projects', 'versions', 'ledger_entries']) {
    const [a, b] = await Promise.all(['public', 'scopeflow'].map(s => client.query(`SELECT to_jsonb(t) AS row FROM ${s}.${t} t`)));
    assert.deepEqual(b.rows, a.rows, t);
  }
  await assert.rejects(client.query("UPDATE scopeflow.versions SET signer='Forged'"), /immutable|decided/i);
  await assert.rejects(client.query('DELETE FROM scopeflow.ledger_entries'), /./);
  const again = migrate();
  assert.equal(again.code, 0, again.out); assert.match(again.out, /up to date/);
});
