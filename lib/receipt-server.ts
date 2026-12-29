import {brandForProject} from './brand-server';
import {pdfBrand} from './brand';
import {db, json} from './server';
import {publicUrl} from './origin';
import {paymentsOf, sha256} from './ledger';
import {anchorOf, loadLedger} from './ledger-server';
import {publishedKeys, type SignatureCheck} from './signing';
import {checkDecision, type DecisionCheck} from './decision-seal';
import {ledgerIntegrity, type Integrity} from './ledger-integrity';
import {checkedCosigns, checkedTimestamps} from './record-proofs';
import {chipWording, evidenceWording, maskAddress} from './evidence';
import {renderReceiptPdf, verifyUrl, type ReceiptModel} from './receipt';
import {validTimeZone} from './time';
import {maybeSignPdf, signPdfAsConfigured, signingLevel} from './pades';
import {ensurePdfFonts} from './pdf-fonts';
import type {Scope} from './scope';

export type DecidedRow = {id: string; project_id: string; version: number; status: string; content: string; signer: string | null; comment: string | null; decided: string | null; signature: string | null; decision_context: string | null; timezone?: string | null; contact_since?: string | null};

/** Time zone for receipt timestamps: a valid IANA `tz` query parameter, else the project's time zone, else UTC. */
export function receiptTimeZone(request: Request, projectZone?: string | null) {
  const tz = new URL(request.url).searchParams.get('tz');
  return validTimeZone(tz) ? tz : validTimeZone(projectZone) ? projectZone : 'UTC';
}

function keyFor(signature: string | null) {
  if (!signature) return null;
  const kid = signature.split('.')[0], known = publishedKeys().find(k => k.kid === kid);
  return {kid, x: known ? known.x : '(not known to this server)'};
}

/** Builds the receipt model for a decided version. */
export async function receiptModel(request: Request, row: DecidedRow): Promise<ReceiptModel> {
  await ensurePdfFonts();
  const content = JSON.parse(row.content) as Scope;
  const anchor = await anchorOf(row);
  let recordState: ReceiptModel['record'] = null;
  let ledger: ReceiptModel['ledger'] = null, payments: ReceiptModel['payments'] = [];
  if (row.status === 'approved') {
    const l = await loadLedger(row.project_id, {forClient: true});
    const entries = l.entries.filter(e => e.baseline_version === row.version);
    if (entries.length) ledger = {head: entries[entries.length - 1].hash, count: entries.length};
    payments = paymentsOf(entries, content.currency).lines;
    const {state, reason} = await ledgerIntegrity(row.project_id, l);
    recordState = {state, reason};
  }
  // LED-07: countersignatures and timestamps are checked every time they are shown.
  const cosigns = row.status === 'approved' ? (await checkedCosigns(row.project_id, row.version, anchor)).map(({role, signer, signed, signature, verified_to, seal}) => ({role, signer, signed, signature, verified_to, seal})) : [];
  // REC-02: read from the stored PDF, because rows saved before 29 December 2026 hold the hash of a re-encoded copy.
  const esign = await db().prepare("SELECT provider,coalesce(encode(sha256(decode(signed_pdf,'base64')),'hex'),signed_sha256) AS signed_sha256,completed FROM scopeflow.esign_records WHERE project_id=? AND version=? AND status='signed'").bind(row.project_id, row.version).first<{provider: string; signed_sha256: string; completed: string | null}>();
  const timestamps = (await checkedTimestamps(row.project_id, row.version, anchor, row)).map(({subject, digest, tsa, gen_time, state}) => ({subject, digest, tsa, gen_time, state}));
  let context: ReceiptModel['context'] = null;
  try { context = row.decision_context ? JSON.parse(row.decision_context) : null; } catch { context = null; }
  const seal = checkDecision(anchor, row);
  // LED-04: an identity check is printed only when its seal verifies.
  if (context?.identity && seal.identity !== 'verified') { const {identity: _i, identity_signature: _s, ...rest} = context; context = {...rest, identity_unproven: true}; }
  const origin = publicUrl(request, '/').replace(/\/$/, '');
  return {
    project_id: row.project_id, version: row.version, status: row.status, content,
    content_sha256: await sha256(JSON.stringify(content)),
    signer: row.signer, decided: row.decided, comment: row.comment,
    anchor, signature: row.signature, key: keyFor(row.signature), context, ledger, payments, cosigns, timestamps,
    seal: seal.status, seal_version: seal.covers === 'decision' ? 2 : seal.covers === 'text' ? 1 : null, record: row.status === 'approved' ? recordState : null, contact_since: row.contact_since ?? null, esign: esign ?? null,
    time_zone: receiptTimeZone(request, row.timezone), generated: new Date().toISOString(),
    verify_url: verifyUrl(origin, row.project_id, row.version, anchor),
  };
}

/** A PDF download, PAdES-signed when a document-signing certificate is configured (lib/pades.ts). */
export async function pdfResponse(bytes: Uint8Array, filename: string) {
  const signed = await maybeSignPdf(bytes);
  return new Response(Buffer.from(signed), {status: 200, headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '-')}"`,
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  }});
}

