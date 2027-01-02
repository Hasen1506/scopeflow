-- Follow-up fixes for PR #100 (LEFT-2 refund vouchers).
-- Drop UNIQUE (project_id, refund_seq, voucher_seq) so cancelling an adjusting invoice after a partial
-- advance refund can issue a second refund voucher for the newly freed balance (idempotency stays enforced
-- by withProjectLock + refundsDue() checking remaining unvouchered refunded amount).
ALTER TABLE scopeflow.refund_vouchers
  DROP CONSTRAINT IF EXISTS refund_vouchers_project_id_refund_seq_voucher_seq_key;

CREATE INDEX IF NOT EXISTS idx_refund_vouchers_project_refund_voucher
  ON scopeflow.refund_vouchers (project_id, refund_seq, voucher_seq);

CREATE UNIQUE INDEX IF NOT EXISTS idx_refund_vouchers_owner_number
  ON scopeflow.refund_vouchers (owner, number);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'scopeflow.refund_vouchers'::regclass
      AND conname = 'refund_vouchers_taxable_bounds'
  ) THEN
    ALTER TABLE scopeflow.refund_vouchers
      ADD CONSTRAINT refund_vouchers_taxable_bounds
      CHECK (taxable_minor >= 0 AND taxable_minor <= amount_minor) NOT VALID;
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scopeflow_app') THEN
    GRANT SELECT, INSERT, DELETE ON scopeflow.refund_vouchers TO scopeflow_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
