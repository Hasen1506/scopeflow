import {db} from './server';
import {verifyChain, GENESIS, type LedgerEntry} from './ledger';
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

/** A signed "at this moment the record had this many entries and ended here", for copies people keep. */
export const checkpointMessage = (projectId: string, count: number, head: string, at: string) => `scopeflow-head-v1:${projectId}:${count}:${head}:${at}`;
export async function checkpoint(projectId: string, count: number, head: string, at = new Date().toISOString()) {
  return {project_id: projectId, count, head, at, signature: await sealRecord(checkpointMessage(projectId, count, head, at))};
}
