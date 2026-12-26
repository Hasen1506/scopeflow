import {anchorOf} from './ledger-server';
import {sha256} from './ledger';
import {checkDecision} from './decision-seal';
import {zoneOrUtc} from './time';
import type {IdentityEvidence} from './otp';
import {acceptanceWording, canonical, chipWording, dayInZone, evidenceStatement, evidenceWording, maskAddress, verifyHref} from './evidence';

// The evidence block of a decided record (owner: WS-02), as JSON for the client page, the workspace
// and the receipt: what it proves (§6.2), its seal (§6.1), its fingerprints and the verify link.

export const UNPROVEN_IDENTITY = 'A one-time-code check is stored with this decision, but its signature does not verify, so it is not shown as proof.';
export {parseContext} from './record-context';
import {parseContext} from './record-context';

/** What the decided record proves, for the client page (§6.1, §6.2, L1, LT-09). */
export type EvidenceRow = {project_id: string; version: number; content: string; signer: string | null; decided: string | null; status: string; signature: string | null; comment: string | null; decision_context: string | null; timezone?: string | null};
export async function recordEvidence(row: EvidenceRow, esign: {provider: string} | null = null) {
  const ctx = parseContext(row.decision_context);
  const identity = ctx.identity as (IdentityEvidence & {}) | undefined;
  const anchor = await anchorOf(row);
  const seal = checkDecision(anchor, row), {status} = seal;
  // LED-04: the "code sent to" line is shown only when the identity check is itself sealed.
  const codeTo = identity && seal.identity === 'verified' ? (identity.method === 'email_otp' ? maskAddress('email', identity.email) : maskAddress('sms', identity.phone)) : null;
  const since = typeof ctx.contact_since === 'string' ? ctx.contact_since : null;
  const kid = row.signature?.split('.')[0] ?? null;
  const tz = zoneOrUtc(row.timezone);
  const verify = verifyHref(row.project_id, row.version, anchor);
  const doc = {esign};
  return {
    statement: evidenceStatement({decision: row.status, code_to: codeTo, on_file_since: since, owner_session: ctx.owner_session === true, time_zone: tz}),
    owner_session: ctx.owner_session === true,
    code_to: codeTo, on_file_since: since, on_file_since_text: since ? dayInZone(since, tz) : null,
    acceptance: acceptanceWording(doc),
    seal: {status, covers: seal.covers, identity: seal.identity, kid, chip: chipWording(status, doc), line: evidenceWording(status, {kid, verifyUrl: verify, doc}) + (seal.identity === 'invalid' ? ' ' + UNPROVEN_IDENTITY : '')},
    fingerprint: anchor, content_sha256: await sha256(canonical(JSON.parse(row.content))), verify_url: verify,
  };
}

