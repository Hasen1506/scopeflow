import {db} from './server';
import {postgresQuery} from '@/db/client';
import type {Scope} from './scope';
import {anchorHash, computeAgreement, countsTowardCap, earlierRetainer, entryHash, sha256, GENESIS, type Actor, type EntryKind, type LedgerEntry} from './ledger';
import {entryMessage, sealRecord, signingBlocked, SigningFailed, verifyRecordDetailed, publicSigningKey, type SignatureCheck} from './signing';
import {checkDecision, unsealedIsForged} from './decision-seal';

import {ledgerCapError, limits} from './plans';
import {limitsFor} from './billing';
type VersionRow = {id: string; project_id: string; version: number; token: string; revoked: number; content: string; status: string; signer: string | null; comment?: string | null; decision_context?: string | null; decided: string | null; signature?: string | null};
type EntryRow = {seq: number; kind: EntryKind; baseline_version: number; actor: Actor; payload: string; prev_hash: string; hash: string; created: string; signature?: string | null};
export type SignedEntry = LedgerEntry & {signature: string | null};

export class LedgerConflict extends Error {}

async function toEntry(row: EntryRow, hide: boolean): Promise<SignedEntry> {
  const payload = JSON.parse(row.payload);
  const hidden = hide && row.kind === 'goodwill' && payload.visible === false;
  return {seq: row.seq, kind: row.kind, baseline_version: row.baseline_version, actor: row.actor, created: row.created, payload: hidden ? null : payload, payload_hash: await sha256(row.payload), prev_hash: row.prev_hash, hash: row.hash, signature: row.signature ?? null};
}
export function anchorOf(v: Pick<VersionRow, 'project_id' | 'version' | 'content' | 'signer' | 'decided'>) {
  return anchorHash({project_id: v.project_id, version: v.version, content: JSON.parse(v.content), signer: v.signer, decided: v.decided});
}

/** One seal's place in the project's history, in the words the pages use. */
export type RecordSeal = 'valid' | 'invalid' | 'unknown_key' | 'unsigned';
const asSeal = (c: SignatureCheck): RecordSeal => (c === 'legacy_key' ? 'valid' : c);

/** Combined verdict: a broken seal wins, then a key we do not know, then a missing one. */
export function sealState(states: RecordSeal[]): RecordSeal {
  for (const bad of ['invalid', 'unknown_key', 'unsigned'] as const) if (states.includes(bad)) return bad;
  return 'valid';
}

/**
 * LED-03: a missing seal is only plausible at the start of a record's life, before sealing was on.
 * After the first sealed event, or once sealing became mandatory, an unsealed one was written by
 * something other than this app, so it counts as invalid. Items are given oldest first.
 */
export function sealHistory(items: {at: string | null; check: SignatureCheck}[]): RecordSeal[] {
  let sealed = false;
  return items.map(({at, check}) => {
    const state = asSeal(check);
    if (state === 'unsigned' && (sealed || unsealedIsForged(at))) return 'invalid';
    if (state === 'valid') sealed = true;
    return state;
  });
}

/** SQL: the version in force for project `p`: the newest one the client approved. A newer draft or a refused version changes nothing. */
export const IN_FORCE = "(SELECT max(a.version) FROM versions a WHERE a.project_id=p.id AND a.status='approved')";

/**
 * Everything needed to show or extend a project's ledger. The baseline is the newest approved
 * version. AGR-03: a newer version that is still waiting, or that the client sent back, does not
 * suspend a signed agreement; it is reported as `superseding`. `tx` reads inside a transaction that
 * holds the project lock, so what it decides on is what was true once the lock was granted.
 */
