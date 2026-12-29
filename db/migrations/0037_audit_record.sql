-- Audit of 29 December 2026: the signed record, closing an account, and the guards on evidence tables.
-- Additive and idempotent. No stored row is changed, and no guard checks rows that are already there.

-- ---------------------------------------------------------------------------------------------
-- VER-01: a change of the client's contact is the owner's own act and never stops a draft from being deleted
-- (its guard only lets an account deletion through, which is what this part of the function now says it is).
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION scopeflow.ws08_delete_draft(target text, want_owner text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, scopeflow AS $$
DECLARE n integer := 0; t text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('scopeflow:project:' || target, 0));
  PERFORM 1 FROM versions WHERE project_id = target AND project_id IN (SELECT id FROM projects WHERE owner = want_owner) FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM projects WHERE id = target AND owner = want_owner AND NOT legal_hold AND owner_deleted IS NULL)
     OR EXISTS (SELECT 1 FROM versions WHERE project_id = target AND status <> 'pending')
     OR EXISTS (SELECT 1 FROM ledger_entries WHERE project_id = target)
     OR EXISTS (SELECT 1 FROM side_entries WHERE project_id = target AND actor = 'client') THEN
    RETURN false;
  END IF;
  PERFORM set_config('scopeflow.allow_delete', 'on', true);
  DELETE FROM rate_limits WHERE id IN (SELECT 'review:' || v.id FROM versions v WHERE v.project_id = target);
  DELETE FROM inbound_messages WHERE project_id = target;
  FOREACH t IN ARRAY ARRAY['milestone_schedules', 'invoice_terms', 'delivery_acceptances', 'capture_drafts'] LOOP
    PERFORM scopeflow.ws08_delete_optional(t, 'project_id', target);
  END LOOP;
  -- An owner's own photos and questions go with their draft, and so do the dates an outside clock put on them.
  DELETE FROM side_entries WHERE project_id = target;
  PERFORM set_config('scopeflow.account_delete', 'on', true);
  DELETE FROM timestamps WHERE project_id = target;
  DELETE FROM contact_history WHERE project_id = target;
  PERFORM set_config('scopeflow.account_delete', 'off', true);
  DELETE FROM versions WHERE project_id = target AND status = 'pending';
  DELETE FROM projects WHERE id = target AND owner = want_owner AND NOT legal_hold AND NOT EXISTS (SELECT 1 FROM versions WHERE project_id = target);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN DELETE FROM review_views WHERE project_id = target; END IF;
  PERFORM set_config('scopeflow.allow_delete', 'off', true);
  RETURN n > 0;
END $$;
REVOKE ALL ON FUNCTION scopeflow.ws08_delete_draft(text, text) FROM PUBLIC;

-- REC-03, VER-01: the same two rules for the audited deletion of one project ('refused_ledger' covers both chains).
CREATE OR REPLACE FUNCTION scopeflow.delete_project_tombstone(target text, want_owner text, actor text DEFAULT 'app')
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, scopeflow AS $$
DECLARE
  p record;
  result text;
  removed integer := 0;
