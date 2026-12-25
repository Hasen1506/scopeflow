-- One sign-in system (SEC-01): Firebase proves who the person is once, then the app keeps its own
-- session here. The browser only holds a random secret in an HttpOnly cookie; this table keeps its
-- SHA-256, so a database leak cannot be replayed. Deleting the row signs that device out at once.
CREATE TABLE IF NOT EXISTS scopeflow.web_sessions (
  hash text PRIMARY KEY,
  owner text NOT NULL,
  email text NOT NULL,
  email_verified boolean NOT NULL DEFAULT false,
  display_name text NOT NULL DEFAULT '',
  created text NOT NULL,
  expires text NOT NULL
);
CREATE INDEX IF NOT EXISTS web_sessions_owner ON scopeflow.web_sessions (owner);
CREATE INDEX IF NOT EXISTS web_sessions_expires ON scopeflow.web_sessions (expires);

-- The event hub and the AI advisor shipped without a migration (K7): on a database built by
-- `npm run db:migrate` every /api/events call failed. Column names match the tables that
-- drizzle-kit push created on Cloud SQL, so IF NOT EXISTS leaves an existing deployment alone.
CREATE TABLE IF NOT EXISTS scopeflow.users (
  id serial PRIMARY KEY,
  uid text NOT NULL UNIQUE,
  email text NOT NULL,
  display_name text,
  phone text,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS scopeflow.event_collections (
  id text PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES scopeflow.users (uid) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'marriage',
  title text NOT NULL,
  jurisdiction text NOT NULL DEFAULT 'IN-KA',
  currency text NOT NULL DEFAULT 'INR',
  start_date text DEFAULT '',
  end_date text DEFAULT '',
  city text DEFAULT '',
  primary_contact_name text DEFAULT '',
  primary_contact_phone text DEFAULT '',
  notes text DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_collections_owner ON scopeflow.event_collections (owner_uid, updated_at DESC);
CREATE TABLE IF NOT EXISTS scopeflow.sub_events (
  id text PRIMARY KEY,
  collection_id text NOT NULL REFERENCES scopeflow.event_collections (id) ON DELETE CASCADE,
  owner_uid text NOT NULL REFERENCES scopeflow.users (uid) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  title text NOT NULL,
  event_date text DEFAULT '',
  time_slot text DEFAULT '',
  venue_name text DEFAULT '',
  venue_address text DEFAULT '',
  guest_count integer NOT NULL DEFAULT 0,
  coordinator_name text DEFAULT '',
  coordinator_phone text DEFAULT '',
  status text NOT NULL DEFAULT 'planning',
  notes text DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_events_collection ON scopeflow.sub_events (collection_id);
CREATE TABLE IF NOT EXISTS scopeflow.event_vendors (
  id text PRIMARY KEY,
  collection_id text NOT NULL REFERENCES scopeflow.event_collections (id) ON DELETE CASCADE,
  sub_event_id text REFERENCES scopeflow.sub_events (id) ON DELETE SET NULL,
  owner_uid text NOT NULL REFERENCES scopeflow.users (uid) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'catering',
  vendor_name text NOT NULL,
  contact_person text DEFAULT '',
  contact_phone text DEFAULT '',
  contact_email text DEFAULT '',
  whatsapp_number text DEFAULT '',
  agreed_fee integer NOT NULL DEFAULT 0,
  advance_paid integer NOT NULL DEFAULT 0,
  payment_due_date text DEFAULT '',
  utr_reference text DEFAULT '',
  agreement_status text NOT NULL DEFAULT 'draft',
  clause_summary text DEFAULT '',
  deliverables text DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_vendors_collection ON scopeflow.event_vendors (collection_id);
CREATE TABLE IF NOT EXISTS scopeflow.advisor_messages (
  id serial PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES scopeflow.users (uid) ON DELETE CASCADE,
  collection_id text,
  persona text NOT NULL DEFAULT 'wedding-planner',
  role text NOT NULL,
  content text NOT NULL,
  model text,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS advisor_messages_owner ON scopeflow.advisor_messages (owner_uid, id DESC);
