# Audit of 29 December 2026: money

Pure tests are in `tests/property/audit-dec29-money.test.mjs`, server tests in `tests/ws-audit-dec29-money.mjs`. Every test named below starts with its audit ID. Run against the old code, all 15 server tests and 30 of the 37 pure tests fail; the other 7 pin behaviour that was already right.

| ID | What | Verdict | Proof |
|---|---|---|---|
| MON-01 | Receipt-voucher cover printed 100 or 1000 times too large in statements and packs | Not a bug | `statementBilling()` already converted it; pinned by "MON-01: the statement shows a receipt voucher’s cover in the same unit…" |
| MON-02 | `paymentsOf()`: foreign payments summed as the agreement's currency (statement, client page, workspace, home, insights, receipt, refund limit) | Fixed | "MON-02: money in another currency is never added…", "…the statement counts only…", "…the decision receipt lists…" |
| MON-02 | `moneyOnRecord()` / `carryForwardOk()` disagree after a foreign payment | Fixed (new entries; signed ones stay as they are) | "MON-02: money in another currency is never added…", server "MON-02: a payment that came in another currency…" |
| MON-02 | `allocationOf()` lets foreign money pay invoices | Fixed | "MON-02: money in another currency is never added…" |
| MON-02 | `ensureReceiptVouchers()` issues a rupee voucher for a dollar payment | Fixed (vouchers already issued stay) | "MON-02: a payment in dollars never gets a rupee receipt voucher", server "MON-02…" |
| MON-02 | `moneyState()`: a confirmed claim in another currency counted at face value | Fixed | "MON-02: money in another currency is never added…" |
| MON-02 | `by_purpose.excess` holds a foreign payment | Not a bug | Documented and pinned since review M2: it flags money to give back and is in no balance |
| MON-02 | A payment recorded by hand under a version in another currency | Fixed, as the owner chose: once money is on the record (a payment, a refund or a TDS credit), a new version keeps the currency of the agreement in force (409 `currency_fixed`). A version sent before the money came in cannot be approved, only sent back with changes; both sides are told why. The signed entry still does not name its currency. A project that changed currency before this rule keeps every record and goes on in the currency it has now | `tests/ws-audit-dec29-last-four.mjs` "MON-02..." (6), P "MON-02: the refusal is said...", `tests/e2e/one-currency.spec.ts` |
| MON-03 | Invoices of a project that changed currency share one exponent | Fixed (allocation, cap, client page, statement, workspace lists) | Pure and server "MON-03…" |
| MON-04 | `client_country` of the signed scope ignored, so a foreign client is taxed as in the seller's state | Fixed for new documents | Pure "MON-04: a client whose signed scope names a country…", server "MON-04…" |
| MON-04 | Another currency and no place on record: silently CGST + SGST | Fixed: the warning the rules already had is now shown on the invoice form; the help sentence that promised "treated as an export" now says what happens | "MON-04: billing in another currency with no place on record…" |
| MON-04 | "Outside India (export)" prints the export or LUT line although `forex_confirmed` is never asked | Left open | Nobody can enter that fact in the app, so using it would take the export line off every invoice. Owner's choice (with a CA): add a tick "paid in foreign currency, or in rupees as the RBI allows" per project. Recommended. |
| MON-05 | Ledger read before the project lock (invoices, receipt vouchers, TDS, reads that issue vouchers) | Fixed | Server "MON-05…" |
| MON-06 | The signed copy of a TDS certificate failed silently | Fixed. Worse than reported: its shape was wrong, so none was ever written. Sending an old certificate again now completes it | Server "MON-06: a TDS certificate…", "MON-06: a certificate whose signed copy failed…" |
| MON-06 | Three-decimal currencies cut to two | Fixed | Server "MON-06: a TDS certificate…" |
| MON-06 | `+0.005` lets more than the TDS be credited | Fixed | Server "MON-06: a TDS certificate…" |
| MON-06 | Archived project, cancelled invoice accepted | Fixed | Server "MON-06: a certificate whose signed copy failed…" |
| MON-06 | "cert-1" and "CERT-1" are two certificates | Fixed (compared with older rows too) | Pure and server "MON-06…" |
| MON-07 | `unadjustedAdvances()` returns the whole voucher when part is used | Fixed (the app adjusts whole vouchers, so no issued invoice was affected) | "MON-07: an advance adjusted in part…" |
| MON-07 | `cancelled()` releases an advance too early | Not a bug | A credit note is limited to what the invoice asks for, so only a full one reaches zero; pinned by "MON-07: an advance is released only when…" |
| MON-07 | Missing `Math.max(0, …)` | Fixed (could not be reached: credit is limited under the lock) | "MON-07: an advance is released only when…" |
| MON-08a | Partial credit note leaves the expected TDS unscaled | Fixed (status figures; the issued PDF keeps its own) | "MON-08: after a partial credit note…" |
| MON-08b | A refund ignores the payment it names | Fixed | "MON-08: a refund that names its payment…" |
| MON-08c | Old `paid_before` gives `applied: 0` | Not a bug | The documented rule for invoices issued before WS-03: that money was already taken off their amount; it shows as unapplied. Pinned by "MON-08: money an old invoice…" |
| MON-09 | Binary rounding in `toMinorOf()` and the second-currency total | Fixed | "MON-09: amounts turn into minor units…" |
| MON-09 | `.toFixed(2)` in the two refusals | Fixed | Server "MON-09…" |
| MON-10 | Reading issues receipt vouchers with a read-only credential | Fixed. The owner's own page still issues vouchers that are due, as documented (H11) | Server "MON-10…" |
| MON-11 | `request_id` of another project answers `replayed` with no invoice | Fixed: refused with `request_id_reused` (the unique key stays per account, so no schema change) | Server "MON-11…" |
| MON-11 | Credit note insert without `ON CONFLICT`; two equal requests at once | Fixed, for invoices too (the second got "nothing left") | Server "MON-11…" |
| MON-12 | Tolerance that grows with the amount | Fixed: one exact rule, `lib/scope.ts` | "MON-12…" |
| MON-13 | Float rate scaling in `pctOfMinor()` and `tdsAmount()`, no range check | Fixed. Rates with up to four decimals (TDS three) give the same figures as before | "MON-13…" |
| MON-14 | Takes the version from `entries[0]` | Not a bug | Its contract is "entries of this baseline", and every caller filters first |
| MON-14 | No safe-range check | Fixed | "MON-14: a total too large…" |
| MON-14 | VAT split as CGST + SGST when a place is given | Fixed | "MON-14: only a tax called GST…" |
| MON-14 | Per-change-order `tax_pct` ignored | Not a bug | A change order has no such field: its schema refuses it |
| MON-15 | `rupeesInWords()` of a negative amount | Fixed | "MON-15: a negative amount…" |
| MON-15 | `gstinState()` gives nothing for 25, 28, 99 | Not a bug | Documented (M11): such a GSTIN is valid, but its state is not guessed. Pinned by "MON-15: GSTINs with the old prefixes…" |
| MON-16 | Very small exchange rates become 0 | Fixed (rates of 0.001 and more unchanged) | "MON-16…" |
| MON-17 | `invoiced_minor` counts cancelled and credited invoices | Fixed (new entries) | Pure and server "MON-17…" |
| MON-18 | Claims in two currencies overwrite each other | Fixed | Server "MON-18…" |
| MON-18 | Overdue counted in UTC | Fixed: the project's zone | Server "MON-18…" |
| MON-19 | Prefix check assumes four digits | Fixed: checked with the owner's next number when the prefix changes | Pure and server "MON-19…prefix…" |
| MON-19 | `_` allowed in invoice numbers although the message names only `-` and `/` | Left open | Deliberate and commented: profiles saved earlier use it, and refusing it would stop them from invoicing. Owner's choice after asking a CA. Recommended: refuse it in new prefixes only. |
| MON-19 | An amount typed before tax is moved to "what is left" once many invoices exist | Fixed | "MON-19: an amount typed before tax…", "MON-19: a hundred invoices…" |
| AGR-10 | Summary, pack and `acceptance.json` pick different acceptances | Fixed | Pure and server "AGR-10…" |
| AGR-10 | One acceptance date for every milestone | Fixed: each milestone's own, else the whole project's | Pure and server "AGR-10…" |
| AGR-10 | Total cut to two decimals | Fixed | "AGR-10: the interest total is the sum…" |
| AGR-10 | Pooled interest in the pack, per invoice on the page | Fixed: per invoice in both. With several overdue invoices the worksheet has one block for each | Server "AGR-10…" |
| AGR-13 | `agreed_days = 0` cannot be entered | Fixed (scope, terms, both forms, migration `0039_audit_money.sql`) | Pure and server "AGR-13: payment on acceptance…" |
| AGR-13 | Objection dated before the delivery | Fixed in the calculation; the API already refused it | "AGR-13: an objection dated before…" |
| AGR-13 | Large sums lose exactness | Fixed: refused | "AGR-13: interest too large…" |
| AGR-13 | `registered_after_contract` compares with the UTC day | Fixed: the project's zone, India when it has none | "AGR-13: the Udyam date…" |
| AGR-13 | Negative principal, impossible dates | Fixed | Pure "AGR-13: interest too large…", server "AGR-13…" |
| AGR-13 | Day-by-day loop | Fixed, same results | "AGR-13: the days are counted in stretches…" |
| AGR-14 | Usage of 0.00004 is recorded and never counted | Fixed: refused when entered. Entries already signed keep their figures | Pure and server "AGR-14…usage too small…" |
| AGR-14 | Float pricing of overage | Fixed (scope price, rate card, hours bank) | Pure and server "AGR-14…priced…" |
| AGR-14 | Monthly statement leaves out other approved price changes | Fixed: on the month open when the client approved them, so the months add up to the agreement. API data only; no page shows it yet | "AGR-14: a price change the client approved…" |
