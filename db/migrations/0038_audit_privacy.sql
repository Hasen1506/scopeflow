-- SEC-13: limits on one-time codes count an address in any letter case (lib/otp-server.ts), so the
-- lookup by address uses its lower-case form. Additive and idempotent.
CREATE INDEX IF NOT EXISTS idx_review_otps_destination_lower ON scopeflow.review_otps (lower(email), created);
