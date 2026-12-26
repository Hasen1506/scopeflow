-- MON-01: buying another plan left the previous subscription running at the provider, so the account
-- was charged twice, and a later charge on the old one moved the account back to the old plan.
-- One row per replaced subscription: its events no longer change the plan, and `cancelled_at` stays
-- NULL until the provider confirmed the cancellation (retried on each event and by the daily job).
CREATE TABLE IF NOT EXISTS scopeflow.billing_superseded (
  provider text NOT NULL,
  subscription text NOT NULL,
  owner text NOT NULL,
  replaced_by text NOT NULL,
  superseded_at text NOT NULL,
  cancelled_at text,
  PRIMARY KEY (provider, subscription)
);
CREATE INDEX IF NOT EXISTS idx_billing_superseded_open ON scopeflow.billing_superseded (owner) WHERE cancelled_at IS NULL;
