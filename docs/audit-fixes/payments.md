# Audit of 29 December 2026: payments

Pure tests are in `tests/property/audit-dec29-payments.test.mjs`, tests with a database and local provider doubles in `tests/ws-audit-dec29-payments.mjs`. Every test starts with its audit ID. Run against the old code, 21 of the 22 pure tests and 27 of the 29 others failed; of the three that passed, two pin behaviour that was already right, and one (the invoice number) then ran on the new server; it now runs in the test itself. Migration: `0040_audit_payments.sql` (three columns, and the guards that name them).

| ID | What | Verdict | Proof |
|---|---|---|---|
| MON-PAY-01 | A second captured payment on one order was dropped with a 200 | Fixed: it is on the record, all of it flagged as a duplicate, with the one-click refund. The reconcile job sees every payment of an order, not only the first | "MON-PAY-01: …" (2 server, 1 pure) |
| MON-PAY-02 | After closing: ledger append failed for ever, webhook answered 500 | Fixed: the owner gets one alert, the operator a log line, and the event is done. The record of a closed account stays read-only, as documented | "MON-PAY-02: a payment that arrives after the account closed…" |
| MON-PAY-02 | `cancelAtProvider()` said "ended" for a Stripe checkout in progress | Fixed: the checkout is ended; if it was just paid, its subscription is cancelled | "MON-PAY-02: closing an account ends a Stripe checkout…" |
| MON-PAY-02 | A late billing event gave a deleted account a plan again | Fixed: the subscription is ended at the provider, and money it took still gets its invoice | "MON-PAY-02: a late billing event…" |
| MON-PAY-02 | A client could still start to pay on a closed account | Fixed: refused, and open Stripe checkouts end when the account closes | "MON-PAY-02: nobody can start to pay…" |
| MON-PAY-02 | `ws08_close_account` deletes draft orders and payment accounts | Fixed in the record area (migration 0037): both stay while a payment may still be under way, so the provider's message can be checked | [record.md](record.md) |
| MON-PAY-03 | `localDouble()`: free Agency plan on a deployment with `APP_URL=http://localhost` | Fixed: one rule, `localServer()` (`lib/origin.ts`): a localhost `APP_URL`, not on Render, and for a production build also `SCOPEFLOW_OTP_DEV=1` or the Firebase emulator. CI and the local suites set both; a deployment sets neither | "MON-PAY-03: …" |
| MON-PAY-03 | `encryptionKey()` sealed secrets under a known literal there | Fixed, same rule. Such a server must set `SCOPEFLOW_ENCRYPTION_KEY`, and accounts it had sealed must be connected again | "MON-PAY-03: …" |
| MON-PAY-04 | Late events brought an ended subscription back | Fixed: events are ordered by the provider's own time, and one that is over stays over | "MON-PAY-04: …" (3 pure, 1 server) |
| MON-PAY-04 | Active with no end date = the paid plan for ever | Fixed: one period and the grace from the provider's last word. A plan given by hand (no provider) has no end, as before | "MON-PAY-04: an active plan with no known end…" |
| MON-PAY-05 | A confirmed claim in the old currency counted in the new one | Fixed: recorded as `payment_claim_confirmed`, the existing entry that names its currency (as MON-02) | "MON-PAY-05: a claim made before…" |
| MON-PAY-05 | Confirm and reject at the same moment | Fixed: one of the two wins, and the other is told | "MON-PAY-05: a claim is confirmed or rejected, never both", "…lets go of the claim" |
| MON-PAY-06 | No `received_currency`; the repair wrote the order's currency | Fixed. Payments already taken get theirs from the stored webhook event when there is one | "MON-PAY-06: a payment in another currency…" |
| MON-PAY-06 | (found) A payment in the old currency of an agreement that changed it was called "applied" | Fixed: flagged, with an alert | "MON-PAY-06: a payment for an agreement that changed…" |
| MON-PAY-07 | A GST invoice could be lost: event marked as applied before it | Fixed: event, plan and invoice are one transaction. Invoices lost before cannot be found from here; compare the provider's payments with `billing_invoices` once | "MON-PAY-07: an event whose invoice fails…" |
| MON-PAY-07 | `max(seq)+1` read outside the lock | Fixed | "MON-PAY-07: many payments at once…" |
| MON-PAY-08 | A crash lost the excess or short alert | Fixed: the outcome is stored before the entry, and the reconcile job makes up a missing alert | "MON-PAY-08: a stop halfway…" |
| MON-PAY-08 | `stripe/return` said paid although the entry failed | Fixed, and it records the payment then | "MON-PAY-08: the page a client returns to…" |
| MON-PAY-08 | (found) A payment still being confirmed was shown to the client as "Payment cancelled. Nothing was charged." | Fixed (`review.tsx`): the text that says it appears once confirmed. One word in a page; checked by reading, no browser test |  |
| MON-PAY-09 | One Razorpay account in two rows: only the newest got its payments | Fixed: an event counts for every row of that account. No unique rule was added: two logins of one person may share an account, and existing rows would break it | "MON-PAY-09: one Razorpay account connected twice…" |
| MON-PAY-09 | The same secret for operator and partner dropped partner events | Fixed | "MON-PAY-09: one secret for both…" |
| MON-PAY-10, JOB-09 | 408 and 409 released a refund's reservation | Fixed: it waits for the reconcile job | "MON-PAY-10: a refund the provider answered…" |
| MON-PAY-10, JOB-09 | Refund lists read only 10 (Razorpay) or 100 (Stripe) | Fixed: all pages | "MON-PAY-10: every refund of a payment is read…" |
| MON-PAY-11 | Two clicks made two Razorpay orders | Fixed: one is kept, under the project lock. Razorpay has no idempotency key for orders | "MON-PAY-11: two clicks at once…" |
| MON-PAY-11 | `linkExpired` not checked when paying | Not a bug: only the link of an undecided version expires (`lib/link.ts`), and paying needs an approved one |  |
| MON-PAY-11 | `owner_deleted` not checked in `startCheckout` | Fixed (`payment-claim` already checked it) | "MON-PAY-02: nobody can start to pay…" |
| MON-PAY-11 | Disconnecting revoked the token that earlier refunds need | Fixed as `docs/ws-04.md` promises: revoked at once only if the account never took an order | "MON-PAY-11: disconnecting Razorpay…" |
| MON-PAY-11 | Refresh tokens used twice at the same moment | Fixed: one at a time | "MON-PAY-11: a refresh token is used once…" |
| MON-PAY-12 | Replaying an operator event could record any freelancer's order | Fixed: the webhook and the replay use the same rule | "MON-PAY-12: …" |
| MON-PAY-13 | `upiUri()` failed on half an emoji | Fixed (`lib/vpa.ts` too) | "MON-PAY-13: a name cut in the middle…" |
| MON-PAY-13 | Two UPI ID rules | Fixed: one rule for new IDs (that of Settings); IDs already stored under either rule still work | "MON-PAY-13: a UPI ID saved in Settings…", "…accept the same UPI IDs" |
| MON-PAY-14 | An upgrade inherited the old yearly end date | Fixed | "MON-PAY-14: a monthly plan does not inherit…" |
| MON-PAY-14 | `invoice.paid` read the first line, often a proration | Fixed | "MON-PAY-14: the period of a Stripe invoice…" |
| MON-PAY-15 | Paying more than the total was not said | Fixed | "MON-PAY-15: paying more than the whole agreement…" |
| MON-PAY-15 | Steps grew with later changes | Fixed: the signed steps; an agreed change is due once all steps are | "MON-PAY-15: the steps share out what was signed…" |
| MON-PAY-15 | TDS ignored | Fixed: counts as paid | "MON-PAY-15: tax deducted at source…" |
| MON-PAY-15 | Foreign payments ignored | Not a bug: left out on purpose since MON-02; pinned by the same test | "MON-PAY-15: tax deducted at source…" |
| MON-PAY-16 | Escrow release looked for a field that acceptances never have, and ignored who accepted | Fixed (escrow is still switched off) | "MON-PAY-16: …" |
| MON-PAY-17a | CGST and SGST differed by a paisa on ContractLock's own invoices (at ₹299 always) | Fixed by the app's own invoice rule (`gstFromInclusive`): equal halves and a round-off line. Invoices already issued keep theirs | "MON-PAY-17: ContractLock’s own invoice splits GST…" |
| MON-PAY-17b | An Indian buyer who pays in USD is billed as an export (zero-rated) | Fixed later: accounts in India buy in rupees, and a dollar subscription they already have is invoiced with GST | S "MON-PAY-17b…", P "ContractLock’s subscription GST invoice parts…" |
| MON-PAY-17c | Two different readers of the Stripe signature | Fixed: one | "MON-PAY-17: both Stripe webhooks…" |
| MON-PAY-17d | Operator's Stripe is "ready" without a webhook secret | Not a bug: the return page and the reconcile job confirm Stripe payments, readiness warns about it, and the operator's keys are refused for client payments in production. Pinned by an older test |  |
| MON-PAY-17e | `openSecret('v1.AAAA')` threw a TypeError | Fixed | "MON-PAY-17: a damaged sealed secret…" |
| MON-PAY-17f | `paidEvent()` took negative or broken amounts, lower-case currency | Fixed | "MON-PAY-17: only a whole, positive amount…" |
| MON-PAY-17g | Pay button for any page of a payment site | Fixed for sign-in, sign-out, settings and help pages; they stay plain text | "MON-PAY-17: a page of a payment site…" |
| MON-PAY-17h | The invoice number was always missing from "a client says they paid" | Fixed | "MON-PAY-17: the owner is told which invoice…" |
| MON-PAY-17i | `billing/checkout` built its return link from the request's Host | Fixed: `publicOrigin()`, as for other links (its own tests cover the rule) |  |
| MON-PAY-17j | No timeouts or idempotency key when buying a plan | Fixed (Razorpay has no such key for subscriptions; an unpaid one charges nothing) | "MON-PAY-17: buying a plan twice…" |
| MON-PAY-17k | Webhook secret ignored when the API keys are unset | Fixed | "MON-PAY-17: billing webhooks keep their secret…", "…when the API key was removed" |
| MON-PAY-17l | An account's own webhook address accepted other kinds of account | Fixed: only accounts connected with keys | "MON-PAY-17: an account’s own webhook address…" |
| MON-PAY-17m | Days left are rounded up when switching plans | Fixed, as the owner chose: the exact time is carried over, to the next whole second, so nobody gets less than they paid for. Under an hour counts as an hour, because Razorpay closes a checkout that is not finished by the first payment’s date. Switches already started keep the days they were promised | P "MON-PAY-17m: ..." (3), `tests/money-rules.mjs` "MON-01, MON-PAY-17m..." |
| MON-PAY-17n | The return reference was guessable without a signing secret | Fixed: the account's own Stripe key stands in. It is one line that only a server without `SCOPEFLOW_SIGNING_SECRET` reaches; no test |  |
| MON-PAY-17o | `RAZORPAY_PARTNER_MODE` not trimmed | Fixed | "MON-PAY-17: the partner mode…" |
| JOB-16e | `drainInbox()` gave up after 20 tries, without a word | Fixed: never given up. After 20 tries the owner gets an alert and `/api/readiness` warns; the least tried come first, and a damaged event no longer stops the others | "JOB-16: a stored payment is never given up…" |
