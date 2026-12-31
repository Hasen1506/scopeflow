import {createHash} from 'node:crypto';
import {db} from './server';
import {GENESIS, sha256} from './ledger';
import {LedgerConflict, sealHistory, sealState, type RecordSeal} from './ledger-server';
import {decryptFile, encryptFile} from './side-files';
import {digestOf, sideKey, verifyDigest, type Head} from './heads';
import type {PublishedHead} from './ledger-integrity';
import {sealRecord, verifyRecordDetailed} from './signing';
import {timestampRecord, timestampsFor} from './timestamps';
import {tokenHolds} from './record-proofs';
import {authorityTrusted} from './tsa';
import {
  checkSide, hiddenCount, keptItems, pointsOf, sideHash, sideHeadMessage, sideMessage, verifySideChain,
  SIDE_ACCOUNT_BYTES, SIDE_ENTRIES_PER_PROJECT, SIDE_FILES_PER_PROJECT, SIDE_MIMES,
  type Kept, type KeptView, type PointView, type SideActor, type SideEntry, type SideFile, type SideKind,
} from './side-record';

// The side record in the database: reading, adding, and the stored copies of files. lib/side-record.ts holds
// the rules; docs/record-format.md the format.

type Row = {seq: number; kind: SideKind; actor: SideActor; payload: string; prev_hash: string; hash: string; created: string; signature: string | null};
const COLUMNS = 'seq,kind,actor,payload,prev_hash,hash,created,signature';

/** For the other side, a private entry is only its fingerprint, until it is shown. So are entries about it. */
async function toEntries(rows: Row[], forClient: boolean): Promise<SideEntry[]> {
  const parsed = rows.map(r => ({row: r, payload: JSON.parse(r.payload) as {visible?: boolean; ref_seq?: number}}));
  const shown = new Set(parsed.filter(p => p.row.kind === 'shown').map(p => p.payload.ref_seq));
  const hidden = new Set(forClient ? parsed.filter(p => p.row.kind === 'kept' && p.payload.visible === false && !shown.has(p.row.seq)).map(p => p.row.seq) : []);
  return Promise.all(parsed.map(async ({row, payload}) => ({
    seq: row.seq, kind: row.kind, actor: row.actor, created: row.created, prev_hash: row.prev_hash, hash: row.hash, signature: row.signature,
    payload_hash: await sha256(row.payload), payload: hidden.has(row.seq) || (row.kind === 'file_removed' && hidden.has(payload.ref_seq!)) ? null : payload,
  })));
}

export type SideState = {entries: SideEntry[]; head: string; state: RecordSeal; reason: string | null; published: PublishedHead | null};
export async function loadSide(projectId: string, {forClient = false} = {}): Promise<SideState> {
  const rows = (await db().prepare(`SELECT ${COLUMNS} FROM scopeflow.side_entries WHERE project_id=? ORDER BY seq`).bind(projectId).all<Row>()).results;
  const entries = await toEntries(rows, forClient), head = rows.at(-1)?.hash ?? GENESIS;
  const chain = await verifySideChain(projectId, entries);
  const seal = sealState(sealHistory(entries.map(e => ({at: e.created, check: verifyRecordDetailed(sideMessage(e.hash), e.signature)}))));
  const published = await publishedSideHead(projectId, entries);
  const base = {entries, head, published};
  if (!chain.intact) return {...base, state: 'invalid', reason: `Entry ${chain.at}: ${chain.reason}.`};
  if (published?.state === 'missing') return {...base, state: 'invalid', reason: `On ${published.date} this held ${published.seq} ${published.seq === 1 ? 'entry' : 'entries'}, and the one it ended with is no longer there.`};
  if (seal === 'invalid') return {...base, state: 'invalid', reason: 'At least one entry has a missing or broken seal.'};
  // REC-11: as for the agreement's own ledger (lib/ledger-integrity.ts).
  if (seal !== 'unknown_key' && published?.state === 'digest_invalid') return {...base, state: 'invalid', reason: `The list of records published on ${published.date} does not verify, so entries could be missing.`};
  return {...base, state: seal, reason: null};
}
async function publishedSideHead(projectId: string, entries: Pick<SideEntry, 'seq' | 'hash'>[]): Promise<PublishedHead | null> {
  const row = await db().prepare('SELECT date,digest,signature,heads FROM scopeflow.head_digests ORDER BY (signature IS NULL), date DESC LIMIT 1').first<{date: string; digest: string; signature: string | null; heads: string}>();
  if (!row) return null;
  const heads = JSON.parse(row.heads) as Head[], head = heads.find(h => h.p === sideKey(projectId));
  if (!head) return null;
  if (digestOf(heads) !== row.digest || !['valid', 'unsigned'].includes(verifyDigest(row))) return {date: row.date, seq: head.seq, hash: head.hash, state: 'digest_invalid'};
  return {date: row.date, seq: head.seq, hash: head.hash, state: entries.some(e => e.seq === head.seq && e.hash === head.hash) ? 'included' : 'missing'};
}

