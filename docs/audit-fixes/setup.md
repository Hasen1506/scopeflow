# Audit of Dec 29: configuration, deployment files, the tests' own quality, the API description, dead code

Proof names are tests. "P" is `tests/property/audit-dec29-setup.test.mjs` (pure), "S" is `tests/ws-audit-dec29-setup.mjs` (server and database). Run against the old code, all of them fail except ARC-04, TST-01, INF-04 and the one on unsigned tokens, which guard things that already worked.

| ID | What | Verdict | Proof |
|---|---|---|---|
| INF-02 | `render.yaml` lacks settings (plan billing keys, Gemini, KMS signing, webhook secrets, WhatsApp, eSign, timestamp login, plan, ...) | Fixed: the web service names every setting that switches something on, each to be filled in at Render (`sync: false`); the model check gets the Gemini key too. No value or default of the live service changed | P "INF-02: render.yaml declares..." |
| INF-02 | `.env.example` lacks 20 and more settings | Fixed: it names all of them; those with a sensible default are commented out | P "INF-02: .env.example names every setting..." (reads the code, with a reason for each of its exceptions) |
| INF-02 | Found on the way: copying `.env.example` made usage ids without any secret, because an empty salt counted as a salt | Fixed | P "INF-02: analytics ids...", "INF-02: .env.example can be copied..." |
| INF-02 | Dead `SQL_ADMIN_USER` and `SQL_ADMIN_PASSWORD` | Fixed (removed: nothing reads them) | P "INF-02: .env.example names every setting..." |
| INF-02 | `SCOPEFLOW_CONTEXT_RETENTION_DAYS` only on the retention service | Fixed: on the web service too, which runs the same job. A value already set on the retention service stays | P "INF-02: render.yaml declares..." |
| INF-02 | FreeTSA in `render.yaml`, DigiCert in the code | Fixed, as the owner chose: DigiCert in both. FreeTSA is its own root, so without its certificate in `SCOPEFLOW_TSA_CA` its stamps do not count. Stamps already kept are not touched. A Render service made from the older file changes with its next Blueprint sync | P "INF-02: Render stamps dates with the same authority..." |
| INF-02 | `cron.yml` fixes the address, and every hourly run fails with 421 | Fixed: the address comes from the repository variable `SCOPEFLOW_APP_URL`, else the published one; a 421 is followed once when it names the same service (https, the same path, the published address or `*.run.app`); the token goes only to the configured address; the error says what to set and where | P "INF-02: the hourly call..." (three tests) |
| INF-03 | Timestamp authority reached over plain http | Settled in [record.md](record.md): not a bug | - |
| INF-04 | `output: "standalone"` while Render runs `npm start` | Not a bug: both ways of starting serve this build (`npm start` in every test run; the standalone server tried by hand: health, logo, API description, a page). Next only prints a warning. Kept, because AI Studio builds the live site | S "INF-04, INF-06..." |
| INF-05 | Two hand-run audit scripts do not start (extensionless imports, a fixed browser path) | Fixed, then deleted (last INF-05 row) | - |
| INF-05 | Their picture folders are not in `.gitignore` | Gone with the scripts | - |
| INF-05 | Found on the way: both were written for the interface of November and look for parts that are gone | Fixed, as the owner chose: both are deleted. Nothing used them, and `tests/e2e` opens every page they did | P "INF-05: every script is started, imported or explained...", "INF-05: the pages the deleted walkthroughs opened..." |
| INF-06 | Dead logo pattern in `next.config.ts` | Fixed (it names the logo the app serves) | P "INF-06..." |
| INF-07 | The API description names the wrong secret for Amazon's bounce reports | Fixed | P "VSYS-02: every reference..." |
| INF-08 | The setup page tells everyone to set Resend's key | Fixed: it names what is missing for the provider in use | `tests/property/self-check.test.mjs` "INF-08..." |
| INF-09 | `scripts/cron.mjs` lacks the `notify` job | Fixed. Not scheduled in `render.yaml`: the hourly call does it | P "INF-09..." |
| INF-09 | It has no lock | Already fixed in the jobs area (JOB-15b) | - |
| INF-09 | It sends reminders at night | Fixed: the runner keeps to 8:00 to 20:00 in the project's time zone, as `docs/DEPLOY.md` says, and `render.yaml` starts it every 4 hours, so every zone gets its turn | P "INF-09..." |
| INF-10 | Tests and scripts are never type-checked | Fixed: `npm run typecheck` checks them too (`tsconfig.tests.json`; kept apart so that `next build` does not need the test tools). It found a scenario that tested a title of "undefined" and a place that does not exist | `npm run typecheck` in CI |
| TST-01 | Three requirements are proven only by reading configuration files | Fixed where it matters: the deploy step is run with two roles, and what `render.yaml` starts must exist. The 512 MB build is run by CI itself. The hosting plan can only be read from the file | S "TST-01, OP-02...", P "INF-09..." |
| TST-02 | The sign-in stand-in ignores a disabled account | Fixed | S "TST-02..." |
| TST-02 | It issues unsigned tokens | Not a bug: Google's own emulator does, and the server takes them only when its own address is localhost. That refusal had no test; now it has | P "TST-02: unsigned tokens..." |
| TST-02 | The payment stand-ins accept any key but one, too large a Stripe refund, a repeated key for something else, any OAuth refresh or revoke, odd amounts | Fixed in both | P "TST-02..." |
| TST-02 | The Stripe stand-in in `tsa-service.mjs` checks no key | Fixed | same; `tests/operations.mjs` |
| TST-02 | Exchange rates always dated 2026-10-01 | Not a bug: a fixed rate and date are what make the expected amounts exact | - |
| TST-03 | A failing random test is never reduced to its smallest case | Fixed. The run time is the same (39 s): it only matters when one fails | P "TST-03..." |
| TST-03 | The pure tests need `fast-check` | Not a bug: it is one of the project's development packages, and CI installs them | - |
| TST-04 | The cross-workstream browser scenarios skip themselves when a workstream is missing | Fixed: everything is merged, nothing is skipped | `tests/e2e/ws-all-live-scenarios.spec.ts` (runs in CI) |
| TST-05 | CI checks test coverage without `--strict` | Fixed: strict, and it passes (126 of 126) | `.github/workflows/ci.yml` |
| ARC-01 | `lib/mcp-invoicing.ts` is used by nothing | Fixed (removed) | - |
| ARC-02 | Two import cycles | Fixed | P "ARC-02..." (no cycle anywhere) |
| ARC-03 | Large files | Not a bug: size alone breaks nothing, and splitting them would only make this change harder to check | - |
| ARC-04 | `db/client.ts` knows 21 of 78 tables | Not a bug: the list only adds the schema's name to older queries; every query on another table writes it out | P "ARC-04..." |
| ARC-05 | `drizzle/` and `legacy-d1-migrate.mjs` are dead | Removed, with the SQLite test that was their only user. What that test said about the record is now checked on Postgres, the database the app uses | suite "ARC-05: an entry written against an older end…", P "a drafted reply never claims…" |
| VSYS-01 | Old statements in `docs/audit-2026-12.md` and `lib/openapi/index.ts` | Fixed (scheduled jobs, the old address, the number of looks, the empty fragments) | - |
| VSYS-02 | Four methods missing from the description | Fixed: three are described. `DELETE /api/readiness` is left out on purpose: it answers 404 on any real server | P "VSYS-02: every path and method..." |
| VSYS-02 | Stale: issuing an invoice. It said the amount includes tax, while the API adds tax on top, so a program following it would have billed the tax twice | Fixed | P "VSYS-02: every reference..." |
| VSYS-02 | Stale: evidence pack, side record, ledger kinds, scope check | Fixed; the side record, profile, template and ledger bodies are now made from the checks the routes use | same test |
| VSYS-02 | 61 routes not described | Fixed for those an API token can call (receipt, record file, overview, profile, own templates, drafting) and the public ones (verify, signing keys, health). The others are the website's, the client's link, provider webhooks, sign-in and OAuth; the ones a token reaches are listed with the reason in the test | P "VSYS-02: a path an API token can call..." |
| LEFT-1 | "Overdue" in Insights used the old rule: credit notes, advances, TDS and the client's page's cap ignored, and invoices in a replaced agreement's currency counted as this one's | Fixed: the shared allocation | S "LEFT-1..." (two tests) |
| LEFT-2 | The last invoice deducted an advance that was refunded | Fixed, wholly and partly, with the tax in proportion; that money can be invoiced again | S and P "LEFT-2..." |
| LEFT-2 | Found on the way: a refund that names no payment was taken from a payment made after it, which left a paid invoice open | Fixed in the shared allocation | P "LEFT-2: a refund that names no payment..." |
| LEFT-2 | No refund voucher is issued when an advance is given back (GST) | Fixed later: one is issued on its own (`RF-0001`), for the part no invoice adjusted | S and P "LEFT-2…refund voucher…" |
| LEFT-3 | A client asked for a third agreement saw only the money paid under the second | Fixed | S "LEFT-3..." |
| LEFT-4 | An owner can open retainer months from before the approval, and each adds a month's fee | Fixed, as the owner chose: a month before the one in which the client first approved a retainer cannot be started, by hand, by a usage date or by renewal (400 `before_retainer`). Months already on the record stay | `tests/ws-audit-dec29-stricter.mjs` "LEFT-4..." and P "LEFT-4..." |

## What the owner has to set
- On GitHub: Settings, Secrets and variables, Actions, Variables: `SCOPEFLOW_APP_URL`, the same as the live app's `APP_URL`. Without it the hourly run still works, with a warning.
- The live app answers on `contractlock.ai.studio` but says its address is a Cloud Run one. Links in emails and the sign-in address for connected AI apps use that. If `contractlock.ai.studio` is the one to show, set `APP_URL` to it on the service (`docs/DEPLOY.md` says so).

## Not tested here
- The browser tests (no Chromium on this machine): only comments, unused lines and the skips were removed.
- The workflow itself on GitHub, and a real Render deployment.
- `tests/live/migrate-public.test.mjs` fails on this machine when PostgreSQL does not listen on port 5432, as before; with the port given it passes.