export async function loadLedger(projectId: string, {forClient = false, tx}: {forClient?: boolean; tx?: {unsafe(query: string, values?: unknown[]): Promise<unknown[]>}} = {}) {
  const versionsSql = `SELECT v.* FROM versions v JOIN projects p ON p.id=v.project_id WHERE v.project_id=? AND (v.version=p.latest OR v.version=${IN_FORCE} OR v.version IN (SELECT DISTINCT baseline_version FROM ledger_entries WHERE project_id=?)) ORDER BY v.version`;
  const entriesSql = 'SELECT seq,kind,baseline_version,actor,payload,prev_hash,hash,created,signature FROM ledger_entries WHERE project_id=? ORDER BY seq';
  let versionRows: VersionRow[], entryRows: EntryRow[];
  if (tx) {
    // Entries first: a version approved in between is then simply newer than they are.
    entryRows = await tx.unsafe(postgresQuery(entriesSql), [projectId]) as EntryRow[];
    versionRows = await tx.unsafe(postgresQuery(versionsSql), [projectId, projectId]) as VersionRow[];
  } else {
    const database = db();
    // One REPEATABLE READ snapshot; no lock (SF-05).
    const [versions, rows] = await database.batch<Record<string, unknown>>([database.prepare(versionsSql).bind(projectId, projectId), database.prepare(entriesSql).bind(projectId)]);
    versionRows = versions.results as unknown as VersionRow[]; entryRows = rows.results as unknown as EntryRow[];
  }
  const latest = versionRows.at(-1) ?? null;
  const baseline = versionRows.findLast(v => v.status === 'approved') ?? null;
  const superseding = baseline && latest && latest.version > baseline.version ? {version: latest.version, status: latest.status} : null;
  const anchors: Record<number, string> = {};
  const anchorSignatures: Record<number, string | null> = {};
  const events: {at: string | null; check: SignatureCheck; version?: number}[] = [];
  for (const v of versionRows) if (v.status === 'approved') {
    anchors[v.version] = await anchorOf(v);
    anchorSignatures[v.version] = v.signature ?? null;
    events.push({at: v.decided, version: v.version, check: checkDecision(anchors[v.version], {...v, comment: v.comment ?? null, decision_context: v.decision_context ?? null}).check});
  }
  const entries = await Promise.all(entryRows.map(r => toEntry(r, forClient)));
  // The history in chain order, never in the order of its dates (those are part of the row and could
  // be backdated): each decision comes just before the first entry that amends it.
  type Step = {at: string | null; check: SignatureCheck; version?: number; index?: number};
  const waiting: Step[] = [...events], timeline: Step[] = [];
  entries.forEach((e, index) => {
    while (waiting.length && waiting[0].version! <= e.baseline_version) timeline.push(waiting.shift()!);
    timeline.push({at: e.created, check: verifyRecordDetailed(entryMessage(e.hash), e.signature), index});
  });
  timeline.push(...waiting);
  const states = sealHistory(timeline);
  const anchorStates: Record<number, RecordSeal> = {}, entryStates: RecordSeal[] = [];
  timeline.forEach((e, n) => { if (e.version !== undefined) anchorStates[e.version] = states[n]; else entryStates[e.index!] = states[n]; });
  const content = baseline ? JSON.parse(baseline.content) as Scope : null;
  const current = baseline ? entries.filter(e => e.baseline_version === baseline.version) : [];
  // AGR-01: the months of the retainers this version replaced stay agreed.
  const earlier = content?.engagement === 'retainer' ? earlierRetainer(versionRows.filter(v => v.status === 'approved').map(v => ({version: v.version, content: JSON.parse(v.content) as Scope})), entries, baseline!.version) : undefined;
  return {
    baseline, superseding, content, anchors, entries, earlier,
    // SF-04: server-side verdict on the signatures; the chain alone can be recomputed by anyone with DB access.
    seal: {state: sealState(states), anchors: anchorStates, entries: entryStates},
    signatures: {anchors: anchorSignatures, key: publicSigningKey()},
    agreement: baseline && content ? computeAgreement(content, baseline.version, current, earlier) : null,
    head: entryRows.at(-1)?.hash ?? GENESIS,
  };
}

