-- The side record: what either side keeps, asks and answers around an agreement (photos of the first day, a
-- screenshot of what was promised, "240 guests now, can you still do it?"), before or after there is a yes.
--
-- The agreement ledger can only start at an approved version. Most disputes are about what was said or how a
-- room looked before that, so this is a second chain per project. It never touches the first one: its hashes
-- and seals use their own names (lib/side-record.ts, docs/record-format.md), and records already signed verify
-- exactly as before.
CREATE TABLE IF NOT EXISTS scopeflow.side_entries (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES scopeflow.projects(id) ON DELETE CASCADE,
  seq integer NOT NULL CHECK (seq > 0),
  kind text NOT NULL CHECK (kind IN ('kept', 'kept_answer', 'shown', 'file_removed', 'point', 'point_reply')),
  actor text NOT NULL CHECK (actor IN ('owner', 'client')),
  payload text NOT NULL,
  ref text,
  prev_hash text NOT NULL,
  hash text NOT NULL,
  signature text,
  context text,
  created text NOT NULL,
  UNIQUE (project_id, seq),
  UNIQUE (project_id, ref)
);

-- The copies themselves. A copy can be taken away (someone may ask for their picture back); its fingerprint in
-- side_entries stays. `entry_seq` is empty between the upload and the entry that keeps it; what is never kept is
-- deleted by the housekeeping job.
CREATE TABLE IF NOT EXISTS scopeflow.side_files (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES scopeflow.projects(id) ON DELETE CASCADE,
  owner text NOT NULL,
  entry_seq integer,
  name text NOT NULL,
  mime text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size integer NOT NULL CHECK (size > 0),
  copy_sha256 text NOT NULL,
  encrypted boolean NOT NULL,
  data bytea NOT NULL,
  created text NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_side_files_project ON scopeflow.side_files(project_id);
CREATE INDEX IF NOT EXISTS idx_side_files_owner ON scopeflow.side_files(owner);
CREATE INDEX IF NOT EXISTS idx_side_files_loose ON scopeflow.side_files(created) WHERE entry_seq IS NULL;

CREATE OR REPLACE FUNCTION scopeflow.guard_side_entries() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND scopeflow.deletion_allowed() THEN RETURN OLD; END IF;
  -- Only the retention job may change a row, and only to take out the network address (as in the ledger).
  IF TG_OP = 'UPDATE' AND ROW(NEW.id, NEW.project_id, NEW.seq, NEW.kind, NEW.actor, NEW.payload, NEW.ref, NEW.prev_hash, NEW.hash, NEW.signature, NEW.created)
       IS NOT DISTINCT FROM ROW(OLD.id, OLD.project_id, OLD.seq, OLD.kind, OLD.actor, OLD.payload, OLD.ref, OLD.prev_hash, OLD.hash, OLD.signature, OLD.created)
     AND scopeflow.redaction_only(OLD.context, NEW.context) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'scopeflow: the side record is append-only' USING ERRCODE = 'P0001';
END $$;
DROP TRIGGER IF EXISTS side_entries_append_only ON scopeflow.side_entries;
CREATE TRIGGER side_entries_append_only BEFORE UPDATE OR DELETE ON scopeflow.side_entries FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_side_entries();
DROP TRIGGER IF EXISTS side_entries_no_truncate ON scopeflow.side_entries;
CREATE TRIGGER side_entries_no_truncate BEFORE TRUNCATE ON scopeflow.side_entries FOR EACH STATEMENT EXECUTE FUNCTION scopeflow.guard_truncate();
DROP TRIGGER IF EXISTS side_entries_tombstone_guard ON scopeflow.side_entries;
CREATE TRIGGER side_entries_tombstone_guard BEFORE INSERT ON scopeflow.side_entries FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_tombstone_child();

-- A stored copy is never exchanged for another one; it is attached to its entry once, or removed.
CREATE OR REPLACE FUNCTION scopeflow.guard_side_files() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id, NEW.project_id, NEW.owner, NEW.name, NEW.mime, NEW.size, NEW.copy_sha256, NEW.encrypted, NEW.data, NEW.created)
       IS DISTINCT FROM ROW(OLD.id, OLD.project_id, OLD.owner, OLD.name, OLD.mime, OLD.size, OLD.copy_sha256, OLD.encrypted, OLD.data, OLD.created)
     OR OLD.entry_seq IS NOT NULL THEN
    RAISE EXCEPTION 'scopeflow: a kept file cannot be changed' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS side_files_fixed ON scopeflow.side_files;
CREATE TRIGGER side_files_fixed BEFORE UPDATE ON scopeflow.side_files FOR EACH ROW EXECUTE FUNCTION scopeflow.guard_side_files();

-- A project the other side has answered on is no longer only the owner's draft: the same rule as a decision.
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
  PERFORM set_config('scopeflow.account_delete', 'off', true);
  DELETE FROM versions WHERE project_id = target AND status = 'pending';
  DELETE FROM projects WHERE id = target AND owner = want_owner AND NOT legal_hold AND NOT EXISTS (SELECT 1 FROM versions WHERE project_id = target);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN DELETE FROM review_views WHERE project_id = target; END IF;
  PERFORM set_config('scopeflow.allow_delete', 'off', true);
  RETURN n > 0;
END $$;
REVOKE ALL ON FUNCTION scopeflow.ws08_delete_draft(text, text) FROM PUBLIC;

-- A vendor on an event can point at the agreement made with them; whether they agreed is then read from that
-- agreement instead of from a box the family ticks.
ALTER TABLE scopeflow.event_vendors ADD COLUMN IF NOT EXISTS project_id text REFERENCES scopeflow.projects(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scopeflow_app') THEN
    GRANT SELECT, INSERT, UPDATE ON scopeflow.side_entries TO scopeflow_app;
    REVOKE DELETE, TRUNCATE ON scopeflow.side_entries FROM scopeflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON scopeflow.side_files TO scopeflow_app;
    GRANT EXECUTE ON FUNCTION scopeflow.ws08_delete_draft(text, text) TO scopeflow_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'scopeflow: could not grant side record privileges to scopeflow_app';
END $$;
REVOKE ALL ON scopeflow.side_entries, scopeflow.side_files FROM PUBLIC;
