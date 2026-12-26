-- LED-10: the money and signing records around the ledger were ordinary rows: a stray UPDATE, DELETE
-- or TRUNCATE could rewrite a payment, a payment claim or an Aadhaar eSign result without a trace.
--
-- guard_fixed_columns('a','b',…) lets only the named working columns change and refuses the rest.
-- Deleting stays possible for the account-deletion functions alone (deletion_allowed), as elsewhere.

CREATE OR REPLACE FUNCTION scopeflow.guard_fixed_columns() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE working text[] := coalesce(TG_ARGV, ARRAY[]::text[]);
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF scopeflow.deletion_allowed() THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'scopeflow: % rows cannot be deleted', TG_TABLE_NAME USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - working) IS DISTINCT FROM (to_jsonb(OLD) - working) THEN
    RAISE EXCEPTION 'scopeflow: this part of a % row is immutable', TG_TABLE_NAME USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- A finished row stays finished: the outcome and the facts that prove it cannot change any more.
-- guard_final_status('paid', 'payment_id', …): once status is the first argument, the rest are fixed.
CREATE OR REPLACE FUNCTION scopeflow.guard_final_status() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE o jsonb := to_jsonb(OLD); n jsonb := to_jsonb(NEW); col text;
BEGIN
  IF NOT (o->>'status' = ANY (string_to_array(TG_ARGV[0], '|'))) THEN RETURN NEW; END IF;
  IF n->>'status' IS DISTINCT FROM o->>'status' THEN
    RAISE EXCEPTION 'scopeflow: a % row that is % cannot change its status', TG_TABLE_NAME, o->>'status' USING ERRCODE = 'P0001';
  END IF;
  FOR i IN 1 .. TG_NARGS - 1 LOOP
    col := TG_ARGV[i];
    IF n->col IS DISTINCT FROM o->col THEN
      RAISE EXCEPTION 'scopeflow: % of a % row that is % is immutable', col, TG_TABLE_NAME, o->>'status' USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS payments_fixed ON scopeflow.payments;
CREATE TRIGGER payments_fixed BEFORE UPDATE OR DELETE ON scopeflow.payments FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_fixed_columns('status', 'payment_id', 'event_id', 'paid_at', 'checked', 'superseded_at', 'received_minor', 'outcome', 'excess_minor', 'manual_review');
DROP TRIGGER IF EXISTS payments_final ON scopeflow.payments;
CREATE TRIGGER payments_final BEFORE UPDATE ON scopeflow.payments FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_final_status('paid', 'payment_id', 'event_id', 'paid_at', 'received_minor');

DROP TRIGGER IF EXISTS payment_claims_fixed ON scopeflow.payment_claims;
CREATE TRIGGER payment_claims_fixed BEFORE UPDATE OR DELETE ON scopeflow.payment_claims FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_fixed_columns('status', 'decided_at', 'ledger_seq');
DROP TRIGGER IF EXISTS payment_claims_final ON scopeflow.payment_claims;
CREATE TRIGGER payment_claims_final BEFORE UPDATE ON scopeflow.payment_claims FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_final_status('confirmed|rejected', 'decided_at', 'ledger_seq');

DROP TRIGGER IF EXISTS payment_events_fixed ON scopeflow.payment_events;
CREATE TRIGGER payment_events_fixed BEFORE UPDATE OR DELETE ON scopeflow.payment_events FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_fixed_columns('processed_at', 'attempts', 'last_error');

DROP TRIGGER IF EXISTS refunds_pending_fixed ON scopeflow.refunds_pending;
CREATE TRIGGER refunds_pending_fixed BEFORE UPDATE OR DELETE ON scopeflow.refunds_pending FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_fixed_columns('status', 'provider_refund_id', 'ledger_seq', 'error', 'updated');
DROP TRIGGER IF EXISTS refunds_pending_final ON scopeflow.refunds_pending;
CREATE TRIGGER refunds_pending_final BEFORE UPDATE ON scopeflow.refunds_pending FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_final_status('recorded', 'ledger_seq', 'provider_refund_id');

DROP TRIGGER IF EXISTS esign_records_fixed ON scopeflow.esign_records;
CREATE TRIGGER esign_records_fixed BEFORE UPDATE OR DELETE ON scopeflow.esign_records FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_fixed_columns('status', 'signed_pdf', 'signed_sha256', 'audit_trail', 'signer_masked', 'completed');
DROP TRIGGER IF EXISTS esign_records_final ON scopeflow.esign_records;
CREATE TRIGGER esign_records_final BEFORE UPDATE ON scopeflow.esign_records FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_final_status('signed', 'signed_pdf', 'signed_sha256', 'audit_trail', 'signer_masked', 'completed');

-- Who was invited to countersign, and which rotated links still open a record, never change.
DROP TRIGGER IF EXISTS cosign_invites_fixed ON scopeflow.cosign_invites;
CREATE TRIGGER cosign_invites_fixed BEFORE UPDATE OR DELETE ON scopeflow.cosign_invites FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_fixed_columns();
DROP TRIGGER IF EXISTS version_link_aliases_fixed ON scopeflow.version_link_aliases;
CREATE TRIGGER version_link_aliases_fixed BEFORE UPDATE OR DELETE ON scopeflow.version_link_aliases FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_fixed_columns();

-- Emptying a whole evidence table skipped every row trigger.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['version_cosigns', 'timestamps', 'invoices', 'credit_notes', 'receipt_vouchers', 'tds_credits', 'delivery_acceptances', 'milestone_schedules',
    'payments', 'payment_claims', 'payment_events', 'refunds_pending', 'esign_records', 'cosign_invites', 'version_links', 'version_link_aliases', 'contact_history', 'head_digests', 'audit_events'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON scopeflow.%I', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON scopeflow.%I FOR EACH STATEMENT EXECUTE FUNCTION scopeflow.guard_truncate()', t || '_no_truncate', t);
  END LOOP;
END $$;