/**
 * Changes to the agreed text wait while a newer version is with the client: approving that version
 * would silently drop them. Payments, rounds, inputs and withdrawals go on under the version in force.
 */
export const changesText = (kind: EntryKind, payload: unknown) => kind === 'change_order' || (kind === 'settle' && (payload as {outcome?: string} | null)?.outcome !== 'withdrawn');
/** AGR-03: why a change to the agreed text has to wait, or null. */
export function changeBlocked(superseding: {version: number; status: string} | null, who: 'owner' | 'client'): string | null {
  if (superseding?.status !== 'pending') return null;
  return who === 'client'
    ? `Version ${superseding.version} of this agreement is waiting for your answer. Answer that one first; until then this change order cannot be decided.`
    : `Version ${superseding.version} is waiting for your client’s answer and would replace this agreement. Change orders open again once they decide; put the change in that version, or wait.`;
}
type NewEntry = {kind: EntryKind; payload: unknown; actor: Actor; ref?: string | null; context?: unknown};

function insertStatement(baseline: VersionRow, e: NewEntry & {seq: number; created: string; prev_hash: string; hash: string; signature: string | null; payloadText: string}, expectedPrev: string) {
  const database = db();
  const client = e.actor === 'client';
  const where = `EXISTS (SELECT 1 FROM versions v WHERE v.project_id=? AND v.version=? AND v.status='approved'${client ? ' AND v.revoked=0 AND v.token=?' : ''}
         AND NOT EXISTS (SELECT 1 FROM versions w WHERE w.project_id=v.project_id AND w.version>v.version AND w.status IN (${changesText(e.kind, e.payload) ? "'approved','pending'" : "'approved'"})))`;
  return database.prepare(
    `INSERT INTO ledger_entries (id,project_id,seq,kind,baseline_version,actor,payload,ref,prev_hash,hash,created,signature,context)
     SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${where}
     AND COALESCE((SELECT hash FROM ledger_entries WHERE project_id=? ORDER BY seq DESC LIMIT 1),?)=?`,
  ).bind(crypto.randomUUID(), baseline.project_id, e.seq, e.kind, baseline.version, e.actor, e.payloadText, e.ref ?? null, e.prev_hash, e.hash, e.created, e.signature, e.context === undefined ? null : JSON.stringify(e.context),
    baseline.project_id, baseline.version, ...(client ? [baseline.token] : []), baseline.project_id, GENESIS, expectedPrev);
}

async function capCheck(projectId: string, kinds: {kind: EntryKind; actor: Actor}[], count: number) {
  // H6: the plan cap limits what the owner authors; money and client/system entries are never refused by it.
  if (!kinds.some(k => countsTowardCap(k.kind, k.actor))) return;
  // R4-01: the cap is the project owner's own plan (limitsFor), not the server default.
  const owner = await db().prepare('SELECT owner FROM projects WHERE id=?').bind(projectId).first<{owner: string}>();
  const capped = ledgerCapError(count, owner ? await limitsFor(owner.owner) : limits());
  if (capped) throw new LedgerConflict(capped);
}

/**
 * Appends one entry. The INSERT only succeeds while `baseline` is still the newest
 * approved version (and, for clients, its review link is live), so a concurrent
 * approval or revocation cannot slip an entry onto a stale agreement. The write is
 * serialized per project only (SF-05) and the entry hash is signed (SF-04).
 * WS-05: the plan cap applies to owner-authored, non-money kinds only (H6). `lock: false`
 * skips the advisory lock (LT-08 withdraw): the conditional INSERT and the unique (project, seq)
 * constraint keep the chain correct without waiting on other writers.
 */
export async function appendEntry(opts: {baseline: VersionRow; expectedHead: string; kind: EntryKind; payload: unknown; actor: Actor; ref?: string | null; context?: unknown; lock?: boolean; also?: ReturnType<ReturnType<typeof db>['prepare']>[]}) {
  const [entry] = await appendEntries({baseline: opts.baseline, expectedHead: opts.expectedHead, lock: opts.lock, also: opts.also, entries: [{kind: opts.kind, payload: opts.payload, actor: opts.actor, ref: opts.ref, context: opts.context}]});
  return entry;
}

