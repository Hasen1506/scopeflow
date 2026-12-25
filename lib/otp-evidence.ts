import {createHash} from 'node:crypto';

/**
 * Identity evidence recorded with an OTP-verified decision. It is committed to by its own
 * Ed25519 signature over the decision's anchor, so it is part of the signed record without
 * changing the anchor format that existing receipts verify against.
 */
export type IdentityEvidence =
  | {method: 'email_otp'; email: string; verified_at: string; otp_id: string}
  | {method: 'sms_otp' | 'whatsapp_otp'; phone: string; verified_at: string; otp_id: string};

export function evidenceMessageSync(anchor: string, evidence: IdentityEvidence) {
  // The email form is unchanged since PR B, so receipts issued then still verify.
  const canonical = evidence.method === 'email_otp'
    ? JSON.stringify({method: evidence.method, email: evidence.email, verified_at: evidence.verified_at, otp_id: evidence.otp_id})
    : JSON.stringify({method: evidence.method, phone: evidence.phone, verified_at: evidence.verified_at, otp_id: evidence.otp_id});
  return `scopeflow-evidence-v1:${anchor}:${createHash('sha256').update(canonical).digest('hex')}`;
}
