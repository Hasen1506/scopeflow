# Deploy ContractLock to Render with Neon and Firebase

ContractLock runs as a Node 24 / Next.js web service. PostgreSQL (Neon here; any
PostgreSQL 15 or later works) stores projects, immutable versions, review links,
sessions, API tokens, request counters and ledger entries. Firebase Authentication
proves who an owner is, once, on the sign-in pages; the server then issues its own
revocable session cookie. Clients use their private review links and have no accounts.

## Prepare Neon

1. Select the Neon project and branch you want to use for ContractLock. Prefer a
   separate branch/database for development and testing.
2. From **Connect**, copy the pooled PostgreSQL connection string, including its
   database role and password. Store it as `DATABASE_URL` in Render's secret
   environment settings. The app verifies TLS, supports SCRAM channel binding, and uses unnamed queries
   for compatibility with Neon's pooler.

## Prepare Firebase Authentication

1. Create a Firebase project (or use the one in `firebase-applet-config.json`) and put its
   web config in that file. The web API key in it is an identifier, not a secret; restrict
   it to your domains and to the Identity Toolkit API in Google Cloud.
2. Enable the **Email/password** and **Google** sign-in providers.
3. Under **Authorized domains**, add the host in `APP_URL`. The confirmation and
   password-reset emails link back to it.