BEGIN
  SELECT id, owner, legal_hold INTO p FROM scopeflow.projects WHERE id = target FOR UPDATE;
  IF NOT FOUND OR p.owner IS DISTINCT FROM want_owner THEN
    result := 'not_found';
  ELSIF p.legal_hold THEN
    result := 'refused_legal_hold';
  ELSIF EXISTS (SELECT 1 FROM scopeflow.versions WHERE project_id = target AND status <> 'pending') THEN
    result := 'refused_decided';
  ELSIF EXISTS (SELECT 1 FROM scopeflow.ledger_entries WHERE project_id = target) OR EXISTS (SELECT 1 FROM scopeflow.side_entries s WHERE s.project_id = target AND s.actor = 'client') THEN
    result := 'refused_ledger';
  ELSE
    PERFORM set_config('scopeflow.allow_delete', 'on', true);
    DELETE FROM scopeflow.rate_limits WHERE id IN (SELECT 'review:' || v.id FROM scopeflow.versions v WHERE v.project_id = target);
    DELETE FROM scopeflow.inbound_messages WHERE project_id = target;
    DELETE FROM scopeflow.versions WHERE project_id = target AND status = 'pending';
    GET DIAGNOSTICS removed = ROW_COUNT;
    DELETE FROM scopeflow.review_views WHERE project_id = target;
    PERFORM set_config('scopeflow.account_delete', 'on', true);
    DELETE FROM scopeflow.timestamps WHERE project_id = target;
    DELETE FROM scopeflow.contact_history WHERE project_id = target;
    PERFORM set_config('scopeflow.account_delete', 'off', true);
    DELETE FROM scopeflow.projects WHERE id = target;
    PERFORM set_config('scopeflow.allow_delete', 'off', true);
    result := 'deleted';
  END IF;
  INSERT INTO scopeflow.deletion_audit (id, project_id, owner, actor, db_role, outcome, versions_deleted)
  VALUES (md5(random()::text || clock_timestamp()::text), target, CASE WHEN result = 'not_found' THEN NULL ELSE p.owner END, left(coalesce(actor, 'app'), 120), session_user, result, removed);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION scopeflow.delete_project_tombstone(text, text, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------------------------
-- REC-03, SEC-02, VER-01, MON-PAY-02: closing an account keeps what the client put on the record, lets a payment
-- already begun be recognised, and leaves nothing of the owner's behind.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION scopeflow.ws08_close_account(want_owner text, at_time text, keep_until text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, scopeflow AS $$
DECLARE kept integer := 0; t text; pid text; empty text[]; answered text[];
BEGIN
  IF coalesce(want_owner, '') = '' OR at_time IS NULL OR keep_until IS NULL THEN
    RAISE EXCEPTION 'scopeflow: close_account needs an owner and dates' USING ERRCODE = 'P0001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('scopeflow:owner:' || want_owner, 0));
  IF EXISTS (SELECT 1 FROM projects WHERE owner = want_owner AND legal_hold) THEN
    RAISE EXCEPTION 'scopeflow: a project on legal hold blocks account deletion' USING ERRCODE = 'P0001';
  END IF;
  PERFORM set_config('scopeflow.allow_delete', 'on', true);
  PERFORM set_config('scopeflow.tombstone', 'on', true);

  -- Projects without client evidence go entirely: no decision, ledger entry or invoice, no payment that was even
  -- begun (its money can still arrive), and nothing the client kept, asked or answered.
  SELECT coalesce(array_agg(p.id), ARRAY[]::text[]) INTO empty FROM projects p
   WHERE p.owner = want_owner AND p.owner_deleted IS NULL
     AND NOT EXISTS (SELECT 1 FROM versions x WHERE x.project_id = p.id AND x.status <> 'pending')
     AND NOT EXISTS (SELECT 1 FROM ledger_entries x WHERE x.project_id = p.id)
     AND NOT EXISTS (SELECT 1 FROM invoices x WHERE x.project_id = p.id)
     AND NOT EXISTS (SELECT 1 FROM side_entries x WHERE x.project_id = p.id AND x.actor = 'client')
     AND NOT EXISTS (SELECT 1 FROM payments x WHERE x.project_id = p.id);
  -- Undecided, but the client wrote on it: their only way to it is the link of the version they opened.
  SELECT coalesce(array_agg(p.id), ARRAY[]::text[]) INTO answered FROM projects p
   WHERE p.owner = want_owner AND p.owner_deleted IS NULL
     AND NOT EXISTS (SELECT 1 FROM versions x WHERE x.project_id = p.id AND x.status <> 'pending')
     AND EXISTS (SELECT 1 FROM side_entries x WHERE x.project_id = p.id AND x.actor = 'client');

  DELETE FROM rate_limits WHERE id IN ('owner:' || want_owner, 'key:' || want_owner, 'draft:' || want_owner)
     OR id IN (SELECT 'review:' || v.id FROM versions v JOIN projects p ON p.id = v.project_id WHERE p.owner = want_owner AND v.status = 'pending');
  -- What the codes proved is in each decision; the rows hold the client's address or number itself.
  DELETE FROM review_otps WHERE version_id IN (SELECT v.id FROM versions v JOIN projects p ON p.id = v.project_id WHERE p.owner = want_owner);
  -- Unsent and undecided versions are the owner's drafts: deleted. Decided versions stay.
  DELETE FROM versions WHERE status = 'pending' AND project_id IN (SELECT id FROM projects WHERE owner = want_owner AND owner_deleted IS NULL)
     AND NOT (project_id = ANY (answered) AND EXISTS (SELECT 1 FROM review_views r WHERE r.project_id = versions.project_id AND r.version = versions.version));
  FOREACH t IN ARRAY ARRAY['inbound_messages', 'inbound_quarantine', 'inbound_allow'] LOOP
    EXECUTE format('DELETE FROM scopeflow.%I WHERE project_id IN (SELECT id FROM scopeflow.projects WHERE owner = $1)', t) USING want_owner;
  END LOOP;

  FOREACH pid IN ARRAY empty LOOP
    DELETE FROM review_views WHERE project_id = pid;
    FOREACH t IN ARRAY ARRAY['milestone_schedules', 'invoice_terms', 'delivery_acceptances', 'capture_drafts'] LOOP
      PERFORM scopeflow.ws08_delete_optional(t, 'project_id', pid);
    END LOOP;
    PERFORM set_config('scopeflow.account_delete', 'on', true);
    DELETE FROM timestamps WHERE project_id = pid;
    DELETE FROM contact_history WHERE project_id = pid;
    PERFORM set_config('scopeflow.account_delete', 'off', true);
    DELETE FROM projects WHERE id = pid AND owner = want_owner AND NOT EXISTS (SELECT 1 FROM versions x WHERE x.project_id = pid);
  END LOOP;

  -- Everything left has client evidence: tombstoned, read-only (0022 triggers) until keep_until.
  UPDATE projects SET owner_deleted = at_time, retain_until = keep_until, archived = coalesce(archived, at_time), inbound_token = NULL
   WHERE owner = want_owner AND owner_deleted IS NULL;

  -- The owner's own data. Countersign/timestamp/invoice rows of kept projects are untouched.
  PERFORM set_config('scopeflow.account_delete', 'on', true);
  DELETE FROM api_keys WHERE owner = want_owner;
  DELETE FROM template_revisions WHERE template_id IN (SELECT id FROM templates WHERE owner = want_owner);
  DELETE FROM templates WHERE owner = want_owner;
  DELETE FROM drafts WHERE owner = want_owner;
  DELETE FROM account_settings WHERE owner = want_owner;
  DELETE FROM business_profiles WHERE owner = want_owner;
  DELETE FROM oauth_codes WHERE owner = want_owner;
  DELETE FROM oauth_tokens WHERE owner = want_owner;
  DELETE FROM oauth_grants WHERE owner = want_owner;
  DELETE FROM otp_spend WHERE owner = want_owner;
  DELETE FROM accounts_plans WHERE owner = want_owner;
  DELETE FROM audit_events WHERE owner = want_owner;
  -- Other workstreams' owner-level tables (WS-03 MSME profile, WS-04 payment accounts and OAuth
  -- states, WS-05 rate card, WS-06 contacts, outboxes, WhatsApp links and capture drafts).
  FOREACH t IN ARRAY ARRAY['msme_profiles', 'payment_oauth_states', 'rate_cards', 'owner_contacts',
                           'mail_outbox', 'wa_outbox', 'wa_pending', 'wa_link_codes', 'wa_links', 'capture_drafts',
                           'analytics_events', 'analytics_opt_out'] LOOP
    PERFORM scopeflow.ws08_delete_optional(t, 'owner', want_owner);
  END LOOP;
  -- A client may be paying at this moment. The account their money goes to is switched off, and stays only so that
  -- the provider's message about it can still be checked; lib/jobs/housekeeping.ts deletes it a week later.
  UPDATE payment_accounts a SET status = 'disconnected', disconnected_at = at_time, updated = at_time
   WHERE a.owner = want_owner AND EXISTS (SELECT 1 FROM payments x WHERE x.account_id = a.id AND x.status = 'created' AND x.created::timestamptz > at_time::timestamptz - interval '2 days');
  DELETE FROM payment_accounts WHERE owner = want_owner AND disconnected_at IS DISTINCT FROM at_time;
  PERFORM set_config('scopeflow.account_delete', 'off', true);

  SELECT count(*) INTO kept FROM projects WHERE owner = want_owner AND owner_deleted IS NOT NULL;
  INSERT INTO owner_tombstones (owner, deleted, retain_until, projects_kept, login_deleted)
  VALUES (want_owner, at_time, keep_until, kept, false)
  ON CONFLICT (owner) DO UPDATE SET deleted = excluded.deleted, retain_until = greatest(owner_tombstones.retain_until, excluded.retain_until),
    projects_kept = excluded.projects_kept, login_deleted = false;
  PERFORM set_config('scopeflow.allow_delete', 'off', true);
  PERFORM set_config('scopeflow.tombstone', 'off', true);
  RETURN kept;
