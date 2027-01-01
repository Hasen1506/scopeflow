import {db} from './server';
import {verifyChain, GENESIS, sha256, type LedgerEntry} from './ledger';
import {loadLedger, type RecordSeal} from './ledger-server';
import {sealRecord} from './signing';
import {digestOf, projectKey, verifyDigest, type Head} from './heads';

// Is a project's whole ledger intact? The chain says no entry was edited or reordered, the seals say
// this server wrote every one, and the last published head digest says none was dropped from the end
// (LED-05: a shorter chain is still a perfect chain). /verify, the statement, the dispute pack and the
// record download all ask here, so they cannot disagree.

export type PublishedHead = {date: string; seq: number; hash: string; state: 'included' | 'missing' | 'digest_invalid'};
/** The project's head in the latest signed daily digest (an unsigned one only when none is signed, so an unsigned list cannot hide an older signed one), and whether today's ledger still contains it. */
export async function publishedHead(projectId: string, entries: Pick<LedgerEntry, 'seq' | 'hash'>[]): Promise<PublishedHead | null> {
  const row = await db().prepare('SELECT date,digest,signature,heads FROM scopeflow.head_digests ORDER BY (signature IS NULL), date DESC LIMIT 1').first<{date: string; digest: string; signature: string | null; heads: string}>();
  if (!row) return null;
  const heads = JSON.parse(row.heads) as Head[], key = projectKey(projectId), head = heads.find(h => h.p === key);
  if (!head) return null;
  if (digestOf(heads) !== row.digest || !['valid', 'unsigned'].includes(verifyDigest(row))) return {date: row.date, seq: head.seq, hash: head.hash, state: 'digest_invalid'};
  return {date: row.date, seq: head.seq, hash: head.hash, state: entries.some(e => e.seq === head.seq && e.hash === head.hash) ? 'included' : 'missing'};
}

export type Integrity = {state: RecordSeal; reason: string | null; count: number; head: string; published: PublishedHead | null};
type Ledger = Pick<Awaited<ReturnType<typeof loadLedger>>, 'entries' | 'anchors' | 'seal'>;
export async function ledgerIntegrity(projectId: string, ledger: Ledger): Promise<Integrity> {
  const chain = await verifyChain(ledger.entries, ledger.anchors);
  const published = await publishedHead(projectId, ledger.entries);
  const base = {count: ledger.entries.length, head: ledger.entries.at(-1)?.hash ?? GENESIS, published};
  if (!chain.intact) return {...base, state: 'invalid', reason: `Entry #${chain.at}: ${chain.reason}.`};
  if (published?.state === 'missing') return {...base, state: 'invalid', reason: `On ${published.date} this record had ${published.seq} ${published.seq === 1 ? 'entry' : 'entries'}, and the entry it ended with is no longer there.`};
  if (ledger.seal.state === 'invalid') return {...base, state: 'invalid', reason: 'At least one decision or entry has a missing or broken seal.'};
  if (ledger.seal.state === 'unknown_key') return {...base, state: 'unknown_key', reason: 'At least one decision or entry is sealed with a key this server does not recognise.'};
  if (published?.state === 'digest_invalid') return {...base, state: 'invalid', reason: `The list of records published on ${published.date} does not verify, so entries could be missing.`};
  return {...base, state: ledger.seal.state, reason: ledger.seal.state === 'unsigned' ? 'Some of this record was saved without a seal.' : null};
}

type Cosign = {cosigner_id: string; role: string; signer: string; signed: string; signature: string | null};
type Stamp = {subject: string; digest: string; tsa: string; gen_time: string; token: string};
type Checkpoint = {project_id: string; version: number; count: number; head: string; cosigns: number; timestamps: number; parts: string; at: string};
type Kept = {entries: {hash: string}[]; timestamps: Stamp[]} | null;
const stampRow = (t: Stamp) => [t.subject, t.digest, t.tsa, t.gen_time, t.token];
/** One fingerprint of everything in a copy beside the chain: countersignatures, timestamps, and the end of what was kept. */
export const partsHash = (cosigns: Cosign[], timestamps: Stamp[], side: Kept) => sha256(JSON.stringify([
  cosigns.map(c => [c.cosigner_id, c.role, c.signer, c.signed, c.signature]),
  timestamps.map(stampRow),
  side && [side.entries.length, side.entries.at(-1)?.hash ?? GENESIS, side.timestamps.map(stampRow)],
]));
/**
 * A signed "at this moment the record had this many entries, countersignatures and timestamps", for copies
 * people keep. REC-12: copies made before this one end with `scopeflow-head-v1:<project>:<count>:<head>:<at>`, which
 * covers the entries only; the checker still reads those, and nothing here writes them any more.
 */
export const checkpointMessage = (c: Checkpoint) => `contractlock-head-v2:${c.project_id}:${c.version}:${c.count}:${c.head}:${c.cosigns}:${c.timestamps}:${c.parts}:${c.at}`;
export async function checkpoint(projectId: string, version: number, entries: {count: number; head: string}, cosigns: Cosign[], timestamps: Stamp[], side: Kept, at = new Date().toISOString()) {
  const end: Checkpoint = {project_id: projectId, version, count: entries.count, head: entries.head, cosigns: cosigns.length, timestamps: timestamps.length, parts: await partsHash(cosigns, timestamps, side), at};
  return {...end, signature: await sealRecord(checkpointMessage(end))};
}