4. Optional: give the server Google credentials (`GOOGLE_APPLICATION_CREDENTIALS`, or the
   service's own identity on Cloud Run) with permission to delete users. Without them an
   account deletion still removes all data and sessions, and the page says the login stays.

How sessions work: the browser exchanges a Firebase ID token for an opaque, HttpOnly cookie
at `POST /api/auth/session`. Only its SHA-256 is stored (`scopeflow.web_sessions`), it ends at
sign-out, "sign out everywhere", a disabled login or account deletion, and no Firebase token
stays in the browser. An `Authorization` header is only ever an API key or an OAuth token.

## The database schema

The application tables are created in the `scopeflow` schema; the migrations
do not touch other schemas. Use a database role with
permission to create/own the application schema and tables. The app queries
PostgreSQL on the server and enforces account ownership in its API; no direct
browser database credentials or Neon Data API permissions are needed.

## Create the Render service

Push this change to your GitHub repository, then create a Render Blueprint from
the repository using [render.yaml](../render.yaml). Alternatively, create a
**Node web service** with the following settings:

| Setting | Value |
| --- | --- |
| Plan | **Starter** (no spin-down; WS-10 H15, cost in [DEPLOY.md](DEPLOY.md)) |
| Build command | `npm ci --include=dev --include=optional && npm run build:capped && npm prune --omit=dev` |
| Pre-deploy command | `npm run db:migrate:deploy` (owner role, `DATABASE_MIGRATION_URL`) |
| Start command | `npm start` (never migrates) |
| Health check | `/api/health` |
| Node version | Pinned in `.node-version` to 24.19.0 |

Render supplies `PORT`; Next listens on `0.0.0.0` and uses that port. The
Blueprint (WS-10) puts the web service on Render's **Starter** plan: the free plan
spins down when idle, and its cold starts broke MCP clients and review links. The
build runs with a 460 MB heap (`build:capped`, L10) so it fits a 512 MB instance
(it skips only Next's in-build type check; `npm run typecheck` gates CI first),
and dev dependencies are pruned from the runtime image after the build. Neon's
free plan is also subject to its current storage, compute, and authentication
limits. Check each provider's dashboard/pricing before choosing production capacity.

### Cron services (WS-10 H15, M31)

The Blueprint defines four separate Render cron jobs, each one process running
`node scripts/cron.mjs <job...>` and recording every job in `scopeflow.cron_runs`
(start, end, status, exit code):

| Cron service | Jobs | Notes |
| --- | --- | --- |
| retention | `retention`, `heads`, `housekeeping` | daily; `heads` publishes the signed ledger-head digest (`/api/heads/<date>`) |
| reminders | `reminders` | every 4 h, sends only between 8:00 and 20:00 in the project's time zone; mail failures never stop the other jobs |
| reconcile | `reconcile` | every 6 h; no mail dependency |
| check-models | `check-models`, `analytics` | model availability, optional PostHog export |

`/api/readiness` (operator token) shows each job's last run, staleness and failures.

### Database roles (WS-10 C7)

| Variable | Role | Used by |
| --- | --- | --- |
| `DATABASE_MIGRATION_URL` | the table owner (Neon's owner role) | `preDeployCommand` only |
| `DATABASE_URL` | a login role in `scopeflow_app` (no ownership, no TRUNCATE/TRIGGER, no DELETE on the ledger) | the web service and crons |

Migration `0016` creates the `scopeflow_app` group. Create the login role once
(`CREATE ROLE scopeflow_runtime LOGIN PASSWORD '<generated>' IN ROLE scopeflow_app;`)
and switch `DATABASE_URL` to it only after account deletion and draft expiry use
`scopeflow.delete_project_tombstone` (WS-08); see [ws-10.md](ws-10.md) for the order.

Set these values securely in the Render service:

| Variable | Where it comes from |
| --- | --- |
| `DATABASE_URL` | Neon's pooled PostgreSQL connection string; secret |
| `APP_URL` | The canonical public origin, `https://contractlock.ai.studio`. `sync: false` in the Blueprint: set it in the dashboard, never in render.yaml (H16). No path. Used for links, the OAuth issuer and the MCP resource. Any other public host (for example `scopeflow-qnng.onrender.com`) gets 308 to it for pages and well-known documents and 421 with `canonical_url` for API/MCP calls; health checks and webhooks are answered on any host. |
| `DATABASE_MIGRATION_URL` | Owner-role connection string for migrations (C7); secret. |
| `SCOPEFLOW_TRUSTED_PROXY` / `SCOPEFLOW_TRUSTED_HOPS` | `cloudflare` / `1` (H3): the client address is `cf-connecting-ip` from a Cloudflare edge, else the right-most X-Forwarded-For hop Render appended. Never the left-most value. |
| `SCOPEFLOW_ADMIN_TOKEN` | Operator token for `/api/readiness`, `/api/analytics` and the cron callbacks (falls back to `SCOPEFLOW_CRON_SECRET`). |
| `SCOPEFLOW_TSA_URL` | RFC 3161 timestamp authority; the Blueprint defaults to DigiCert, `http://timestamp.digicert.com`, as the app does. A service made from an older Blueprint has FreeTSA here until the Blueprint is synced; its stamps count only with FreeTSA's certificate in `SCOPEFLOW_TSA_CA`. |
| `SCOPEFLOW_ENCRYPTION_KEY` | 32-byte base64 key-encryption key for secrets at rest (`lib/crypto-box.ts`). |
| `SCOPEFLOW_ANALYTICS`, `POSTHOG_KEY`, `POSTHOG_HOST` | Product analytics (SF-14): `on`/`off`; optional PostHog EU export. |
| `SCOPEFLOW_SIGNING_SECRET` | Random value of at least 32 characters (`openssl rand -base64 48`); the Blueprint generates it. Seeds the Ed25519 key that signs client decisions and ledger entries. Keep it stable; when rotating, put the old value in `SCOPEFLOW_SIGNING_SECRET_PREVIOUS` (comma-separated) so old records still verify. Without it production reports 503 `signing_not_dedicated`. |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Optional, build-time. A role address (for example `support@your-domain`) shown on Support, Privacy, Terms and Data controls. When unset, pages link to the Support page instead of a personal inbox. |
| `PG_POOL_MAX` | Optional. PostgreSQL client pool size (default 15, 2-100). Use Neon's pooled connection string. |
| `OAUTH_CIMD_HOSTS` | Optional. Comma-separated hosts whose OAuth Client ID Metadata Documents are trusted (default `chatgpt.com`). Set to an empty string to rely on dynamic client registration only. |
| `NODE_ENV` | `production`; set by the Blueprint |
| `RESEND_API_KEY` | Optional. A [Resend](https://resend.com) API key (secret). Together with `SCOPEFLOW_MAIL_FROM` it lets **Send for signature** email the review link to the client email saved on a project. Without both, nothing is emailed and the workspace offers **Copy link** and **Open in mail app** (`mailto:`) instead. |
| `SCOPEFLOW_MAIL_FROM` | Optional. The sender, on a domain verified in Resend, for example `ContractLock <scopes@your-domain>`. Required with `RESEND_API_KEY`. |
| `SCOPEFLOW_MAIL_REPLY_TO` | Optional. Reply-To address for those emails (for example your own inbox), so client replies reach you. |

### Why APP_URL matters (the "Origin not allowed" outage)

`next start --hostname 0.0.0.0` makes `request.url` inside route handlers look like
`http://0.0.0.0:<PORT>`. Earlier builds compared the browser's `Origin` header with
`APP_URL || request.url`, so a missing or mistyped `APP_URL` rejected every sign-up,
password reset and token request with "Origin not allowed." The guard now accepts the
canonical origin (`APP_URL`) and the request's own forwarded origin
(`X-Forwarded-Proto` + `X-Forwarded-Host`/`Host`), which a cross-site page cannot forge
together with its `Origin`. Still set `APP_URL` exactly: links in MCP responses and
OAuth metadata are built from it.

Never commit real values or paste database passwords or signing secrets into chat.

Migrations run once per deploy in Render's pre-deploy step (`npm run
db:migrate:deploy`, owner role), never at startup (WS-10 OP-02). They take a PostgreSQL advisory lock, record checksums, and commit
atomically; repeated starts safely skip already-applied migrations. A failed
migration stops startup. Existing application writes are transactional and
serialized only where they must be: per project (revisions, client decisions,
ledger entries) and per owner (project creation cap, account deletion), using
transaction-scoped advisory locks keyed by that id. Reads that need a coherent
view run as REPEATABLE READ READ ONLY snapshots without locks. Migration
`0001_integrity_oauth.sql` adds triggers that make decided versions and ledger
entries immutable. Since migration `0016` (C7) the transaction-local bypass works
only for the table owner, that is inside SECURITY DEFINER functions such as
`scopeflow.delete_project_tombstone`, and the runtime role cannot disable
triggers; run the app as the `scopeflow_app` login role and migrations as the owner.

The current checked-in migration chain lives in `db/migrations`. Legacy SQLite
migrations in `drizzle` are retained only for historical regression tests.
Write a schema change as a new numbered SQL file in `db/migrations`; never edit one
that has been applied (their checksums are recorded).

## Projects: archive, delete and client email

* **Archive** (owner, confirmed in a dialog) hides a project from the list and
  blocks new versions and ledger entries until it is restored. Nothing a client
  signed changes: versions, decisions, signatures, ledger entries and review
  links stay as they were, so receipts keep verifying. `PATCH /api/scopes/{id}`
  with `{"archived": true|false}`.
* **Delete project** (signed-in website owner only, type `DELETE` to confirm) is
  allowed only while the project carries no client evidence: every version is
  still awaiting review and there are no ledger entries. Projects a client has
  approved or answered can only be archived (full account deletion still removes
  everything). Migration `0002` enforces the same rule in the SF-04 triggers: the
  per-project bypass can remove only pending versions and never ledger entries;
  only account deletion (which also sets `scopeflow.account_delete`) can remove
  decided versions and ledger entries. `DELETE /api/scopes/{id}` with
  `{"confirmation":"DELETE"}`; it answers 409 `has_client_evidence` otherwise.
* **Client email** is optional project metadata, private to the owner. It is not
  part of the signed scope content, so correcting it never creates a version.
  **Send for signature** (`POST /api/scopes/{id}/send` with `{"version": n}`,
  website session only, like review links) emails the latest pending version's
  link when `RESEND_API_KEY` and `SCOPEFLOW_MAIL_FROM` are set, and otherwise
  returns the link plus a `mailto:` URL for the copy-link / mail-app fallback.

## Verify the deployed app

1. `/api/health` must return HTTP 200 with `{"status":"ok"}`. It checks that the
   database is reachable and, in production, that signing uses a dedicated
   secret (503 `signing_not_dedicated` otherwise, M30). Then
   `curl -H "Authorization: Bearer $SCOPEFLOW_ADMIN_TOKEN" https://contractlock.ai.studio/api/readiness`
   must show no `fail` (mail, inbound, webhooks, crons, TSA, models, DB role).
2. Create a fictional account at `/auth/sign-up`, verify its email as configured,
   sign in at `/auth/sign-in`, and test the password-reset email flow.
3. Save a fictional scope, open its review link while signed out, approve it,
   then verify the immutable history and ledger in the owner's account.
4. Sign in with a second account and confirm it cannot read the first account's
   projects. Sign out and verify protected requests reject the old session.
5. Create/revoke an account API token from `/connect`. The REST API and `/mcp`
   accept `Authorization: Bearer <your ContractLock token>`. Never give a connector
   your database password or signing secret.
6. Connect ChatGPT (or MCP Inspector) to `https://<your origin>/mcp`. It discovers
   `/.well-known/oauth-protected-resource`, registers itself (DCR, or CIMD for
   `chatgpt.com`), sends you to `/oauth/authorize` to sign in and allow access,
   and exchanges the code with PKCE. Disconnect apps from `/connect`.

The automated local runner refuses remote databases and hosts. Do not point it
at Neon production: it deletes fictional account data and resets request
counters. Test the live deployment manually using disposable fixtures.

## Local development and automated tests

For your own Neon development branch, copy `.env.example` to `.env.local`, fill
in its values securely, and run:

```sh
npm ci --include=dev --include=optional
npm run db:migrate
npm run dev
```

The full automated workflow uses a **dedicated local PostgreSQL database** and
a localhost stand-in for Firebase Authentication. The server accepts its unsigned tokens only
when `FIREBASE_AUTH_EMULATOR_HOST` is set and `APP_URL` is localhost; with any other
`APP_URL` sign-in is refused and `/api/health` answers 503 `auth_emulator_enabled`. Use Docker to start PostgreSQL:

```sh
docker run -d --name scopeflow-render-pg \
  -p 127.0.0.1:55432:5432 \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=scopeflow_test postgres:17
```

For this disposable setup only, put these values in an ignored `.env.local`:

```dotenv
DATABASE_URL=postgresql://postgres@127.0.0.1:55432/scopeflow_test
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:55433
NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR=http://127.0.0.1:55433
SCOPEFLOW_SIGNING_SECRET=<a local random value of at least 32 characters>
APP_URL=http://localhost:5173
```

In separate terminals, run `node tests/support/firebase-auth.mjs` and
`npm run dev`. Then run `npm run db:migrate`, `npm run typecheck`, and
`npm run test:local`. The fixture service uses in-memory accounts and never
sends email; live Firebase confirmation and reset emails must be tested separately.
Build with `npm run build` (CI uses `npm run build:capped`), and test the production server with
`PORT=5173 npm start` after stopping the dev server.

## Existing data and integrations

This deployment creates the PostgreSQL schema but does not export or move data
from a deployed Cloudflare D1 database. Existing platform account identifiers
also differ from Firebase user IDs. If you have existing customers/data, plan a
separate export/import with explicit account mapping and test it before switching
the public domain. This migration does not delete or modify a remote D1 site.

Billing is still disabled. Optional social-login providers (with their callback integration), branded domains,
email branding, backups, monitoring, and paid capacity can be configured after
the basic deployment works. Historical submission/scale documents describe the
earlier Sites deployment and are not Render setup instructions.
