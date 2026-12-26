-- A payment the owner could not find yet can be reported again with the same reference: a transfer may arrive a day later.
-- The earlier answer stays as it was (guard_final_status); the new report is a new row. One reference still has at most
-- one report that is waiting or confirmed, so a transfer is never counted twice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_claims_live ON scopeflow.payment_claims(project_id, utr) WHERE status <> 'rejected';
ALTER TABLE scopeflow.payment_claims DROP CONSTRAINT IF EXISTS idx_payment_claims_utr;