/**
 * Appends several entries in one transaction (LT-08 revise = withdraw + new CO; SF-05 usage +
 * overage CO). Either every entry lands, chained in order, or none does. `also`: writes that belong to
 * the entries (AGR-03, a copy in another table), made in the same transaction or not at all.
 */
export async function appendEntries(opts: {baseline: VersionRow; expectedHead: string; entries: NewEntry[]; lock?: boolean; also?: ReturnType<ReturnType<typeof db>['prepare']>[]}) {
  const database = db();
  const {baseline} = opts;
  // REC-04: an entry that cannot be sealed would mark the whole record as altered for good. Every route answers
  // 503 (lib/errors.ts); a payment stays an unrecorded event, which its provider or the reconcile job sends again.
  if (signingBlocked()) throw new SigningFailed();
  const last = await database.prepare('SELECT seq,hash,(SELECT COUNT(*) FROM ledger_entries WHERE project_id=?) AS n FROM ledger_entries WHERE project_id=? ORDER BY seq DESC LIMIT 1').bind(baseline.project_id, baseline.project_id).first<{seq: number; hash: string; n: number}>();
  if ((last?.hash ?? GENESIS) !== opts.expectedHead) throw new LedgerConflict('The ledger changed. Reload before trying again.');
  await capCheck(baseline.project_id, opts.entries, Number(last?.n ?? 0));
  const anchorHashValue = await anchorOf(baseline);
  let prev = last?.hash ?? GENESIS, seq = last?.seq ?? 0;
  const built: (SignedEntry & {statement: ReturnType<typeof insertStatement>})[] = [];
  for (const e of opts.entries) {
    const payloadText = JSON.stringify(e.payload);
    const entry = {seq: ++seq, kind: e.kind, baseline_version: baseline.version, actor: e.actor, created: new Date().toISOString(), payload_hash: await sha256(payloadText), prev_hash: prev};
    const hash = await entryHash(entry, anchorHashValue);
    const signature = await sealRecord(entryMessage(hash));
    built.push({...entry, payload: e.payload, hash, signature, statement: insertStatement(baseline, {...e, ...entry, hash, signature, payloadText}, prev)});
    prev = hash;
  }
  try {
    const key = 'scopeflow:project:' + baseline.project_id;
    let results: {meta: {changes: number}}[];
    if (built.length === 1 && !opts.also) {
      const statement = built[0].statement;
      results = [await (opts.lock !== false && 'lock' in statement && typeof statement.lock === 'function' ? statement.lock(key) : statement).run()];
    } else {
      // Each INSERT checks the head the previous one wrote; a failed condition aborts the transaction.
      // The final guard divides by zero (aborting the whole transaction) unless every entry landed.
      const guard = database.prepare('SELECT 1/(CASE WHEN (SELECT COUNT(*) FROM ledger_entries WHERE project_id=? AND seq>?)=? THEN 1 ELSE 0 END) AS ok').bind(baseline.project_id, last?.seq ?? 0, built.length);
      try {
        results = (await database.batch([...built.map(b => b.statement), guard, ...(opts.also ?? [])], {lock: opts.lock === false ? null : key})).slice(0, built.length);
      } catch (e) {
        if (e instanceof Error && 'code' in e && e.code === '22012') throw new LedgerConflict('The agreement changed. Reload before trying again.');
        throw e;
      }
    }
    if (results.some(r => !r.meta.changes)) throw new LedgerConflict('The agreement changed. Reload before trying again.');
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw new LedgerConflict(opts.entries[0]?.ref?.startsWith('settle:') ? 'This change order has already been settled.' : 'The ledger changed at the same time. Reload and try again.');
    throw e;
  }
  return built.map(({statement: _s, ...entry}) => entry as SignedEntry);
}
