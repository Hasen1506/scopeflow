import {anchorOf, loadLedger} from './ledger-server';
import {decisionFacts} from './decision-seal';
import {checkpoint, publishedHead} from './ledger-integrity';
import {checkedCosigns, checkedTimestamps} from './record-proofs';
import {parseContext} from './record-context';
import {publishedKeys} from './signing';
import {sideFileSection} from './side-record-server';

// LED-06: the record as one JSON file that proves itself without this server. It carries the exact
// text that was agreed, every seal, the whole chain, countersignatures, timestamps and a sealed count
// of all of them. public/contractlock-verify.mjs checks it; docs/record-format.md describes it.
// The network address and browser details are left out: they are not sealed and prove nothing here.

// v2 (REC-12): the sealed end covers countersignatures and timestamps too, and every file has one. Files that say v1 stay checkable.
export const RECORD_FORMAT = 'contractlock-record-v2';
type Row = {project_id: string; version: number; status: string; content: string; signer: string | null; comment: string | null; decided: string | null; signature: string | null; decision_context: string | null};

export async function recordFile(row: Row, origin: string, {forClient}: {forClient: boolean}) {
  const anchor = await anchorOf(row), facts = decisionFacts(row), context = parseContext(row.decision_context);
  const ledger = row.status === 'approved' ? await loadLedger(row.project_id, {forClient}) : null, side = await sideFileSection(row.project_id, {forClient});
  // An older version's copy ends with that version's own entries: later ones amend a different text.
  const last = ledger ? ledger.entries.reduce((n, e, i) => (e.baseline_version <= row.version ? i + 1 : n), 0) : 0;
  const entries = ledger ? ledger.entries.slice(0, last).map(({seq, kind, baseline_version, actor, created, payload, payload_hash, prev_hash, hash, signature}) => ({seq, kind, baseline_version, actor, created, payload, payload_hash, prev_hash, hash, signature})) : [];
  const head = entries.at(-1)?.hash ?? '0'.repeat(64);
  const cosigns = row.status === 'approved' ? (await checkedCosigns(row.project_id, row.version, anchor)).map(({cosigner_id, role, signer, signed, signature}) => ({cosigner_id, role, signer, signed, signature})) : [];
  const timestamps = (await checkedTimestamps(row.project_id, row.version, anchor, row)).map(({subject, digest, tsa, gen_time, token}) => ({subject, digest, tsa, gen_time, token}));
  return {
    format: RECORD_FORMAT, generated: new Date().toISOString(), project_id: row.project_id,
    how_to_check: `${origin}/verify (choose this file under “Check a saved copy”), or run ${origin}/contractlock-verify.mjs with Node. Keep a copy of ${origin}/api/signing-key too.`,
    decision: {version: row.version, content: JSON.parse(row.content) as unknown, signer: row.signer, decided: row.decided, anchor, facts, signature: row.signature, identity_signature: typeof context.identity_signature === 'string' ? context.identity_signature : null},
    anchors: ledger ? Object.fromEntries(Object.entries(ledger.anchors).filter(([v]) => entries.some(e => e.baseline_version === Number(v)))) : {},
    entries,
    checkpoint: await checkpoint(row.project_id, row.version, {count: entries.length, head}, cosigns, timestamps, side),
    cosigns, timestamps,
    published_head: ledger ? await publishedHead(row.project_id, ledger.entries) : null,
    // What was kept, asked and answered around the agreement: a chain of its own (docs/record-format.md).
    ...(side ? {side} : {}),
    keys: publishedKeys(),
  };
}
export const recordFilename = (projectId: string, version: number) => `contractlock-record-${projectId.slice(0, 12).replace(/[^A-Za-z0-9._-]/g, '-')}-v${version}.json`;
export function recordResponse(record: Awaited<ReturnType<typeof recordFile>> | NonNullable<Awaited<ReturnType<typeof sideRecordFile>>>) {
  const name = 'decision' in record ? recordFilename(record.project_id, record.decision.version) : sideFilename(record.project_id);
  return new Response(JSON.stringify(record, null, 2), {status: 200, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  }});
}
/** Before there is a decision: the side record alone, in the same kind of file. Null when nothing was kept. */
export async function sideRecordFile(projectId: string, origin: string, {forClient}: {forClient: boolean}) {
  const side = await sideFileSection(projectId, {forClient});
  return side && {format: 'contractlock-side-v1' as const, generated: new Date().toISOString(), project_id: projectId,
    how_to_check: `${origin}/verify (choose this file under “Check a saved copy”), or run ${origin}/contractlock-verify.mjs with Node. Keep a copy of ${origin}/api/signing-key too.`,
    side, keys: publishedKeys()};
}
export const sideFilename = (projectId: string) => `contractlock-kept-${projectId.slice(0, 12).replace(/[^A-Za-z0-9._-]/g, '-')}.json`;
