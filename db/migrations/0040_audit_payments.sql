-- Audit of 29 December 2026, payments. Additive and idempotent; nothing that is already stored is refused.

-- MON-PAY-06: the currency a capture really came in. Without it a repair wrote a foreign capture down in the
-- currency of its order. NULL = not known (an older row): the order's currency, as before.
-- MON-PAY-05: a claim being confirmed cannot be rejected meanwhile; `confirming` is when that began.
-- MON-PAY-04: when the provider made the newest event that decided this plan, so an older one that arrives
-- late does not bring an ended subscription back.
ALTER TABLE scopeflow.payments ADD COLUMN IF NOT EXISTS received_currency text;
ALTER TABLE scopeflow.payment_claims ADD COLUMN IF NOT EXISTS confirming text;
ALTER TABLE scopeflow.accounts_plans ADD COLUMN IF NOT EXISTS event_at text;

-- The guards of 0027 name the columns that may change: the same lists, with the new ones.
DROP TRIGGER IF EXISTS payments_fixed ON scopeflow.payments;
DROP TRIGGER IF EXISTS payments_final ON scopeflow.payments;
-- Payments already taken: the currency is in the stored webhook event, when there is one.
UPDATE scopeflow.payments p SET received_currency = upper(e.payload::json #>> '{paid,currency}')
  FROM scopeflow.payment_events e
 WHERE p.status = 'paid' AND p.received_currency IS NULL AND e.provider = p.provider AND e.payload LIKE '{"type":%' AND e.payload LIKE '%' || p.order_id || '%'
   AND e.payload::json #>> '{paid,order_id}' = p.order_id AND e.payload::json #>> '{paid,payment_id}' = p.payment_id AND e.payload::json #>> '{paid,currency}' ~* '^[A-Z]{3}$';
CREATE TRIGGER payments_fixed BEFORE UPDATE OR DELETE ON scopeflow.payments FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_fixed_columns('status', 'payment_id', 'event_id', 'paid_at', 'checked', 'superseded_at', 'received_minor', 'received_currency', 'outcome', 'excess_minor', 'manual_review');
CREATE TRIGGER payments_final BEFORE UPDATE ON scopeflow.payments FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_final_status('paid', 'payment_id', 'event_id', 'paid_at', 'received_minor', 'received_currency');
DROP TRIGGER IF EXISTS payment_claims_fixed ON scopeflow.payment_claims;
CREATE TRIGGER payment_claims_fixed BEFORE UPDATE OR DELETE ON scopeflow.payment_claims FOR EACH ROW
  EXECUTE FUNCTION scopeflow.guard_fixed_columns('status', 'decided_at', 'ledger_seq', 'confirming');