END $$;
REVOKE ALL ON FUNCTION scopeflow.ws08_close_account(text, text, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------------------------
-- REC-13: a kept file goes only with the entry that says it was taken away, or with the whole account. What was
-- uploaded and never kept is still cleared by the housekeeping job.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION scopeflow.guard_side_files_gone() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.entry_seq IS NULL OR scopeflow.deletion_allowed()
     OR EXISTS (SELECT 1 FROM scopeflow.side_entries e WHERE e.project_id = OLD.project_id AND e.kind = 'file_removed' AND e.payload::jsonb ->> 'file_id' = OLD.id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'scopeflow: a kept file is removed only with an entry that says so' USING ERRCODE = 'P0001';
END $$;
DROP TRIGGER IF EXISTS side_files_kept ON scopeflow.side_files;
CREATE TRIGGER side_files_kept BEFORE DELETE ON scopeflow.side_files FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_side_files_gone();

-- REC-13: the record of a closed account is read-only in every table that belongs to it. Only new rows are refused:
-- a provider may still report the end of a refund or an eSign that was under way. Not `timestamps`: one is asked for
-- after the decision was answered, so it may arrive just after closing, and only an outside authority can make one.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['credit_notes', 'receipt_vouchers', 'tds_credits', 'delivery_acceptances', 'payment_claims', 'refunds_pending', 'esign_records',
    'version_links', 'version_link_aliases', 'contact_history', 'side_files'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON scopeflow.%I', t || '_tombstone_guard', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON scopeflow.%I FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_tombstone_child()', t || '_tombstone_guard', t);
  END LOOP;
END $$;
-- These two are written on first need, also when the client only opens the page (ON CONFLICT DO NOTHING). For a
-- closed account the row is left out without an error, so the page still opens.
CREATE OR REPLACE FUNCTION scopeflow.skip_tombstone_child() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF scopeflow.tombstoned(NEW.project_id) AND coalesce(current_setting('scopeflow.tombstone', true), '') <> 'on' THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cosign_invites_tombstone_guard ON scopeflow.cosign_invites;
CREATE TRIGGER cosign_invites_tombstone_guard BEFORE INSERT ON scopeflow.cosign_invites FOR EACH ROW EXECUTE FUNCTION scopeflow.skip_tombstone_child();
DROP TRIGGER IF EXISTS milestone_schedules_tombstone_guard ON scopeflow.milestone_schedules;
CREATE TRIGGER milestone_schedules_tombstone_guard BEFORE INSERT ON scopeflow.milestone_schedules FOR EACH ROW EXECUTE FUNCTION scopeflow.skip_tombstone_child();

-- VER-05: ContractLock's own invoices never change, and a replaced subscription only learns when it was cancelled.
-- An event may be taken back (the app does so when handling it failed, so that the provider's retry counts) but not edited.
DROP TRIGGER IF EXISTS billing_invoices_fixed ON scopeflow.billing_invoices;
CREATE TRIGGER billing_invoices_fixed BEFORE UPDATE OR DELETE ON scopeflow.billing_invoices FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_fixed_columns();
DROP TRIGGER IF EXISTS billing_superseded_fixed ON scopeflow.billing_superseded;
CREATE TRIGGER billing_superseded_fixed BEFORE UPDATE OR DELETE ON scopeflow.billing_superseded FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_fixed_columns('cancelled_at');
DROP TRIGGER IF EXISTS billing_events_fixed ON scopeflow.billing_events;
CREATE TRIGGER billing_events_fixed BEFORE UPDATE ON scopeflow.billing_events FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_fixed_columns();
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['side_files', 'billing_events', 'billing_invoices', 'billing_superseded'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON scopeflow.%I', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON scopeflow.%I FOR EACH STATEMENT EXECUTE FUNCTION scopeflow.guard_truncate()', t || '_no_truncate', t);
  END LOOP;
END $$;

-- REC-21: legal hold means nothing is redacted, whoever asks. The jobs already leave such projects out.
CREATE OR REPLACE FUNCTION scopeflow.guard_hold_redaction() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE o jsonb := to_jsonb(OLD) -> TG_ARGV[0];
BEGIN
  IF jsonb_typeof(o) <> 'null' AND to_jsonb(NEW) -> TG_ARGV[0] IS DISTINCT FROM o AND EXISTS (SELECT 1 FROM scopeflow.projects WHERE id = OLD.project_id AND legal_hold) THEN
    RAISE EXCEPTION 'scopeflow: this project is on legal hold; nothing on it is redacted' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS versions_hold_guard ON scopeflow.versions;
CREATE TRIGGER versions_hold_guard BEFORE UPDATE ON scopeflow.versions FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_hold_redaction('decision_context');
DROP TRIGGER IF EXISTS ledger_hold_guard ON scopeflow.ledger_entries;
CREATE TRIGGER ledger_hold_guard BEFORE UPDATE ON scopeflow.ledger_entries FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_hold_redaction('context');
DROP TRIGGER IF EXISTS side_entries_hold_guard ON scopeflow.side_entries;
CREATE TRIGGER side_entries_hold_guard BEFORE UPDATE ON scopeflow.side_entries FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_hold_redaction('context');

-- REC-21: a late timestamp changes the timestamp and nothing else about a published list.
CREATE OR REPLACE FUNCTION scopeflow.guard_head_digests() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.tsa_token IS NULL AND (to_jsonb(NEW) - ARRAY['tsa', 'tsa_token', 'tsa_gen_time']) = (to_jsonb(OLD) - ARRAY['tsa', 'tsa_token', 'tsa_gen_time']) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'scopeflow: a published head digest is immutable' USING ERRCODE = 'P0001';
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scopeflow_app') THEN
    GRANT EXECUTE ON FUNCTION scopeflow.ws08_delete_draft(text, text) TO scopeflow_app;
    GRANT EXECUTE ON FUNCTION scopeflow.ws08_close_account(text, text, text) TO scopeflow_app;
    GRANT EXECUTE ON FUNCTION scopeflow.delete_project_tombstone(text, text, text) TO scopeflow_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'scopeflow: could not grant the functions of 0037 to scopeflow_app';
END $$;
