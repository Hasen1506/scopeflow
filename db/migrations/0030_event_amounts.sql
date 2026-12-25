-- MON-04: vendor fees and advances were whole numbers, so 12,500.50 was stored as 12,501 (or 12,500).
-- Every existing value keeps its meaning; new ones keep their paise or cents.
ALTER TABLE scopeflow.event_vendors
  ALTER COLUMN agreed_fee TYPE numeric(14,2) USING agreed_fee::numeric(14,2),
  ALTER COLUMN advance_paid TYPE numeric(14,2) USING advance_paid::numeric(14,2);
