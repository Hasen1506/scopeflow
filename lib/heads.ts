// C7: the daily signed head digest. For a UTC date D it lists, for every project with a ledger, the
// last entry recorded up to the end of D (seq and hash), keyed by a hash of the project id so the
// list reveals nothing about who the projects belong to. The digest (SHA-256 over the sorted lines)
// is signed with the record key and, when SCOPEFLOW_TSA_URL is set, timestamped by an RFC 3161
// authority. A client that saves its project's head and the published digest can later show that
// the ledger it is shown today still extends what was published then: rewriting history would
// need a new signature over an old date, and the TSA token pins the old one in time.
import {createHash} from 'node:crypto';
import {db} from '@/lib/server';
import {sealRecord, publicSigningKey, verifyRecord} from '@/lib/signing';
import {requestTimestamp, tsaConfig, TsaError} from '@/lib/tsa';

export const headsMessage = (date: string, digest: string) => `scopeflow-heads-v1:${date}:${digest}`;
export const projectKey = (projectId: string) => createHash('sha256').update('scopeflow-project:' + projectId).digest('hex').slice(0, 32);
/** The side record (lib/side-record.ts) is a second chain of the same project, so it has its own line. */
export const sideKey = (projectId: string) => createHash('sha256').update('contractlock-side:' + projectId).digest('hex').slice(0, 32);
// An impossible date (2026-13-01) is Invalid Date, whose toISOString() throws, so check the time first.
export const isDate = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const t = Date.parse(value + 'T00:00:00Z'); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value; };
/** A date is final (publishable) once it has ended in UTC. */
export const isFinal = (date: string, now = Date.now()) => Date.parse(date + 'T00:00:00Z') + 86400_000 <= now;

export type Head = {p: string; seq: number; hash: string};
export function digestOf(heads: Head[]) {
  const lines = [...heads].sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0)).map(h => `${h.p} ${h.seq} ${h.hash}`);
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}

export async function computeHeads(date: string): Promise<Head[]> {
  const end = new Date(Date.parse(date + 'T00:00:00Z') + 86400_000).toISOString();
  const rows = await db().prepare("SELECT DISTINCT ON (project_id) project_id, seq, hash FROM ledger_entries WHERE created < ? AND created LIKE '____-__-__T%' ORDER BY project_id, seq DESC").bind(end).all<{project_id: string; seq: number; hash: string}>();
  const side = await db().prepare("SELECT DISTINCT ON (project_id) project_id, seq, hash FROM scopeflow.side_entries WHERE created < ? AND created LIKE '____-__-__T%' ORDER BY project_id, seq DESC").bind(end).all<{project_id: string; seq: number; hash: string}>();
  return [...rows.results.map(r => ({p: projectKey(r.project_id), seq: Number(r.seq), hash: r.hash})), ...side.results.map(r => ({p: sideKey(r.project_id), seq: Number(r.seq), hash: r.hash}))];
}

/**
 * LED-05: a digest never goes backwards. When a ledger no longer contains the head published before
 * (its newest entries were deleted, or it was rewritten), the earlier head is published again, so
 * every later check still fails, and the project is reported. A deleted project simply drops out.
 */
