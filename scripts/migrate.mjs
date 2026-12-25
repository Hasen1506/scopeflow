import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createConnection } from '../db/connection.mjs';

export async function applyPostgresMigrations(sql, directory = new URL('../db/migrations/', import.meta.url), { adoptPublic = false } = {}) {
  const directoryPath = directory instanceof URL ? fileURLToPath(directory) : directory;
  return sql.begin(async transaction => {
    await transaction`SELECT pg_advisory_xact_lock(1935896440)`;
    const stranded = await strandedPublicData(transaction);
    if (stranded && !adoptPublic) throw new Error(`This database keeps ${stranded} project(s) in the "public" schema, written by an older version, and none in "scopeflow". Nothing was changed. Take a backup, then run: npm run db:adopt-public (docs/DEPLOY.md).`);
    await transaction`CREATE SCHEMA IF NOT EXISTS scopeflow`;
    await transaction`REVOKE ALL ON SCHEMA scopeflow FROM PUBLIC`;
    await transaction`CREATE TABLE IF NOT EXISTS scopeflow._migrations (name text PRIMARY KEY, checksum text NOT NULL)`;
    const applied = [];
    for (const name of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
      const text = await readFile(path.join(directoryPath, name), 'utf8');
      const checksum = createHash('sha256').update(text).digest('hex');
      const [existing] = await transaction`SELECT checksum FROM scopeflow._migrations WHERE name=${name}`;
      if (existing) {
        if (existing.checksum !== checksum) throw new Error(`Applied migration changed: ${name}`);
        continue;
      }
      await transaction.unsafe(text);
      await transaction`INSERT INTO scopeflow._migrations (name, checksum) VALUES (${name}, ${checksum})`;
      applied.push(name);
    }
    if (stranded) for (const line of await copyPublicTables(transaction)) applied.push(line);
    return applied;
  });
}

/** LED-01: how many projects sit in `public` while `scopeflow` has none (0: nothing to move). */
async function strandedPublicData(sql) {
  const [t] = await sql`SELECT to_regclass('public.projects') IS NOT NULL AND to_regclass('public.versions') IS NOT NULL AS old, to_regclass('scopeflow.projects') IS NOT NULL AS current`;
  if (!t.old) return 0;
  const [old] = await sql`SELECT count(*)::int AS n FROM public.projects`;
  if (!old.n) return 0;
  if (!t.current) return old.n;
  const [now] = await sql`SELECT count(*)::int AS n FROM scopeflow.projects`;
  return now.n ? 0 : old.n;
}

/** Copies every table both schemas have, parents first, and checks the row counts. `public` is left as it was, as a backup. */
async function copyPublicTables(sql) {
  const id = name => '"' + name.replaceAll('"', '""') + '"';
  const names = (await sql`SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='scopeflow' AND c.relkind='r' AND c.relname<>'_migrations' AND to_regclass('public.' || quote_ident(c.relname)) IS NOT NULL ORDER BY 1`).map(r => r.name);
  const links = await sql`SELECT c.relname AS child, p.relname AS parent FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_class p ON p.oid=k.confrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE k.contype='f' AND n.nspname='scopeflow' AND c.oid<>p.oid`;
  const ordered = [], visit = name => {
    if (ordered.includes(name) || !names.includes(name)) return;
    for (const l of links) if (l.child === name) visit(l.parent);
    ordered.push(name);
  };
  names.forEach(visit);
  const done = [];
  for (const name of ordered) {
    const columns = await sql`SELECT t.attname AS name, format_type(t.atttypid, t.atttypmod) AS type, pg_get_serial_sequence('scopeflow.' || quote_ident(${name}), t.attname) AS sequence FROM pg_attribute t JOIN pg_attribute s ON s.attname=t.attname AND s.attrelid=to_regclass('public.' || quote_ident(${name})) AND s.attnum>0 AND NOT s.attisdropped
      WHERE t.attrelid=to_regclass('scopeflow.' || quote_ident(${name})) AND t.attnum>0 AND NOT t.attisdropped AND t.attgenerated='' ORDER BY t.attnum`;
    const [{ n }] = await sql.unsafe(`SELECT count(*)::int AS n FROM public.${id(name)}`);
    if (!n) continue;
    const extra = await sql`SELECT s.attname AS name FROM pg_attribute s WHERE s.attrelid=to_regclass('public.' || quote_ident(${name})) AND s.attnum>0 AND NOT s.attisdropped AND NOT EXISTS (SELECT 1 FROM pg_attribute t WHERE t.attrelid=to_regclass('scopeflow.' || quote_ident(${name})) AND t.attname=s.attname AND t.attnum>0 AND NOT t.attisdropped)`;
    for (const c of extra) {
      const [{ used }] = await sql.unsafe(`SELECT count(${id(c.name)})::int AS used FROM public.${id(name)}`);
      if (used) throw new Error(`public.${name}.${c.name} holds ${used} value(s) that have no place in scopeflow.${name}. Nothing was changed.`);
    }
    // The guards refuse rows that arrive already decided. They are off for this one copy, inside this one transaction.
    await sql.unsafe(`ALTER TABLE scopeflow.${id(name)} DISABLE TRIGGER USER`);
    await sql.unsafe(`INSERT INTO scopeflow.${id(name)} (${columns.map(c => id(c.name)).join(',')}) SELECT ${columns.map(c => `${id(c.name)}::${c.type}`).join(',')} FROM public.${id(name)} ON CONFLICT DO NOTHING`);
    await sql.unsafe(`ALTER TABLE scopeflow.${id(name)} ENABLE TRIGGER USER`);
    const list = columns.map(c => `${id(c.name)}::${c.type}::text`).join(',');
    const [{ missing }] = await sql.unsafe(`SELECT count(*)::int AS missing FROM (SELECT ${list} FROM public.${id(name)} EXCEPT SELECT ${list} FROM scopeflow.${id(name)}) d`);
    if (missing) throw new Error(`${missing} row(s) of ${name} did not copy exactly. Nothing was changed.`);
    for (const c of columns) if (c.sequence) await sql.unsafe(`SELECT setval('${c.sequence}', (SELECT coalesce(max(${id(c.name)}), 1) FROM scopeflow.${id(name)}))`);
    done.push(`${name}: ${n} row(s) moved from public`);
  }
  return done;
}

/** The connection string migrations use: DATABASE_MIGRATION_URL (owner role) when set, else DATABASE_URL. */
export function migrationUrl(env = process.env) {
  return env.DATABASE_MIGRATION_URL?.trim() || env.DATABASE_URL;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // C7 (WS-10): migrations run as the table-owner role when DATABASE_MIGRATION_URL is set (preDeploy
  // only); the runtime DATABASE_URL can then be a role that does not own the tables.
  const url = migrationUrl();
  const sql = createConnection(url);
  try {
    const applied = await applyPostgresMigrations(sql, undefined, { adoptPublic: process.argv.includes('--adopt-public') });
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database migrations are up to date.');
  } finally { await sql.end(); }
}
