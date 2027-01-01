-- Audit follow-ups (Dec 30, 2026): do not edit already-applied migrations 0037 or 0040.
-- 1. delete_project_tombstone: take the project advisory lock first, refuse closed/tombstoned projects,
--    and refuse deleting projects with payment orders or issued invoices.
-- 2. ws08_close_account: take per-project advisory locks in sorted id order (after the owner lock),
--    preserve pending versions referenced by payment orders, and keep disconnected payment accounts
--    while unpaid created orders are within the 30-day window (matching housekeeping.ts).

CREATE OR REPLACE FUNCTION scopeflow.delete_project_tombstone(target text, want_owner text, actor text DEFAULT 'app')
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, scopeflow AS $$
DECLARE
  p record;
  result text;
  removed integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('scopeflow:project:' || target, 0));
  SELECT id, owner, legal_hold, owner_deleted INTO p FROM scopeflow.projects WHERE id = target FOR UPDATE;
  IF NOT FOUND OR p.owner IS DISTINCT FROM want_owner OR p.owner_deleted IS NOT NULL THEN
    result := 'not_found';
  ELSIF p.legal_hold THEN
    result := 'refused_legal_hold';
  ELSIF EXISTS (SELECT 1 FROM scopeflow.versions WHERE project_id = target AND status <> 'pending') THEN
    result := 'refused_decided';
  ELSIF EXISTS (SELECT 1 FROM scopeflow.ledger_entries WHERE project_id = target)
     OR EXISTS (SELECT 1 FROM scopeflow.side_entries s WHERE s.project_id = target AND s.actor = 'client')
     OR EXISTS (SELECT 1 FROM scopeflow.payments WHERE project_id = target)
     OR EXISTS (SELECT 1 FROM scopeflow.invoices WHERE project_id = target) THEN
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

CREATE OR REPLACE FUNCTION scopeflow.ws08_close_account(want_owner text, at_time text, keep_until text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, scopeflow AS $$
DECLARE kept integer := 0; t text; pid text; empty text[]; answered text[];
BEGIN
  IF coalesce(want_owner, '') = '' OR at_time IS NULL OR keep_until IS NULL THEN
    RAISE EXCEPTION 'scopeflow: close_account needs an owner and dates' USING ERRCODE = 'P0001';
  END IF;
  -- Consistent lock order: owner lock first, then each owned project lock sorted by id.
  PERFORM pg_advisory_xact_lock(hashtextextended('scopeflow:owner:' || want_owner, 0));
  FOR pid IN SELECT id FROM projects WHERE owner = want_owner AND owner_deleted IS NULL ORDER BY id LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('scopeflow:project:' || pid, 0));
  END LOOP;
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
  -- Unsent and undecided versions are the owner's drafts: deleted. Decided versions and versions referenced by payment orders stay.
  DELETE FROM versions WHERE status = 'pending' AND project_id IN (SELECT id FROM projects WHERE owner = want_owner AND owner_deleted IS NULL)
     AND NOT (project_id = ANY (answered) AND EXISTS (SELECT 1 FROM review_views r WHERE r.project_id = versions.project_id AND r.version = versions.version))
     AND NOT EXISTS (SELECT 1 FROM payments x WHERE x.project_id = versions.project_id AND x.version = versions.version);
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
  -- A client may be paying at this moment. The account their money goes to is switched off, and stays while
  -- an unpaid order within 30 days could still settle; lib/jobs/housekeeping.ts deletes it afterwards.
  UPDATE payment_accounts a SET status = 'disconnected', disconnected_at = at_time, updated = at_time
   WHERE a.owner = want_owner AND EXISTS (SELECT 1 FROM payments x WHERE x.account_id = a.id AND x.status = 'created' AND x.created::timestamptz > at_time::timestamptz - interval '30 days');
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

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scopeflow_app') THEN
    GRANT EXECUTE ON FUNCTION scopeflow.ws08_close_account(text, text, text) TO scopeflow_app;
    GRANT EXECUTE ON FUNCTION scopeflow.delete_project_tombstone(text, text, text) TO scopeflow_app;
  END IF;
END $$;
