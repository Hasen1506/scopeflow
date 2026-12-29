-- AGR-13: a written MSMED term of 0 days (payment on acceptance) is a term of its own (lib/msmed.ts). Widens the
-- check; every row that passed the old one passes this one.
ALTER TABLE scopeflow.invoice_terms DROP CONSTRAINT IF EXISTS invoice_terms_msmed_agreed_days_check;
ALTER TABLE scopeflow.invoice_terms ADD CONSTRAINT invoice_terms_msmed_agreed_days_check CHECK (msmed_agreed_days IS NULL OR msmed_agreed_days BETWEEN 0 AND 45);