/** What both pages show. Files carry no address: the owner's and the client's routes differ. */
export type SideView = {items: KeptView[]; points: PointView[]; private_entries: number; count: number; head: string; state: RecordSeal; reason: string | null; last_opened: string | null; dated: number[]};
export async function sideView(projectId: string, {forClient = false} = {}): Promise<SideView> {
  const [side, views, stamps] = await Promise.all([loadSide(projectId, {forClient}),
    db().prepare('SELECT max(last_viewed) AS at FROM review_views WHERE project_id=?').bind(projectId).first<{at: string | null}>(), timestampsFor(projectId, 0)]);
  const dated = side.entries.filter(e => stamps.some(s => s.subject === 'side:' + e.seq && s.digest === e.hash && tokenHolds(s) && authorityTrusted(Buffer.from(s.token, 'base64')))).map(e => e.seq);
  return {items: keptItems(side.entries, views?.at ?? null), points: pointsOf(side.entries), private_entries: hiddenCount(side.entries), count: side.entries.length, head: side.head, state: side.state, reason: side.reason, last_opened: views?.at ?? null, dated};
}

export type Added = {entry: SideEntry; replayed: boolean};
/**
 * Adds one entry. Two people adding at once are put in order by the project's lock and the unique
 * (project, seq); the loser is told to read again only when what it answered has changed, otherwise it is
 * tried again on the new head. `client` ties a client's entry to a link that is still open.
 */
