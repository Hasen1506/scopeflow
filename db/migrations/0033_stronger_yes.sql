-- A one-time code confirms the client's answer from the moment their email is saved. `otp_chosen` is true
-- once the owner decided this themselves, so saving an address later never turns their choice around.
-- Projects that already exist keep what they have: the setting they show today is taken as chosen.
ALTER TABLE scopeflow.projects ADD COLUMN IF NOT EXISTS otp_chosen boolean NOT NULL DEFAULT true;
ALTER TABLE scopeflow.projects ALTER COLUMN otp_chosen SET DEFAULT false;

-- When the sender is the one who pays, the person paid says on their own link whether a recorded payment
-- arrived (`payment_answer`). Existing rows are untouched.
ALTER TABLE scopeflow.ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_kind_check;
ALTER TABLE scopeflow.ledger_entries ADD CONSTRAINT ledger_entries_kind_check CHECK (kind IN (
  'change_order', 'settle', 'goodwill', 'revision_round', 'client_input', 'payment', 'payment_received', 'refund',
  'baseline_superseded', 'tds_credit', 'excess_payment', 'delivery_accepted', 'payment_claim_confirmed',
  'period_open', 'usage', 'period_close', 'delivery', 'delivery_objected', 'change_request', 'request_answer',
  'payment_answer'));