function pdfBytesResponse(bytes: Uint8Array, filename: string, cached: boolean) {
  return new Response(Buffer.from(bytes), {status: 200, headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '-')}"`,
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Receipt-Cache': cached ? 'hit' : 'miss',
  }});
}

/** PDF receipt for a decided version, or a JSON error when it has no decision yet. */
export async function receiptResponse(request: Request, row: DecidedRow | null) {
  if (!row) return json({error: 'This record was not found.'}, 404);
  if (row.status === 'pending' || !row.decided) return json({error: 'This version has no client decision yet, so there is no receipt.', code: 'no_decision'}, 409);
  const model = await receiptModel(request, row);
  const brand = pdfBrand(await brandForProject(row.project_id));
  const filename = `contractlock-receipt-${row.project_id.slice(0, 12)}-v${row.version}.pdf`;
  // QA-01: a receipt is rendered (and PAdES-signed) once per record state, then served from the cache.
  const {generated: _generated, ...stable} = model;
  const key = await sha256(JSON.stringify({v: 2, stable, brand, ...signingLevel()}));
  const hit = await db().prepare('SELECT pdf FROM scopeflow.receipt_cache WHERE key=?').bind(key).first<{pdf: string}>().catch(() => null);
  if (hit) return pdfBytesResponse(Buffer.from(hit.pdf, 'base64'), filename, true);
  const {pdf: signed, complete} = await signPdfAsConfigured(renderReceiptPdf(model, brand));
  // REC-15: one that missed its signature or its timestamp is served, not kept: the next download tries again.
  if (complete) await db().prepare('INSERT INTO scopeflow.receipt_cache (key,project_id,pdf,created) VALUES (?,?,?,?) ON CONFLICT (key) DO NOTHING').bind(key, row.project_id, Buffer.from(signed).toString('base64'), new Date().toISOString()).run().catch(() => {/* the cache never blocks a receipt */});
  return pdfBytesResponse(signed, filename, false);
}

export type Verification = {
  record: 'match' | 'mismatch' | 'not_found';
  /** C6: 'legacy_key' for an allow-listed earlier key; 'unknown_key' for a key this server does not trust. */
  signature: SignatureCheck | null;
  /** What the seal covers: the whole decision, or (records sealed before version 2) only the text, name and date. */
  covers?: DecisionCheck['covers'];
  /** Every change and payment recorded on the agreement since: chain, seals and the last published head. */
  ledger?: Integrity | null;
  /** The full fingerprint, when the caller gave the 16-character short form (LT-09). */
  anchor?: string;
  evidence?: {chip: string; line: string};
  details: null | {title: string; client: string; version: number; status: string; signer: string | null; decided: string | null; content_sha256: string; kid: string | null; signature: string | null; code_to: string | null; owner_session: boolean};
};

/**
 * Public check behind the receipt's QR code: does the stored record still hash to the printed
 * fingerprint, and does the stored ContractLock signature over that fingerprint verify? Nothing is
 * disclosed unless the caller already holds the fingerprint (the full 64 characters, or the 16 the
 * page prints next to the project id).
 */
export async function verifyAnchor(projectId: string, version: number, anchor: string): Promise<Verification> {
  const row = await db().prepare("SELECT project_id,version,status,content,signer,comment,decided,signature,decision_context FROM versions WHERE project_id=? AND version=? AND status<>'pending'").bind(projectId, version).first<DecidedRow>();
  if (!row) return {record: 'not_found', signature: null, details: null};
  const own = await anchorOf(row);
  const short = anchor.length === 16;
  if (short ? !own.startsWith(anchor) : own !== anchor) return {record: 'mismatch', signature: null, details: null};
  const content = JSON.parse(row.content) as Scope;
  const seal = checkDecision(own, row), {check, status} = seal;
  const kid = row.signature?.split('.')[0] ?? null;
  let ctx: {owner_session?: boolean; identity?: {method?: string; email?: string; phone?: string}} = {};
  try { ctx = row.decision_context ? JSON.parse(row.decision_context) : {}; } catch { ctx = {}; }
  if (seal.identity !== 'verified') delete ctx.identity;
  // LED-03/05: the agreement is more than its first page: changes and payments must verify too.
  const ledger = row.status === 'approved' ? await ledgerIntegrity(projectId, await loadLedger(projectId)) : null;
  const codeTo = ctx.identity?.method === 'email_otp' && ctx.identity.email ? maskAddress('email', ctx.identity.email) : ctx.identity?.phone ? maskAddress('sms', ctx.identity.phone) : null;
  return {
    record: 'match', signature: check, covers: seal.covers, ledger, ...(short ? {anchor: own} : {}),
    evidence: {chip: chipWording(status), line: evidenceWording(status, {kid})},
    details: {title: content.title, client: content.client, version: row.version, status: row.status, signer: row.signer, decided: row.decided, content_sha256: await sha256(JSON.stringify(content)), kid, signature: row.signature, code_to: codeTo, owner_session: ctx.owner_session === true},
  };
}