export async function keepPublishedHeads(date: string, current: Head[]): Promise<{heads: Head[]; missing: Head[]}> {
  const before = await db().prepare('SELECT heads FROM scopeflow.head_digests WHERE date<? ORDER BY date DESC LIMIT 1').bind(date).first<{heads: string}>();
  const previous = before ? JSON.parse(before.heads) as Head[] : [];
  if (!previous.length) return {heads: current, missing: []};
  // A head is looked for in its own chain only: the agreement's in the ledger, the side record's in side_entries.
  const ids = new Map<string, {id: string; side: boolean}>((await db().prepare('SELECT id FROM projects').all<{id: string}>()).results.map(r => [[projectKey(r.id), {id: r.id, side: false}], [sideKey(r.id), {id: r.id, side: true}]] as [string, {id: string; side: boolean}][]).flat());
  const wanted = previous.filter(h => ids.has(h.p)).map(h => ({p: h.p, ...ids.get(h.p)!, seq: h.seq, hash: h.hash}));
  const kept = new Set((await db().prepare(`SELECT x.p FROM jsonb_to_recordset(?::jsonb) AS x(p text, id text, side boolean, seq int, hash text)
    WHERE (NOT x.side AND EXISTS (SELECT 1 FROM scopeflow.ledger_entries l WHERE l.project_id=x.id AND l.seq=x.seq AND l.hash=x.hash)) OR (x.side AND EXISTS (SELECT 1 FROM scopeflow.side_entries l WHERE l.project_id=x.id AND l.seq=x.seq AND l.hash=x.hash))`).bind(JSON.stringify(wanted)).all<{p: string}>()).results.map(r => r.p));
  const missing = previous.filter(h => ids.has(h.p) && !kept.has(h.p));
  if (!missing.length) return {heads: current, missing};
  const lost = new Set(missing.map(h => h.p));
  return {heads: [...current.filter(h => !lost.has(h.p)), ...missing], missing};
}

export type HeadDigest = {date: string; digest: string; projects: number; heads: Head[]; kid: string | null; signature: string | null; tsa: string | null; tsa_token: string | null; tsa_gen_time: string | null; published: boolean};

type Row = {date: string; digest: string; heads: string; projects: number; kid: string | null; signature: string | null; tsa: string | null; tsa_token: string | null; tsa_gen_time: string | null};
const fromRow = (r: Row): HeadDigest => ({date: r.date, digest: r.digest, projects: Number(r.projects), heads: JSON.parse(r.heads), kid: r.kid, signature: r.signature, tsa: r.tsa, tsa_token: r.tsa_token, tsa_gen_time: r.tsa_gen_time, published: true});

export async function storedDigest(date: string) {
  const r = await db().prepare('SELECT date,digest,heads,projects,kid,signature,tsa,tsa_token,tsa_gen_time FROM scopeflow.head_digests WHERE date=?').bind(date).first<Row>();
  return r ? fromRow(r) : null;
}

/** The digest for `date` as it would be published now (signed, not stored, no timestamp). */
export async function previewDigest(date: string): Promise<HeadDigest> {
  const {heads, missing} = await keepPublishedHeads(date, await computeHeads(date));
  if (missing.length) console.error(`ContractLock integrity: ${missing.length} ledger(s) no longer contain their last published head`, missing.map(h => h.p).join(','));
  const digest = digestOf(heads);
  const signature = await sealRecord(headsMessage(date, digest));
  return {date, digest, projects: heads.length, heads, kid: signature ? publicSigningKey()!.kid : null, signature, tsa: null, tsa_token: null, tsa_gen_time: null, published: false};
}

/** Publishes `date` once (the cron job): stores the signed digest and attaches an RFC 3161 token. Idempotent. */
export async function publishDigest(date: string): Promise<HeadDigest> {
  let row = await storedDigest(date);
  if (!row) {
    const d = await previewDigest(date);
    await db().prepare('INSERT INTO scopeflow.head_digests (date,digest,heads,projects,kid,signature,created) VALUES (?,?,?,?,?,?,?) ON CONFLICT (date) DO NOTHING')
      .bind(date, d.digest, JSON.stringify(d.heads), d.projects, d.kid, d.signature, new Date().toISOString()).run();
    row = (await storedDigest(date))!;
  }
  if (!row.tsa_token && tsaConfig()) {
    try {
      const t = await requestTimestamp(row.digest);
      const token = Buffer.from(t.token).toString('base64');
      await db().prepare('UPDATE scopeflow.head_digests SET tsa=?, tsa_token=?, tsa_gen_time=? WHERE date=? AND tsa_token IS NULL').bind(t.tsa ?? t.tsa_url, token, t.gen_time, date).run();
      row = (await storedDigest(date))!;
    } catch (e) {
      console.warn('ContractLock head digest timestamp failed', e instanceof TsaError ? e.message : String(e));
    }
  }
  return row;
}

export function verifyDigest(d: Pick<HeadDigest, 'date' | 'digest' | 'signature'>) { return verifyRecord(headsMessage(d.date, d.digest), d.signature); }
