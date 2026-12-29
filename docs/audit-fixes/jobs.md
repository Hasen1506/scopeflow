# Audit of Dec 29: background jobs, mail, cron, reminders and messaging webhooks

Proof names are tests. "Suite" is `tests/ws-audit-dec29-jobs.mjs` (database, with a provider double), "pure" is `tests/property/audit-dec29-jobs.test.mjs`. Run against the old code, 22 of the 24 suite tests and all 12 pure tests fail; the other two suite tests guard behaviour that already worked.

| ID | What | Verdict | Proof |
|---|---|---|---|
| JOB-01 | Expected TDS was read as rupees though invoices store paise, so unpaid invoices got a "thank you for paying" certificate email instead of a payment reminder | Fixed | pure and suite, "JOB-01: ..." |
| JOB-02a | The Render reminders service lacked the secret for unsubscribe links | Fixed (signing secret and the optional unsubscribe secret, both from the web service; the optional one is now also listed on the web service) | `tests/ws-10-render-yaml.test.mjs` "JOB-02: ..." |
| JOB-02b | The job reported success while sending nothing | Fixed (a missing secret fails the run at once; any failed email makes the script exit 1 and the run count as failed) | suite "JOB-02: ..." (two tests) |
| JOB-03a | Credit notes ignored | Fixed (reminders now read `clientInvoices()`, the numbers on the client's own page) | suite "JOB-03: credit notes and receipt vouchers count ..." |
| JOB-03b | Receipt vouchers (advances) ignored | Fixed | same test |
| JOB-03c | Invoices of a replaced version, or beside a newer draft, never chased | Fixed (the agreement in force counts) | suite "JOB-03: a newer version changes nothing ..." |
| JOB-03d | Payments recorded under another version ignored | Fixed | same test |
| JOB-03e | Reminders sent for owners who never confirmed their own address | Fixed (held back, not a failure) | suite "JOB-03: an owner who has not confirmed ..." |
| JOB-03f | The owner's daily email limit ignored | Fixed (held back, not a failure) | same test |
| JOB-04 | Nobody took an outbox row before sending it, so two senders sent it twice | Fixed (one UPDATE takes the row for five minutes and counts the try; a dead sender's row is due again) | suite "JOB-04: ..." (two tests) |
| JOB-05 | One passing failure blocked that reminder for ever | Fixed (the outbox retries it five times; a refused one is tried six times, then again after a week; reminders already stuck this way go out again) | suite "JOB-05: ..." (two tests) |
| JOB-06 | Two countersigners with the same role: the second got no invitation | Fixed | suite "JOB-06: ..." |
| JOB-07a | Queued notices were marked done before delivery, so a crash lost them | Fixed (migration 0042: tries and next try; six tries) | suite "JOB-07: a queued notice survives ..." |
| JOB-07b | Notices held back by a sending limit or a failure were never tried again | Fixed (hourly for three days after a limit; the usual delays after a failure) | same test, and pure "JOB-07: ..." |
| JOB-07c | No time limit for a run | Fixed (nothing new starts after 20 seconds, for notices and for mail retries) | suite "JOB-07: a run starts nothing new ..." |
| JOB-08a | An error while writing a notice stopped the whole run | Fixed | suite "JOB-08: ..." |
| JOB-08b | Damaged headers on one outbox row stopped the whole run | Fixed (the row uses up its own tries) | same test |
| JOB-09 | Duplicate of MON-PAY-10 | Handled in the payments area | |
| JOB-10 | "Too many requests" (429) treated as a final refusal, for mail and WhatsApp | Fixed | pure "JOB-10: ..." |
| JOB-11 | Reminders pressed at the same moment passed the limit of three | Fixed (one reminder, one key, shared by the button and the daily job; counted once). Within one minute only the count went wrong; across a minute a second email could also go out | `tests/ws-06-messaging.mjs`, block "JOB-11" |
| JOB-12a | A bounce was marked processed before the address was on the list | Fixed | suite "JOB-12: ..." |
| JOB-12b | Only the first 50 addresses of a report counted | Fixed | same test |
| JOB-12c | Postmark reports without an id were taken for repeats | Fixed | suite and pure "JOB-12: ..." |
| JOB-12d | Amazon SES reports are checked by a token in the address only, not by Amazon's signature | Left open: owner's choice. It is documented (S11), and the worst a leaked token allows is blocking mail to an address. Recommended now: set `SCOPEFLOW_SES_WEBHOOK_TOKEN` and `SCOPEFLOW_SES_SNS_TOPIC_ARN`. Checking the signature means the server downloads Amazon's certificate; worth adding if SES becomes the main provider | |
| JOB-12e | Without its own token, SES accepts the Postmark secret | Left open: owner's choice. It is a documented bridge for subscriptions already set up; removing it would silently stop their bounce reports. Recommended: set the SES token, then remove the bridge | |
| JOB-13a | A malformed WhatsApp delivery crashed the webhook | Fixed | pure "JOB-13: ..." |
| JOB-13b | A message was marked seen before it was answered, so a passing fault lost it, and held up the others in the delivery | Fixed (migration 0042: taken, then done) | suite "JOB-13: ..." |
| JOB-13c | A stranger's message repeated by Meta was answered again | Fixed (only a hash of the message id is kept, removed after 30 days) | same test |
| JOB-14a | The old address was told of a contact change before it was saved | Fixed | suite "JOB-14: ..." |
| JOB-14b | The notice used the UTC date, not the project's | Fixed | same test |
| JOB-15a | The cron runner waited for ever for a job that hangs | Fixed (stopped after 15 minutes) | suite "JOB-15: the cron runner ..." |
| JOB-15b | The cron runner ran a job that was already running | Fixed (the same lock and table as the app's own runner) | same test |
| JOB-15c | The payment reconciliation script reported success when it was not configured | Fixed | pure "JOB-15: ..." |
| JOB-15d | A run that did only part of its work counted as fine | Fixed (reminders, notices, retention; reconciliation when no provider could be reached at all, so one customer's broken key does not turn the check red) | pure "JOB-15: ...", suite "JOB-02: a run in which ..." and "JOB-16: 500 projects ..." |
| JOB-15e | Two analytics exports at once sent every event twice | Fixed | suite "JOB-15: two exports ..." |
| JOB-16a | The circuit breaker forgot its failures when it opened | Fixed | pure "JOB-16: after the cooldown ..." |
| JOB-16b | Basic auth accepted without the ":" | Fixed (no way in: the caller already had to know the secret) | pure "JOB-16: basic auth ..." |
| JOB-16c | A mail limit of "0" counts as 3 | Not a bug: every `SCOPEFLOW_LIMIT_*` takes 1 or more and falls back to its default otherwise; reminders now use the same function as other mail | |
| JOB-16d | Linking WhatsApp reset the limit of three codes an hour | Fixed | suite "JOB-16: unlinking and linking ..." |
| JOB-16e | `drainInbox()` gives up after 20 tries | Handled in the payments area | |
| JOB-16f | Retention: 500 projects that cannot be deleted kept later ones waiting | Fixed (drafts and closed accounts) | suite "JOB-16: 500 projects ..." |
| JOB-16g | Billing: 200 replaced subscriptions that keep failing kept later ones waiting | Fixed (taken in random order) | suite "JOB-16: replaced subscriptions ..." |
| JOB-16h | Links written with other kinds of dots got through | Fixed | pure "JOB-16: owner text has no link ..." |
| JOB-16i | Sender names kept other control characters | Fixed (subject lines too) | same test |
| JOB-16j | No fallback to Twilio's WhatsApp sender when Meta fails | Fixed | pure "JOB-16: a code that Meta cannot deliver ..." |
| JOB-16k | Two job routes accepted a secret of any length | Fixed (16 characters or more, like the operator token; a shorter one switches the route off) | pure "JOB-16: basic auth ..." |
| JOB-16l | Browser details stored without an IP address were never redacted | Fixed | suite "JOB-16: retention redacts ..." |

## Known limits
- If the server dies between a provider accepting a message and the app noting it, the retry sends it again at Postmark and SES, which have no protection against repeats. Resend has one, and the app uses it.
- The first run after this goes live also sends reminders that were stuck or wrongly held back, within the usual limits.
