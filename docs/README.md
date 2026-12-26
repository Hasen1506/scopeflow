# Which of these documents to trust

ContractLock was called ScopeFlow, then TermsLock. The database schema, environment variables and the strings inside
signed records keep the first name on purpose: changing them would stop existing records from verifying.

**Current** (kept in step with the code)

- [record-format.md](record-format.md): the signed record, for anyone who wants to check one without this app
- [DEPLOY.md](DEPLOY.md), [render-deployment.md](render-deployment.md), [neon-live-configuration.md](neon-live-configuration.md): running it
- [money-and-terms.md](money-and-terms.md), [deposits.md](deposits.md), [receipts.md](receipts.md), [client-otp.md](client-otp.md), [templates-and-ai.md](templates-and-ai.md): how features behave
- [testing.md](testing.md), [retention-and-wording.md](retention-and-wording.md), [contracts.md](contracts.md), [integration.md](integration.md)
- [audit-2026-12.md](audit-2026-12.md): the last full audit

**History** (true when written; read the code before relying on them)

- `ws-01.md` to `ws-10.md`: work notes from the ten October workstreams
- `research-2026-09-21.md`, `pricing-economics.md`, `review-scale-readiness.md`, `plan-scope-ledger.md`, `scope-creep-radar.md`, `IDEAS.md`: early research and plans. They mention Cloudflare D1 and Sites, which the app no longer uses.
- `submission.md`: the connector review package for version 0.3.1
