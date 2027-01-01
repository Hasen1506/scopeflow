# What became of the audit of 29 December 2026

`docs/audit-2026-12-29.md` lists 136 entries, many with several parts. Each entry was checked against the running code before anything was changed. Every part has a row in one of these tables, with its verdict and the test that proves it.

| Table | Entries of the audit |
|---|---|
| [record.md](record.md) | 3.1 signed record, closing an account, binding of codes (also SEC-02, INF-03, AGR-04, AGR-05) |
| [privacy.md](privacy.md) | 3.2 sign-in, tokens, uploads, API boundaries |
| [money.md](money.md) | 3.3 money, invoices, GST, TDS, MSMED (also AGR-10, AGR-13, AGR-14) |
| [payments.md](payments.md) | 3.4 payments, refunds, plan billing |
| [agreements.md](agreements.md) | 3.5 versions, retainers, deliveries |
| [jobs.md](jobs.md) | 3.6 jobs, mail, reminders, webhooks |
| [pages.md](pages.md) | 3.7 pages, languages, accessibility, PDFs |
| [setup.md](setup.md) | 3.8 configuration, CI, API description, dead code, and four faults found on the way (LEFT-1 to LEFT-4) |

- **Real and fixed, wholly or in part:** 128 entries.
- **Not a bug:** 7 entries (MON-01, REC-18, REC-22, SEC-06, INF-03, INF-04, ARC-03). MON-01 was listed as critical.
- **Information only:** SEC-14.
- LEFT-4, SEC-10 (API keys) and REC-23 were the owner's to decide; the stricter rule was chosen for each on 29 December 2026.
- MON-02 (one currency once money is recorded), MON-PAY-17m, INF-02 (DigiCert) and INF-05 (two scripts deleted) were chosen by the owner the same evening.
- **Left open then, and since:** the 13 parts that were left open are listed in [audit-2026-12-30-remaining.md](../audit-2026-12-30-remaining.md), which says which are done. The six on tax and money are.

Not covered: section 6 of the audit (live providers, real devices, native speakers, legal and tax review) and section 7 (suggestions).

The tests are `tests/property/audit-dec29-*.test.mjs` (pure) and `tests/ws-audit-dec29-*.mjs` (server and database). Migrations: 0037 to 0040 and 0042.
