# ScopeFlow / ContractLock — Remaining Fixes, Deferred Items & Deploy Handoff (2026-12-30)

Written when work paused right after opening [PR #97](https://github.com/Hasen1506/scopeflow/pull/97), which has since been merged. Sections 1, 2 and 6 describe that moment; section 4 is kept up to date.

Hosting names (project, database host, job and secret names) are left out because this repository is public. They are in the Google Cloud and Neon consoles.

## 1. Current State

| Item | State |
| --- | --- |
| Branch | `fix/audit-dec29-followups` (branched from `main` @ `9a2ca18`) |
| Latest fix commit | `92460ff` (`64 files changed, 1101 insertions(+), 213 deletions(-)`, including new `db/migrations/0043_audit_followups.sql`, `tests/property/audit-dec30-followups.test.mjs`, and `tests/live/audit-dec30-followups.test.mjs`) |
| Open PR | https://github.com/Hasen1506/scopeflow/pull/97 |
| CI run | `52909898162` (at pause time: **Steps 1–15 passed**, including `typecheck`, `lint`, `test:props` with `poppler-utils`, `test:coverage`, `build:capped`, `db:migrate` with `0043`; **Steps 16–18** `Golden E2E`, `test:local`, and `test:live` were still `in_progress`/`pending`) |
| Live production site | https://contractlock.ai.studio, on Cloud Run, serving the image built from `9a2ca18` |
| Production DB (Neon) | At `41/41` migrations (`0000`–`0042`). **`0043_audit_followups.sql` has NOT been applied to Neon yet.** |
| Existing Cloud Run Job | The database job (reuse to apply `0043_audit_followups.sql` via `node scripts/migrate.mjs`; do NOT delete without confirmation) |

---

## 2. What Still Needs to Be Done to Ship PR #97

1. **Confirm CI run `52909898162` finished green** (especially Steps 16–18: `Golden E2E`, `test:local`, `test:live` including `tests/live/audit-dec30-followups.test.mjs`).
   ```bash
   gh run view 52909898162 -R Hasen1506/scopeflow --json status,conclusion,jobs --jq '{status, conclusion, steps: [.jobs[0].steps[] | "\(.number). \(.name): \(.status) \(.conclusion)"]}'
   ```
   If anything fails in Steps 16–18:
   ```bash
   gh run view 52909898162 -R Hasen1506/scopeflow --log-failed | tail -200
   ```
   Fix on `fix/audit-dec29-followups`, push, and re-verify CI.

   > **Watch out for `tests/live/audit-dec30-followups.test.mjs`:**
   > - Already verified locally against Postgres 17: `0043` tombstone/close-account, `side-files` 421, `billing` `out_of_order`, `reconcilePayments` second capture (after escaping `?` → `??` in `lib/jobs/reconcile.ts:45`), `verifyCode` 429 `otp_locked` (after fixing column `destination` → `email`), and `sendReminders` queued bookkeeping.
   > - Fixed before push: `/api/keys` → `/api/key` returning `json.token`, `call().json` instead of `.data`, `INR` projects for TDS/second-capture, and `checked=iso()` on the dummy `payment_accounts` test row so `reconcilePayments` skips it.
   > - Not yet run end-to-end against a running Next.js server locally (first full run is CI Step 18): `MON-06` (`tds-credit`), `JOB-14` (`contact-change` phone), and `SEC-10` (`PATCH /api/scopes/[id]` clearing `legal_hold_reason` with API key). Check those carefully if Step 18 fails.

2. **Merge PR #97 to `main`:**
   ```bash
   gh pr merge 97 -R Hasen1506/scopeflow --squash --delete-branch
   ```

3. **Build & push new container image from merged `main` SHA:**
   - Do **not** exclude `tests/` in `.gcloudignore` (`lib/*.test.ts` imports `../tests/support/example-*` during `next build` typecheck).
   - Export clean source with `git archive <merged-sha>` into a fresh build dir with the `node:24-slim` multi-stage `Dockerfile` (builder copies `package*.json`, `.npmrc`, `.node-version`, runs `npm ci --include=dev --include=optional`, `COPY . .`, `npm run build`; runner copies `.next/standalone`, `.next/static`, `public`, `assets`, `db`, `scripts/migrate.mjs`, `scripts/migrate-deploy.mjs`, `package.json`).
   - Build & push `gcr.io/<project-id>/contractlock:<merged-sha>` via `gcloud builds submit --quiet --project=<project-id>`.

4. **Apply pending migrations to Neon PostgreSQL (`0043_audit_followups.sql`, `0044_tax_choices.sql`, `0045_audit_jan02_followups.sql`):**
   - Update/run the database Cloud Run Job using the **new image** with the database address mounted from Secret Manager and command `node scripts/migrate.mjs` so `scopeflow._migrations` records the exact checksum.
   - `0043_audit_followups.sql` is idempotent (`CREATE OR REPLACE FUNCTION` + `GRANT EXECUTE` to `scopeflow_app`).
   - Confirm `44/44` migrations applied (`0000`–`0045`; `0044` and `0045` follow PR #97).

5. **Redeploy Cloud Run service `contractlock` to the new image:**
   - Preserve all existing settings:
     - Region and project
     - Env vars: `APP_URL=https://contractlock.ai.studio`, `NODE_ENV=production`, `SCOPEFLOW_TRUSTED_HOPS=1`, existing `GEMINI_API_KEY`
     - The four Secret Manager mounts
     - Preserve `managed-by: google-ai-studio` annotations/labels
   - Never print raw secrets or `signIn.hashConfig.signerKey`.

6. **Verify live production after deploy:**
   - `GET https://contractlock.ai.studio/` → `200` (stays on `.ai.studio`)
   - `GET https://contractlock.ai.studio/auth/sign-in` → `200`
   - `GET https://contractlock.ai.studio/api/health` → `200` `{"status":"ok","signing":"dedicated"}`
   - `GET https://contractlock.ai.studio/api/auth/session` → `200` `{"user":null}`
   - `POST https://contractlock.ai.studio/api/jobs/tick` (with admin/cron token) → `200` JSON (or `204` without summary)
   - Verify no 5xx or migration errors in Cloud Run logs.

7. **Local cleanup (optional):**
   - Stop/remove local Docker container `scopeflow-pg` and `/tmp/contractlock-build`.
   - Leave the Cloud Run jobs and services that are there intact unless the owner explicitly confirms deleting them.

---

## 3. Small Minor Code Follow-ups & Operational Check

- **Fixed on `fix/audit-dec29-followups`:**
  - `lib/payment-record.ts:98`: on `if (already)`, checks `order.currency !== event.currency ? 'currency_mismatch' : second ? 'duplicate' : ...` so retries of foreign-currency second captures preserve `'currency_mismatch'`.
  - `app/api/scopes/[id]/route.ts:131-133`: adds `clearReason` (`AND NOT legal_hold` + `409 settings_changed`) so an API key clearing `legal_hold_reason` cannot race with an owner turning `legal_hold` on.
  - `tests/live/audit-dec30-followups.test.mjs`: saves and restores `scopeflow.business_profiles.auto_remind_days` in test 7 `finally`.
- **Operational check still open:**
  - **`SCOPEFLOW_SIGNING_SECRET_PREVIOUS`:** If records from before the signing secret was put in Secret Manager were signed with an older one, set `SCOPEFLOW_SIGNING_SECRET_PREVIOUS` (comma-separated) or `SCOPEFLOW_SIGNING_RETIRED_KEYS` so those older records continue to verify as trusted.

---

## 4. The items left open on 30 December

The owner asked for all of them to be done. Where tax law is involved the app now follows the rule as written in the Act; a chartered accountant should still read the wording before it is relied on.

### Done: tax and money

| ID | What the app does now |
| --- | --- |
| `MON-04` | The client's billing details ask whether a client outside India pays in foreign currency, or in rupees as the RBI allows. Only then is an invoice an export; otherwise IGST applies and the owner is told why. Until the owner answers, an agreement in another currency than the rupee counts as paid in foreign currency. |
| `MON-PAY-17b` | An account in India (by GSTIN, state, or the country chosen at sign-up) buys a plan in rupees with GST. A dollar subscription it already has is invoiced with GST, not as an export. |
| `LEFT-2` | An advance given back before it was invoiced gets a refund voucher (CGST Act s.31(3)(e), rule 51) on its own, in the series `RF-0001`, naming the receipt voucher and taking back its tax. Needs migrations `0044_tax_choices.sql` and `0045_audit_jan02_followups.sql`. |
| `MON-19` | A new invoice prefix may not contain `_`. One saved earlier keeps working. |
| `AGR-01` (tax rate) | Months keep the tax rate they were agreed at, in every total, the statement and what can be invoiced. An invoice has one rate, so the earlier months are invoiced first, on their own. |
| `AGR-01` (retainer to fixed price) | The meaning is unchanged: the fixed price covers everything, and money already paid counts toward it. Both sides are now told so before they agree. |

### Done: the record and security

| ID | What the app does now |
| --- | --- |
| `REC-12` | A saved record file ends with a seal over its entries, countersignatures, timestamps and what was kept (`contractlock-record-v2`), so nothing can be taken out of it unnoticed, also without an earlier copy. Files saved before still check. Described in `docs/record-format.md`. |
| `SEC-05` | Without a DMARC result, an SPF or DKIM pass counts only when it belongs to the domain in the From address. Other mail waits for the owner. |
| `JOB-12d` | Amazon's own signature on each bounce report is checked, beside the token and the topic. |
| `JOB-12e` / `SEC-13` | The Postmark secret no longer opens the Amazon address. **If SES reports are in use, set both `SCOPEFLOW_SES_WEBHOOK_TOKEN` (used in the subscription's address) and `SCOPEFLOW_SES_SNS_TOPIC_ARN` before deploying.** |
| `SEC-13` | Pages run only their own inline scripts (`lib/csp.ts`). `'unsafe-inline'` remains for styles, which React needs. |
| `ARC-05` | The SQLite leftovers are gone; what their test checked is checked on Postgres. |

### Done: languages and right-to-left

| ID | What the app does now |
| --- | --- |
| `PDF-06` | Papers print Arabic, Hebrew and Urdu, joined and in the right order, with their own fonts in the file. |
| `I18N-02` | Every page around the workspace is in Hindi, Tamil and Arabic, and so are the deal check, its clauses, the example agreement and the not-found page. In the older look, `/check` and `/events` were English in any language; they now show the newer page in the older colours, unless the language is English. |
| `I18N-03` | The whole app, both sides and both looks, is in Arabic and runs from right to left. Numbers, amounts, addresses and names typed in another script keep their own order. The pay and countersign links now open in the agreement's language too; before, only the review link did. |

Kept in English on purpose: the legal pages (each says so in the reader's language), `/plans/invoices`, `/setup`, the prompt for an AI assistant, the quotes from the law on `/check`, and the line of the seal, which is the same on every record.

**No native speaker has read the Hindi, Tamil or Arabic.** That includes the clauses the app offers, which go into agreements once accepted. They need one before they are relied on.

### Still open

Nothing from this list.

---

## 5. Confirmed Non-Bugs / Intentionally Unchanged

- **`MON-01` (original Dec 29 audit):** Not a bug — `lib/invoice-api.ts:25,50` already converts through `M(s, ...)`.
- **`PDF-03` (`hb.Buffer.destroy()`):** Not a bug — `harfbuzzjs` (`node_modules/harfbuzzjs/dist/index.mjs:8-11`) has no `.destroy()` method on `Buffer` and tracks buffers with a `FinalizationRegistry`. `lib/pdf-fonts.ts` was left unchanged.
- **`JOB-05` (`lib/mail-outbox.ts` 7-day retry of `refused` rows):** Reverted back to preserve the explicit documented contract (`lib/mail-outbox.ts:79`) and existing test `tests/ws-audit-dec29-jobs.mjs:229-239`.
- **Firestore:** Unused (`0` references); Firebase is Auth only (`Google Sign-In` + `Email/Password` enabled), and PostgreSQL (`pg`) is the sole database.

---

## 6. Local Verification Snapshot (Before Pause)

- `npm run typecheck` — **PASSED** (0 errors)
- `npm run lint` — **PASSED** (0 errors, 2 pre-existing `<img>` warnings in `app/account/page.tsx` and `app/onboarding/page.tsx`)
- `node scripts/check-coverage.mjs --strict` — **PASSED**
- Targeted `test:props` (11 files, 216 tests, including `audit-dec30-followups.test.mjs` and DigiCert/FreeTSA fixtures) — **216/216 PASSED**
- `npm run db:migrate` against local Postgres 17 (`scopeflow-pg`) — **42/42 migrations PASSED** (including `0043_audit_followups.sql`)
- Direct DB/route smoke checks against Postgres 17 — **ALL 7 PASSED** (`0043 delete_project_tombstone`, `0043 ws08_close_account`, `side-files` 421, `billing` `out_of_order`, `reconcilePayments` second capture, `verifyCode` 429 `otp_locked`, `sendReminders` queued bookkeeping)
- Local VM limitations (covered by CI Steps 10 & 12 instead): `apt-get` HTTP 530 blocked installing `poppler-utils`, and outbound `fonts.googleapis.com` HTTP 400 blocked local `next build`. Both **passed** in CI run `52909898162`.
