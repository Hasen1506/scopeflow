-- JOB-07: a queued client notice counts its tries and says when the next one is due. next_attempt is
-- also the lease of whoever is sending it: a sender that dies leaves the notice due again.
ALTER TABLE scopeflow.notify_events ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE scopeflow.notify_events ADD COLUMN IF NOT EXISTS next_attempt text;

-- JOB-13: a WhatsApp message is only "seen" for good once it was answered. The rows already here were.
ALTER TABLE scopeflow.wa_seen ADD COLUMN IF NOT EXISTS done boolean NOT NULL DEFAULT true;