export async function addSide(o: {projectId: string; kind: SideKind; payload: unknown; actor: SideActor; ref?: string | null; context?: unknown; files?: SideFile[]; client?: {token: string}}): Promise<Added | {problem: string}> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const {entries, head} = await loadSide(o.projectId);
    if (o.ref) {
      const prior = await db().prepare(`SELECT ${COLUMNS} FROM scopeflow.side_entries WHERE project_id=? AND ref=?`).bind(o.projectId, o.ref).first<Row>();
      if (prior) {
        if (prior.kind !== o.kind || prior.actor !== o.actor || unsalted(JSON.parse(prior.payload)) !== unsalted(o.payload)) return {problem: 'That request_id was already used with different content.'};
        return {entry: entries.find(e => e.seq === prior.seq)!, replayed: true};
      }
    }
    if (entries.length >= SIDE_ENTRIES_PER_PROJECT) return {problem: `One agreement holds ${SIDE_ENTRIES_PER_PROJECT} kept items, questions and answers. Start a new agreement for more.`};
    const problem = checkSide(o.kind, o.payload, o.actor, entries);
    if (problem) return {problem};
    const text = JSON.stringify(o.payload), seq = entries.length + 1, created = new Date().toISOString();
    const base = {seq, kind: o.kind, actor: o.actor, created, payload: o.payload, payload_hash: await sha256(text), prev_hash: head};
    const hash = await sideHash({...base, project_id: o.projectId}), signature = await sealRecord(sideMessage(hash));
    const insert = db().prepare(`INSERT INTO scopeflow.side_entries (id,project_id,seq,kind,actor,payload,ref,prev_hash,hash,signature,context,created)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE COALESCE((SELECT hash FROM scopeflow.side_entries WHERE project_id=? ORDER BY seq DESC LIMIT 1),?)=?
      ${o.client ? "AND EXISTS (SELECT 1 FROM versions v WHERE v.project_id=? AND v.token=? AND v.revoked=0)" : ''}`)
      .bind(crypto.randomUUID(), o.projectId, seq, o.kind, o.actor, text, o.ref ?? null, head, hash, signature, o.context === undefined ? null : JSON.stringify(o.context), created, o.projectId, GENESIS, head, ...(o.client ? [o.projectId, o.client.token] : []));
    // The files are tied to the entry in the same step, or nothing is saved: a photo that is gone cannot be kept.
    const ids = o.files?.map(f => f.id) ?? [];
    const statements = [insert], saved = 'EXISTS (SELECT 1 FROM scopeflow.side_entries WHERE project_id=? AND hash=?)';
    if (ids.length) {
      const marks = ids.map(() => '?').join(',');
      statements.push(db().prepare(`UPDATE scopeflow.side_files SET entry_seq=? WHERE project_id=? AND entry_seq IS NULL AND id IN (${marks}) AND ${saved}`).bind(seq, o.projectId, ...ids, o.projectId, hash));
      statements.push(db().prepare('SELECT 1/(CASE WHEN (SELECT count(*) FROM scopeflow.side_files WHERE project_id=? AND entry_seq=?)=? THEN 1 ELSE 0 END) AS ok').bind(o.projectId, seq, ids.length));
    }
    if (o.kind === 'file_removed') statements.push(db().prepare('DELETE FROM scopeflow.side_files WHERE project_id=? AND id=? AND ' + saved).bind(o.projectId, (o.payload as {file_id: string}).file_id, o.projectId, hash));
    try {
      const [first] = await db().batch(statements, {lock: 'scopeflow:project:' + o.projectId});
      if (first.meta.changes) return {entry: {...base, hash, signature}, replayed: false};
    } catch (e) {
      const code = e instanceof Error && 'code' in e ? e.code : null;
      if (code !== '22012' && !String(e).includes('UNIQUE') && code !== '23505') throw e;
      if (code === '22012' && await db().prepare('SELECT hash FROM scopeflow.side_entries WHERE project_id=? ORDER BY seq DESC LIMIT 1').bind(o.projectId).first<{hash: string}>().then(r => (r?.hash ?? GENESIS) === head)) return {problem: 'A file was not saved. Add it again.'};
    }
    if (o.client && !await db().prepare('SELECT 1 AS x FROM versions WHERE project_id=? AND token=? AND revoked=0').bind(o.projectId, o.client.token).first()) return {problem: 'This link was closed. Ask for the latest one.'};
  }
  throw new LedgerConflict('Several people wrote at the same time. Try again.');
}
const unsalted = (p: unknown) => { const {salt: _salt, ...rest} = p as Record<string, unknown>; return JSON.stringify(rest); };

/** An independent clock's word that this entry existed (best effort; run after the response). */
export const dateSide = (projectId: string, e: Pick<SideEntry, 'seq' | 'hash'>) => timestampRecord(projectId, 0, 'side:' + e.seq, e.hash);

