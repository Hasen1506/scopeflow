> **History.** This describes the October 2026 deployment on Render with Neon Auth. Sign-in has since moved
> to Firebase Authentication; see [render-deployment.md](render-deployment.md) for the current set-up.

# ContractLock live configuration

Configured 4 October 2026. Secrets are held only in Render Environment settings.

| Resource | Value |
| --- | --- |
| Neon project | `Scopeflow` (ID in the Neon dashboard) |
| Region | AWS Singapore |
| Production branch | production branch (ID in the Neon dashboard) |
| Development branch | development branch (ID in the Neon dashboard) |
| Database | `neondb` |
| Render service | `scopeflow` (ID in the Render dashboard) |
| Public origin | `https://scopeflow-qnng.onrender.com` |

Production uses the pooled PostgreSQL connection in server-only DATABASE_URL. Neon Better Auth is enabled on that branch, with email/password signup and Neon's shared email provider. The exact Render HTTPS origin is registered as a trusted origin. Render stores NEON_AUTH_BASE_URL, a stable random NEON_AUTH_COOKIE_SECRET, APP_URL (must be exactly `https://scopeflow-qnng.onrender.com`), SCOPEFLOW_SIGNING_SECRET and NODE_ENV=production. Infrastructure IDs are kept in the provider dashboards, not in this repository. No database password or cookie secret belongs in source control.

Startup runs `npm run db:migrate && npm start`. All six application tables were initialized in the `scopeflow` schema, separate from the managed `neon_auth` schema. Render and Neon are co-located in Singapore and use free plans. The development branch was created before application writes and is isolated from production.

Verified: live Render deployment, app homepage, GET /api/health returned 200 with status ok, GET /api/auth/get-session returned 200 with null for an anonymous request, Neon Auth email/password configuration and trusted origin. No sign-up, verification/recovery email, saved-scope or client-approval walkthrough was performed on the live app.

This is a new Render deployment. It does not migrate historical Cloudflare D1 data or remap prior platform identities. Existing external sites and domains were not changed. See render-deployment.md before any historical customer migration.
