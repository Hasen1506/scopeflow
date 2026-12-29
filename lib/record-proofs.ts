import {createHash} from 'node:crypto';
import {db} from './server';
import {sha256} from './ledger';
import {verifyRecordDetailed, type SignatureCheck} from './signing';
import {contactMessage} from './contact';
import {cosignMessage} from './cosign';
import {decisionFacts, decisionMessage, unsealedIsForged} from './decision-seal';
import {evidenceMessageSync, type IdentityEvidence} from './otp-evidence';
import {authorityTrusted, readToken, verifyToken} from './tsa';
import {timestampsFor, type StoredTimestamp} from './timestamps';
import {parseContext} from './record-context';

// LED-07: countersignatures and RFC 3161 timestamps used to be printed exactly as the database had
// them. Here each one is checked against what it claims to cover before anything shows it as proof.

export type ProofSeal = 'valid' | 'unsigned' | 'unknown_key' | 'invalid';
const asSeal = (c: SignatureCheck): ProofSeal => (c === 'legacy_key' ? 'valid' : c);

export type CheckedCosign = {cosigner_id: string; role: string; signer: string; signed: string; signature: string | null; verified_to: string | null; seal: ProofSeal; identity: Record<string, unknown> | null; identity_signature: string | null};
type CosignRow = {cosigner_id: string; role: string; signer: string; signed: string; signature: string | null; context: string | null};
/** One stored countersignature with its verdict; the "code verified to" address only when its own signature holds. */
export async function checkCosign(anchor: string, row: CosignRow): Promise<CheckedCosign> {
  const c = parseContext(row.context);
  let seal = asSeal(verifyRecordDetailed(await cosignMessage(anchor, row), row.signature));
  if (seal === 'unsigned' && unsealedIsForged(row.signed)) seal = 'invalid';
  const identity = c.identity && typeof c.identity === 'object' ? c.identity as IdentityEvidence : null;
  const identitySignature = typeof c.identity_signature === 'string' ? c.identity_signature : null;
  const proven = !!identity && asSeal(verifyRecordDetailed(evidenceMessageSync(`${anchor}:cosign:${row.cosigner_id}`, identity), identitySignature)) === 'valid';
  return {cosigner_id: row.cosigner_id, role: row.role, signer: row.signer, signed: row.signed, signature: row.signature, seal,
    verified_to: seal === 'valid' && proven && typeof c.verified_to === 'string' ? c.verified_to : null, identity: proven ? identity : null, identity_signature: proven ? identitySignature : null};
}
export async function checkedCosigns(projectId: string, version: number, anchor: string): Promise<CheckedCosign[]> {
  const rows = (await db().prepare('SELECT cosigner_id,role,signer,signed,signature,context FROM version_cosigns WHERE project_id=? AND version=? ORDER BY signed').bind(projectId, version).all<CosignRow>()).results;
  return Promise.all(rows.map(r => checkCosign(anchor, r)));
}

export type ContactChange = {field: string; from_masked: string | null; to_masked: string | null; reason: string; at: string; seal: ProofSeal};
/** REC-12: every recorded change of the client's contact, with the verdict on its own seal. */
export async function checkedContactHistory(projectId: string): Promise<ContactChange[]> {
  const rows = (await db().prepare('SELECT field,from_masked,to_masked,reason,at,signature FROM scopeflow.contact_history WHERE project_id=? ORDER BY at').bind(projectId).all<Omit<ContactChange, 'seal'> & {signature: string | null}>()).results;
  return Promise.all(rows.map(async ({signature, ...r}) => {
    const seal = asSeal(verifyRecordDetailed(await contactMessage({project_id: projectId, ...r}), signature));
    return {...r, seal: seal === 'unsigned' && unsealedIsForged(r.at) ? 'invalid' as const : seal};
  }));
}

/** `valid`: the authority's signature holds and it covers this record. Nobody but the authority can make one. */
export type CheckedTimestamp = StoredTimestamp & {state: 'valid' | 'invalid' | 'unknown_authority'};
export function tokenHolds(t: Pick<StoredTimestamp, 'digest' | 'token' | 'gen_time'>): boolean {
  try {
    const bytes = new Uint8Array(Buffer.from(t.token, 'base64'));
    return verifyToken(bytes) && readToken(bytes, t.digest).gen_time === new Date(t.gen_time).toISOString();
  } catch { return false; }
}
/** The digest a decision's timestamp covers: the sealed message (v2), so the date also covers the answer. */
export const decisionDigest = (anchor: string, row: Parameters<typeof decisionFacts>[0]) => createHash('sha256').update(decisionMessage(anchor, decisionFacts(row))).digest('hex');

export async function checkedTimestamps(projectId: string, version: number, anchor: string, row: Parameters<typeof decisionFacts>[0]): Promise<CheckedTimestamp[]> {
  const stamps = await timestampsFor(projectId, version);
  if (!stamps.length) return [];
  const cosigns = await checkedCosigns(projectId, version, anchor);
  const cosignDigests = new Map(await Promise.all(cosigns.map(async c => ['cosign:' + c.cosigner_id, await sha256(await cosignMessage(anchor, c))] as const)));
  // REC-08: 'ledger:<seq>' speaks of that one entry, and only entries up to this version belong to its record.
  const heads = new Map((await db().prepare('SELECT seq,hash FROM ledger_entries WHERE project_id=? AND baseline_version<=?').bind(projectId, version).all<{seq: number; hash: string}>()).results.map(r => ['ledger:' + r.seq, r.hash]));
  return stamps.map(t => {
    const covers = t.subject === 'decision' ? t.digest === anchor || t.digest === decisionDigest(anchor, row)
      : t.subject.startsWith('cosign:') ? t.digest === cosignDigests.get(t.subject)
      : t.digest === heads.get(t.subject);
    if (!covers || !tokenHolds(t)) return {...t, state: 'invalid' as const};
    // A real signature over the right record, by someone this server has no reason to believe.
    return {...t, state: authorityTrusted(new Uint8Array(Buffer.from(t.token, 'base64'))) ? 'valid' as const : 'unknown_authority' as const};
  });
}
