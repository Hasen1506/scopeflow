-- The client asks for something more on their own link (`change_request`), and the creator answers with a
-- change order that names it, or with `request_answer` (included, or not agreed). Existing rows are untouched.
ALTER TABLE scopeflow.ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_kind_check;
ALTER TABLE scopeflow.ledger_entries ADD CONSTRAINT ledger_entries_kind_check CHECK (kind IN (
  'change_order', 'settle', 'goodwill', 'revision_round', 'client_input', 'payment', 'payment_received', 'refund',
  'baseline_superseded', 'tds_credit', 'excess_payment', 'delivery_accepted', 'payment_claim_confirmed',
  'period_open', 'usage', 'period_close', 'delivery', 'delivery_objected', 'change_request', 'request_answer'));
