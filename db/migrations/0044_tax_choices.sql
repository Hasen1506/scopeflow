-- MON-04: an invoice to a client outside India is an export of services only when the money comes in convertible
-- foreign exchange, or in rupees as the RBI allows (IGST Act s.2(6)). The owner says so per project.
-- NULL: not said; then an agreement in another currency than the rupee counts as paid in foreign exchange.
ALTER TABLE scopeflow.projects ADD COLUMN IF NOT EXISTS client_pays_foreign boolean;

-- LEFT-2: the refund voucher (CGST Act s.31(3)(e), rule 51) for an advance that was given back before the
-- supply was invoiced. Its own series per owner (RF-0001 ...), one per refund entry and receipt voucher, immutable.
CREATE TABLE IF NOT EXISTS scopeflow.refund_vouchers (
  id text PRIMARY KEY,
  owner text NOT NULL,
  project_id text NOT NULL,
  seq integer NOT NULL,
  number text NOT NULL CHECK (length(number) <= 16),
  refund_seq integer NOT NULL,
  voucher_seq integer NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  taxable_minor bigint NOT NULL,
  currency text NOT NULL,
  issued text NOT NULL,
  content text NOT NULL,
  UNIQUE (owner, seq),
  UNIQUE (project_id, refund_seq, voucher_seq)
);
CREATE INDEX IF NOT EXISTS idx_refund_vouchers_project ON scopeflow.refund_vouchers (project_id);
DROP TRIGGER IF EXISTS refund_vouchers_immutable ON scopeflow.refund_vouchers;
CREATE TRIGGER refund_vouchers_immutable BEFORE UPDATE OR DELETE ON scopeflow.refund_vouchers FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_ws03_documents();
DROP TRIGGER IF EXISTS refund_vouchers_no_truncate ON scopeflow.refund_vouchers;
CREATE TRIGGER refund_vouchers_no_truncate BEFORE TRUNCATE ON scopeflow.refund_vouchers FOR EACH STATEMENT EXECUTE FUNCTION scopeflow.guard_truncate();
DROP TRIGGER IF EXISTS refund_vouchers_tombstone_guard ON scopeflow.refund_vouchers;
CREATE TRIGGER refund_vouchers_tombstone_guard BEFORE INSERT ON scopeflow.refund_vouchers FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_tombstone_child();

-- As in 0022a, with refund_vouchers in the list: what a closed account left goes when its time is up.
CREATE OR REPLACE FUNCTION scopeflow.ws08_purge_tombstone(target text, at_time text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, scopeflow AS $$
DECLARE n integer := 0; t text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('scopeflow:project:' || target, 0));
  IF NOT EXISTS (SELECT 1 FROM projects WHERE id = target AND owner_deleted IS NOT NULL AND retain_until IS NOT NULL
                 AND retain_until::timestamptz < at_time::timestamptz AND NOT legal_hold) THEN
    RETURN false;
  END IF;
  PERFORM set_config('scopeflow.allow_delete', 'on', true);
  PERFORM set_config('scopeflow.account_delete', 'on', true);
  PERFORM set_config('scopeflow.tombstone', 'on', true);
  DELETE FROM rate_limits WHERE id IN (SELECT 'review:' || v.id FROM versions v WHERE v.project_id = target);
  FOREACH t IN ARRAY ARRAY['credit_notes', 'refund_vouchers', 'receipt_vouchers', 'tds_credits', 'delivery_acceptances', 'milestone_schedules', 'invoice_terms'] LOOP
    PERFORM scopeflow.ws08_delete_optional(t, 'project_id', target);
  END LOOP;
  DELETE FROM invoice_reminders WHERE invoice_id IN (SELECT i.id FROM invoices i WHERE i.project_id = target);
  DELETE FROM invoices WHERE project_id = target;
  DELETE FROM payments WHERE project_id = target;
  DELETE FROM version_cosigns WHERE project_id = target;
  DELETE FROM timestamps WHERE project_id = target;
  DELETE FROM review_views WHERE project_id = target;
  DELETE FROM inbound_messages WHERE project_id = target;
  DELETE FROM ledger_entries WHERE project_id = target;
  DELETE FROM versions WHERE project_id = target;
  DELETE FROM projects WHERE id = target AND owner_deleted IS NOT NULL AND NOT legal_hold;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('scopeflow.allow_delete', 'off', true);
  PERFORM set_config('scopeflow.account_delete', 'off', true);
  PERFORM set_config('scopeflow.tombstone', 'off', true);
  RETURN n > 0;
END $$;
REVOKE ALL ON FUNCTION scopeflow.ws08_purge_tombstone(text, text) FROM PUBLIC;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scopeflow_app') THEN
    GRANT SELECT, INSERT, DELETE ON scopeflow.refund_vouchers TO scopeflow_app;
    GRANT EXECUTE ON FUNCTION scopeflow.ws08_purge_tombstone(text, text) TO scopeflow_app;
  END IF;
END $$;
