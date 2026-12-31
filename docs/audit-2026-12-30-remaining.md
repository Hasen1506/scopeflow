# ScopeFlow / ContractLock — Remaining Fixes, Deferred Items & Deploy Handoff (2026-12-30)

Snapshot recorded when pausing work right after opening [PR #97](https://github.com/Hasen1506/scopeflow/pull/97).

## 1. Current State

| Item | State |
| --- | --- |
| Branch | `fix/audit-dec29-followups` (branched from `main` @ `9a2ca18`) |
| Latest fix commit | `92460ff` (`64 files changed, 1101 insertions(+), 213 deletions(-)`, including new `db/migrations/0043_audit_followups.sql`, `tests/property/audit-dec30-followups.test.mjs`, and `tests/live/audit-dec30-followups.test.mjs`) |
| Open PR | https://github.com/Hasen1506/scopeflow/pull/97 |
| CI run | `52909898162` (at pause time: **Steps 1–15 passed**, including `typecheck`, `lint`, `test:props` with `poppler-utils`, `test:coverage`, `build:capped`, `db:migrate` with `0043`; **Steps 16–18** `Golden E2E`, `test:local`, and `test:live` were still `in_progress`/`pending`) |
| Live production site | https://contractlock.ai.studio — Cloud Run service `contractlock` (project `gen-lang-client-0028713952` / `662830698870`, region `asia-southeast1`), revision **`contractlock-00003-jlz`** serving 100% traffic on image `gcr.io/gen-lang-client-0028713952/contractlock:9a2ca18` |
| Production DB (Neon) | `ep-misty-grass-az4nvnp6-pooler.c-3.ap-southeast-1.aws.neon.tech` (`/neondb`, user `neondb_owner`), at `41/41` migrations (`0000`–`0042`). **`0043_audit_followups.sql` has NOT been applied to Neon yet.** |
| Existing Cloud Run Job | `contractlock-db-inspect` in `asia-southeast1` (reuse to apply `0043_audit_followups.sql` via `node scripts/migrate.mjs`; do NOT delete without confirmation) |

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
   - Build & push `gcr.io/gen-lang-client-0028713952/contractlock:<merged-sha>` via `gcloud builds submit --quiet --project=gen-lang-client-0028713952`.

4. **Apply migration `0043_audit_followups.sql` to Neon PostgreSQL:**
   - Update/run Cloud Run Job `contractlock-db-inspect` in `asia-southeast1` using the **new image** with `scopeflow-database-url` mounted from Secret Manager and command `node scripts/migrate.mjs` so `scopeflow._migrations` records the exact checksum.
   - `0043_audit_followups.sql` is idempotent (`CREATE OR REPLACE FUNCTION` + `GRANT EXECUTE` to `scopeflow_app`).
   - Confirm `42/42` migrations applied (`0000`–`0043`).

5. **Redeploy Cloud Run service `contractlock` to the new image:**
   - Preserve all existing settings:
     - Region: `asia-southeast1`, project: `gen-lang-client-0028713952`
     - Env vars: `APP_URL=https://contractlock.ai.studio`, `NODE_ENV=production`, `SCOPEFLOW_TRUSTED_HOPS=1`, existing `GEMINI_API_KEY`
     - Secret Manager mounts: `scopeflow-database-url`, `scopeflow-signing-secret`, `scopeflow-encryption-key`, `scopeflow-admin-token`
     - Preserve `managed-by: google-ai-studio` annotations/labels
   - Never print raw secrets or `signIn.hashConfig.signerKey`.

6. **Verify live production after deploy:**
   - `GET https://contractlock.ai.studio/` → `200` (stays on `.ai.studio`)
   - `GET https://contractlock.ai.studio/auth/sign-in` → `200`
   - `GET https://contractlock.ai.studio/api/health` → `200` `{"status":"ok","signing":"dedicated"}`
   - `GET https://contractlock.ai.studio/api/auth/session` → `200` `{"user":null}`
   - `POST https://contractlock.ai.studio/api/jobs/tick` (with admin/cron token) → `204`
   - Verify no 5xx or migration errors in Cloud Run logs.

7. **Local cleanup (optional):**
   - Stop/remove local Docker container `scopeflow-pg` and `/tmp/contractlock-build`.
   - Leave Cloud Run Job `contractlock-db-inspect` and `ai-studio-b4113e31` intact unless the owner explicitly confirms deleting them.

---

## 3. Small Minor Code Follow-ups Not Yet Fixed (Low Priority)

- **`lib/payment-record.ts:98` (duplicate + foreign currency retry message):** On `if (already)`, `tell(...)` passes `second ? 'duplicate' : ...` even when `order.currency !== event.currency || content.currency !== event.currency`. On a retry of a foreign-currency second capture whose alert/excess entry was missing, the reason tag records `'duplicate'` instead of `'currency_mismatch'`. (The initial write at line 150 and note at line 169 already handle this properly.)
- **`app/api/scopes/[id]/route.ts:126,132` (concurrent `legal_hold_reason` clear race):** When an API key sends `legal_hold_reason: ""` with `legal_hold` omitted, adding `AND NOT legal_hold` to the conditional `UPDATE` prevents clearing the note if the website owner turns `legal_hold: true` on in the same instant. (Currently checked against `current.legal_hold` before the locked `UPDATE`.)
- **`tests/live/audit-dec30-followups.test.mjs:189` (cleanup):** Test 7 sets `UPDATE scopeflow.business_profiles SET auto_remind_days=NULL` and does not restore prior values. No other live test currently uses `auto_remind_days`, but saving/restoring keeps tests isolated.
- **`SCOPEFLOW_SIGNING_SECRET_PREVIOUS` (operational check):** If the 5 pre-existing projects in Neon (`projects: 5, versions: 5, ledger_entries: 6`) were signed with an older signing secret before `scopeflow-signing-secret` was provisioned in Secret Manager, set `SCOPEFLOW_SIGNING_SECRET_PREVIOUS` (comma-separated) or `SCOPEFLOW_SIGNING_RETIRED_KEYS` so those older records continue to verify as trusted.

---

## 4. Deferred "Left open" Items (Owner / CA / Specialist Decisions Required)

These are intentionally **not** changed in PR #97 because they require product, legal, tax/CA, or format-versioning decisions (matching `docs/audit-fixes/*.md`):

| ID | Area | What remains open |
| --- | --- | --- |
| `MON-04` | GST / Export wording | `"Outside India (export)"` still prints export/LUT wording even though `forex_confirmed` has no UI field. Needs owner + CA decision to add a per-project checkbox (`paid in foreign currency, or in INR as RBI allows`) before enforcing `forex_confirmed`. |
| `MON-PAY-17b` | GST / Foreign currency | An Indian buyer paying in USD is billed as a zero-rated export. Tax rule decision for owner + CA (e.g., sell INR only to buyers with an Indian state/GSTIN). |
| `LEFT-2` | GST / Refund vouchers | No GST refund voucher document is generated when an advance is refunded. Needs CA-approved wording before adding a new document type. |
| `MON-19` | Invoice numbering | `_` is still allowed in invoice number prefixes (even though the error message names only `-` and `/`) so existing saved profiles do not break. Decide with CA whether to disallow `_` for new prefixes only. |
| `AGR-01` (tax rate change) | Retainers | Changing tax rate on a new retainer version displays earlier months under the new version's rate (issued invoices keep their own). Decide with CA whether per-month rates are needed. |
| `AGR-01` (retainer → fixed) | Retainers | Replacing a retainer with a fixed-price version treats the fixed price as replacing everything (earlier months not rolled in). Owner choice (recommended: keep as-is, start a new project for fixed-price work). |
| `REC-12` | Public record format | Countersignature removal cannot be detected **without** `--earlier-copy` because the sealed count does not cover countersignatures. Requires a new version of the public record format. |
| `SEC-05` | Inbound email auth | With no DMARC header present, an SPF/DKIM pass still counts even if it belongs to another domain than `From`. Requiring DMARC is stricter but holds more legitimate mail for manual release; decide once production mail provider is finalized. |
| `JOB-12d` | Amazon SES webhook | Reports are checked via URL token only, not SNS X.509 signature. Recommended: set `SCOPEFLOW_SES_WEBHOOK_TOKEN` and `SCOPEFLOW_SES_SNS_TOPIC_ARN`, and add SNS signature verification if SES becomes primary provider. |
| `JOB-12e` / `SEC-13` | SES secret fallback | Without `SCOPEFLOW_SES_WEBHOOK_TOKEN`, SES still accepts the Postmark secret as a compatibility bridge. Remove once SES token is set. |
| `SEC-13` | CSP | `'unsafe-inline'` remains in CSP (tracked outside code-only quick fixes). |
| `PDF-06` | PDF / RTL | PDF layout is LTR only; Arabic/Hebrew/Urdu have no bundled font and print `?` with the unprintable warning note. |
| `I18N-02` | Localization | 11 owner/public pages have no translations yet (recommended order: settings, plans, templates, help). |
| `I18N-03` | Localization | Owner UI currently supports English, Hindi, and Tamil only (no RTL). |
| `ARC-05` | Legacy code | `drizzle/` and `legacy-d1-migrate.mjs` are intentionally retained for `tests/review-regressions.mjs`. |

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
