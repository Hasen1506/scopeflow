# Audit of 29 December 2026: agreements

Pure tests are in `tests/property/audit-dec29-agreements.test.mjs` (P), server tests in `tests/ws-audit-dec29-agreements.mjs` (S). Every test named below starts with its audit ID, and all 32 fail on the old code (some of them only because they call a function that did not exist). No migration was needed.

Not in this table because other areas did them: AGR-04, AGR-05 (record), AGR-08, 09, 10, 13, 14 (money).

| ID | What | Verdict | Proof |
|---|---|---|---|
| AGR-01 | Months of a replaced retainer drop out of the agreed fee while all payments still count, so the new version looks paid in advance and cannot be invoiced | Fixed. The app says "each month you start adds the monthly fee", so those months stay agreed at their own fee, with their approved change orders, on every page that shows the total (owner's and client's page, statement, invoicing, payments, home, insights, assistants). **Figures change for a retainer that was already replaced:** "agreed so far" goes up by the months that were lost. Nothing signed changes | P "AGR-01: months already started…", "…a month closed before…", "…another currency…", S "AGR-01…" |
| AGR-01 | A month both versions had open | Fixed: it counts once, at the new version's fee. Splitting that month by days instead is the owner's choice; not recommended, since the fee is agreed per month | P "AGR-01: months already started…" |
| AGR-01 | Unused work is lost when the version changes | Fixed: it moves on when both versions say it does, up to the new month's quantity | P "AGR-01: unused work…", S "AGR-01…" |
| AGR-01 | A month already begun is granted a second time in full | Fixed: what was used of it under the old version comes off. The new month's entry shows what is left as its quantity | P "AGR-01: unused work…" |
| AGR-01 | The old version's open month is left open for ever, a closed month can be opened again, and the statements of old months cannot be read | Fixed: a month the old version closed or went past is refused, the open one goes on under the new version, and old months keep their statement | P "AGR-01: a month the replaced version closed…", S "AGR-01…" |
| AGR-01 | A new version with another tax rate | Left open: the earlier months are shown with the new version's rate, as every total has one rate. Issued invoices keep their own. A rate per month would change how the agreed total and its tax are written; ask a CA first. Recommended: close and invoice a month before changing the rate | - |
| AGR-01 | A retainer replaced by a fixed-price version | Left open: the fixed price replaces everything, as for any version, so the months before it are not added. Owner's choice. Recommended: leave it, and start a new project for the fixed-price work | - |
| AGR-02 | Unused units carried into the next month could be used again in the month still open | Fixed: they are used once, in either month. Late work of the open month takes its units back from the next one first, and only what is beyond both is over. **For two months open at the same time** the counters can now show fewer units left. Closed months read as they were closed, and no change order is added to old work | P "AGR-02…" (three) |
| AGR-03 | The creator alone overrides the client's signed objection | Fixed: refused on both routes, with what to do instead (fix it, record the delivery again, let the client answer). Entries made that way before still read as the creator's statement | P and S "AGR-03: … only…" |
| AGR-03 | The signed entry and the dated copy are written apart, and the client's copy fails silently | Fixed: one transaction. A copy that failed in the past is read from the signed answer | S "AGR-03: a delivery's signed entry…", P "AGR-03: a signed answer…" |
| AGR-03 | A repeated press writes an empty copy that hides the client's acceptance (found while fixing) | Fixed | S "AGR-03: only the client…" |
| AGR-06 | Overage numbered from this version's last entry, not the project's | Fixed | S "AGR-06: usage over the quota…" |
| AGR-06 | The note of a replaced version (`baseline_superseded`) can fail silently | Not a bug in the figures: it is tried five times and logged, and every balance is added up from the entries themselves, not from this note | S "AGR-06: usage over the quota…" runs without it |
| AGR-06 | A repeated `request_id` ignores the version and the note | Fixed. A retry after a new version was approved is answered as recorded | S "AGR-06: a retry…" |
| AGR-07 | `markFirstSent` writes a column that does not exist; contact and roles stay open after the own-mail-app fallback | Fixed, also for a link shared from the notifications | S "AGR-07…" |
| AGR-11 | New ids for every line, so monthly quantities point at nothing | Fixed: a line with the same name keeps its id; monthly quantities follow the list | P "AGR-11: a line that stays…" |
| AGR-11 | Shares that add up to 99.5% | Fixed: the schedule is left out | P "AGR-11: a value…" |
| AGR-11 | Impossible dates | Fixed | same |
| AGR-11 | Large amounts lowered to 1 crore, negatives raised to 0 | Fixed: the app's own limit applies; what does not fit is left out. A list with one unusable line is left out whole | same |
| AGR-11 | Names that are too short | Fixed | same |
| AGR-11 | Clauses cut at 3,000 characters (found while fixing) | Fixed | P "AGR-11: a clause…" |
| AGR-12 | New version: archive and entries checked before the lock | Fixed: checked again under it | S "AGR-12: a new version…" |
| AGR-12 | New version: plan limit checked before the lock | Not a bug: the save only goes through while the version number that was checked is still the latest | - |
| AGR-12 | Settings: contact and roles checked before the lock | Fixed; sending and sharing take the same lock | S "AGR-12: a contact…" |
| AGR-15 | Impossible date in `acceptance` | Was fixed in money; pinned here | S "AGR-15…" |
| AGR-15 | Impossible date in `periods` gives a 500 | Fixed | S "AGR-15…" |
| AGR-15 | `acceptance` on an archived project, or for a milestone that is not in the agreement | Fixed | S "AGR-15…" |
| AGR-16 | Old price shown in the new currency | Fixed | P "AGR-16…" |
| AGR-17 | Monthly quantity given twice, or for a deliverable that is not there | Fixed for versions saved from now on; text signed earlier still reads the same | P "AGR-17…" |
| AGR-17 | Line price and price each together | Fixed: refused only when they contradict each other | P "AGR-17…" |
| AGR-17 | Year 0 | Fixed: dates before 1900 are refused in a new version | P "AGR-17…" |
| AGR-18 | "5L water, $4,200" read as 5 lakh rupees | Fixed | P "AGR-18…" |
| AGR-18 | "$12.50" read as 13 | Fixed | P "AGR-18…" |
| AGR-18 | "1.5 crore" not read | Fixed (also lakh and L on the deal page, which now takes the first amount written, as it says) | P "AGR-18…" |
| AGR-19 | An endless quantity crashes | Fixed: refused with the plain message | P "AGR-19…" |
| AGR-19 | A multiplier sent twice counts twice | Fixed | P "AGR-19…" |
| AGR-20 | A gap of up to 0.005 between items and fee goes unseen (three-decimal currencies) | Fixed | P "AGR-20: a gap…" |
| AGR-20 | Safeguards cut at 3,000 characters | Fixed: added whole or not offered | P "AGR-20: a safeguard…" |
| AGR-20 | Radar remembers "no rate card table" until a restart | Fixed: only a table that is there is remembered. No test: every database has had the table since migration 0018 | - |
| AGR-20 | Radar's misleading words | Fixed: the note names the check whose answer is shown, and the suggested reply fits the verdict | P "AGR-20: the radar…" |
| AGR-21 | A confirmed code is used up when the answer loses to another write | Fixed for the decision, changes, deliveries, payment answers and kept items: the code is given back for the same step only. The decision, changes, payments and kept items use the same helper; the test plays the delivery | S "AGR-21…" |
| AGR-21 | The same for a countersigner | Not a bug: the only clash there is that the role has already signed | - |
| AGR-22 | "Say how to pay you" comes before "paid in full" | Fixed, also when you are the one who pays | P "AGR-22: a project paid in full…" |
| AGR-22 | An open request hides which version applies | Fixed | same |
| AGR-22 | Terms left out of "what the other tab changed" | Fixed: all of them, and a field added later fails the test until it is named | P "AGR-22: every term…" |

Existing test changed: `tests/ws-03-invoicing.mjs` recorded an acceptance for milestone `m1` of an agreement without milestones. That is now refused (AGR-15), so its agreement got the milestone.
