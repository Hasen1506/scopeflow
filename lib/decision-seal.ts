import {createHash} from 'node:crypto';
import {anchorMessage, sealRecord, verifyRecordDetailed, type SignatureCheck} from './signing';
import {evidenceMessageSync, type IdentityEvidence} from './otp-evidence';
import type {SealStatus} from './evidence';

// The seal on a client decision, version 2.
//
// Version 1 signed only the anchor: project, version, content, signer and date. It did not say WHAT
// was decided, so a "changes requested" row rewritten to "approved" still verified. Version 2 signs
// the same anchor together with every fact of the decision that stays on the record for good: the
// status, the comment, whether the reviewer acknowledged it, whether it came from the creator's own
// browser or without a browser, and the identity check. The network address and browser name are left
// out on purpose: retention deletes them, and the seal must still verify afterwards.
//
// The anchor itself is unchanged, so ledger entries, QR codes and older receipts keep working.
// Format: docs/record-format.md.

export type DecisionFacts = {
  status: string; comment: string; acknowledged: boolean; owner_session: boolean; via_api: boolean;
  contact_since: string | null; identity: IdentityEvidence | null;
};
type DecisionRow = {status: string; comment?: string | null; decision_context?: string | Record<string, unknown> | null};
const contextOf = (raw: DecisionRow['decision_context']): Record<string, unknown> => {
  if (!raw) return {};
  if (typeof raw !== 'string') return raw;
  try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};
const text = (v: unknown) => (typeof v === 'string' ? v : '');

function identityOf(v: unknown): IdentityEvidence | null {
  if (!v || typeof v !== 'object') return null;
  const i = v as Record<string, unknown>, base = {verified_at: text(i.verified_at), otp_id: text(i.otp_id)};
  if (i.method === 'email_otp') return {method: 'email_otp', email: text(i.email), ...base};
  if (i.method === 'sms_otp' || i.method === 'whatsapp_otp') return {method: i.method, phone: text(i.phone), ...base};
  return null;
}

/** The sealed facts of a decision, in their fixed key order whatever order the database returns. */
export function decisionFacts(row: DecisionRow): DecisionFacts {
  const c = contextOf(row.decision_context);
  return {
    status: row.status, comment: row.comment ?? '', acknowledged: c.acknowledged === true, owner_session: c.owner_session === true, via_api: c.via_api === true,
    contact_since: typeof c.contact_since === 'string' ? c.contact_since : null, identity: identityOf(c.identity),
  };
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** SHA-256 of 'scopeflow-decision-v2|' and the facts as JSON. */
export const decisionHash = (facts: DecisionFacts) => sha('scopeflow-decision-v2|' + JSON.stringify(facts));
export const decisionMessage = (anchor: string, facts: DecisionFacts) => `scopeflow-anchor-v2:${anchor}:${decisionHash(facts)}`;
export const sealDecision = (anchor: string, facts: DecisionFacts) => sealRecord(decisionMessage(anchor, facts));

/**
 * From this moment a production record without a seal is not "older": the server refuses to save one
 * (signingBlocked), so an unsealed record dated later was put in the database by someone else.
 */
export const SEALING_REQUIRED_FROM = '2027-01-01T00:00:00.000Z';
/** An unsealed record is only acceptable when it predates mandatory sealing. */
export function unsealedIsForged(at: string | null | undefined, env: Record<string, string | undefined> = process.env) {
  // Compared as moments, not as text: a row may hold the same time in another notation. A date nobody can read excuses nothing.
  return env.NODE_ENV === 'production' && !!at && !(Date.parse(at) < Date.parse(SEALING_REQUIRED_FROM));
}

export type DecisionCheck = {
  /** The signature's verdict; a missing one that should exist is `invalid`. */
  check: SignatureCheck;
  /** `decision`: everything is sealed (v2). `text`: only the content, signer and date are (v1). */
  covers: 'decision' | 'text' | null;
  /** The wording status for the page, the PDF and /verify. */
  status: SealStatus;
  /** Whether the identity line may be shown: it is sealed, or its own signature verifies. */
  identity: 'verified' | 'invalid' | 'none';
};

/** Checks a decided row against its stored seal: version 2 first, then version 1. */
export function checkDecision(anchor: string, row: DecisionRow & {signature?: string | null; decided?: string | null}): DecisionCheck {
  const facts = decisionFacts(row);
  const v2 = verifyRecordDetailed(decisionMessage(anchor, facts), row.signature);
  let check = v2, covers: DecisionCheck['covers'] = null;
  if (v2 === 'valid' || v2 === 'legacy_key') covers = 'decision';
  else if (v2 === 'invalid') {
    const v1 = verifyRecordDetailed(anchorMessage(anchor), row.signature);
    if (v1 === 'valid' || v1 === 'legacy_key') { check = v1; covers = 'text'; }
  }
  if (check === 'unsigned' && unsealedIsForged(row.decided)) check = 'invalid';
  let identity: DecisionCheck['identity'] = 'none';
  if (facts.identity) {
    const own = verifyRecordDetailed(evidenceMessageSync(anchor, facts.identity), text(contextOf(row.decision_context).identity_signature) || null);
    identity = covers === 'decision' || own === 'valid' || own === 'legacy_key' ? 'verified' : 'invalid';
  }
  const status: SealStatus = check === 'unsigned' ? 'unsigned' : check === 'unknown_key' ? 'unknown_key' : check === 'invalid' ? 'invalid' : covers === 'text' ? 'text_only' : check === 'legacy_key' ? 'legacy_key' : 'dedicated';
  return {check, covers, status, identity};
}