// ---- Files ------------------------------------------------------------------------------------------------
/** What the bytes say they are; the name and the browser's word are not trusted. */
export function sniff(b: Uint8Array): (typeof SIDE_MIMES)[number] | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  return null;
}
export async function storeFile(o: {projectId: string; owner: string; name: string; bytes: Uint8Array}): Promise<Omit<SideFile, 'sha256'> | {problem: string; status: number}> {
  const mime = sniff(o.bytes);
  if (!mime) return {problem: 'Keep a photo (JPEG, PNG or WebP) or a PDF.', status: 415};
  const full = async () => {
    const used = await db().prepare('SELECT coalesce(sum(size),0)::float8 AS bytes,(SELECT count(*) FROM scopeflow.side_files WHERE project_id=?) AS files FROM scopeflow.side_files WHERE owner=?').bind(o.projectId, o.owner).first<{bytes: number; files: number}>();
    if (Number(used?.files ?? 0) >= SIDE_FILES_PER_PROJECT) return {problem: `One agreement holds ${SIDE_FILES_PER_PROJECT} files.`, status: 409};
    if (Number(used?.bytes ?? 0) + o.bytes.length > SIDE_ACCOUNT_BYTES) return {problem: 'Your account is full. Remove copies you no longer need; their fingerprints stay on the record.', status: 409};
    return null;
  };
  const refused = await full();
  if (refused) return refused;
  const id = crypto.randomUUID().replaceAll('-', ''), copy = createHash('sha256').update(o.bytes).digest('hex'), box = encryptFile(o.bytes, id);
  // SEC-13: the room is checked again under the account's lock, so uploads at the same moment cannot pass the limit together.
  const saved = await db().prepare(`INSERT INTO scopeflow.side_files (id,project_id,owner,name,mime,size,copy_sha256,encrypted,data,created) SELECT ?,?,?,?,?,?::int,?,?::boolean,decode(?,'base64'),?
    WHERE (SELECT count(*) FROM scopeflow.side_files WHERE project_id=?) < ? AND (SELECT coalesce(sum(size),0) FROM scopeflow.side_files WHERE owner=?) + ? <= ? RETURNING id`)
    .bind(id, o.projectId, o.owner, o.name, mime, o.bytes.length, copy, box.encrypted, Buffer.from(box.data).toString('base64'), new Date().toISOString(), o.projectId, SIDE_FILES_PER_PROJECT, o.owner, o.bytes.length, SIDE_ACCOUNT_BYTES)
    .lock('scopeflow:files:' + o.owner).first<{id: string}>();
  if (!saved) return await full() ?? {problem: 'The file was not saved. Try again.', status: 409};
  return {id, name: o.name, mime, size: o.bytes.length, copy_sha256: copy};
}
/** Files named by an entry must be this project's uploads and exactly what was stored. */
export async function filesProblem(projectId: string, files: SideFile[]): Promise<string | null> {
  if (new Set(files.map(f => f.id)).size !== files.length) return 'The same file is listed twice.';
  for (const f of files) {
    const row = await db().prepare('SELECT name,mime,size,copy_sha256,entry_seq FROM scopeflow.side_files WHERE id=? AND project_id=?').bind(f.id, projectId).first<{name: string; mime: string; size: number; copy_sha256: string; entry_seq: number | null}>();
    if (!row || row.name !== f.name || row.mime !== f.mime || row.size !== f.size || row.copy_sha256 !== f.copy_sha256) return `“${f.name}” was not uploaded. Add it again.`;
  }
  return null;
}
export type OpenFile = {name: string; mime: string; bytes: Buffer};
/** The stored copy, or null when it is not there. A copy that no longer matches its fingerprint is not served. */
export async function readFile(projectId: string, id: string, {forClient = false} = {}): Promise<OpenFile | null> {
  if (!/^[a-f0-9]{32}$/.test(id)) return null;
  if (forClient) {
    const {entries} = await loadSide(projectId, {forClient: true});
    if (!entries.some(e => e.kind === 'kept' && e.payload && (e.payload as Kept).files.some(f => f.id === id))) return null;
  }
  const row = await db().prepare("SELECT name,mime,copy_sha256,encrypted,encode(data,'base64') AS data FROM scopeflow.side_files WHERE id=? AND project_id=?").bind(id, projectId).first<{name: string; mime: string; copy_sha256: string; encrypted: boolean; data: string}>();
  if (!row) return null;
  const bytes = decryptFile({data: Buffer.from(row.data, 'base64'), encrypted: row.encrypted}, id);
  if (createHash('sha256').update(bytes).digest('hex') !== row.copy_sha256) throw new Error('A kept file no longer matches its fingerprint: ' + id);
  return {name: row.name, mime: row.mime, bytes};
}
export function fileResponse(f: OpenFile) {
  const inline = f.mime !== 'application/pdf';
  return new Response(new Uint8Array(f.bytes), {status: 200, headers: {
    'Content-Type': f.mime, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
  }});
}

/** The side record in a downloaded record: everything needed to check it without this server. */
export async function sideFileSection(projectId: string, {forClient}: {forClient: boolean}) {
  const {entries, head, published} = await loadSide(projectId, {forClient});
  if (!entries.length) return null;
  const at = new Date().toISOString();
  return {
    format: 'contractlock-side-v1', project_id: projectId, entries,
    checkpoint: {count: entries.length, head, at, signature: await sealRecord(sideHeadMessage(projectId, entries.length, head, at))},
    timestamps: (await timestampsFor(projectId, 0)).filter(t => t.subject.startsWith('side:') && entries.some(e => t.subject === 'side:' + e.seq && t.digest === e.hash) && tokenHolds(t)),
    published_head: published,
  };
}
