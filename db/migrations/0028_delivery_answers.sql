-- AGR-05: a delivery is recorded by the creator (`delivery`) and answered by the client on their own
-- link: `delivery_accepted` (actor client) or `delivery_objected`. Existing rows are untouched.
ALTER TABLE scopeflow.ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_kind_check;
ALTER TABLE scopeflow.ledger_entries ADD CONSTRAINT ledger_entries_kind_check CHECK (kind IN (
  'change_order', 'settle', 'goodwill', 'revision_round', 'client_input', 'payment', 'payment_received', 'refund',
  'baseline_superseded', 'tds_credit', 'excess_payment', 'delivery_accepted', 'payment_claim_confirmed',
  'period_open', 'usage', 'period_close', 'delivery', 'delivery_objected'));
