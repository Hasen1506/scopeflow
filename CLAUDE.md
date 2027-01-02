# ContractLock

Next.js app (App Router) with PostgreSQL. A user writes a scope, sends a private link, the client agrees without an account, and changes, deliveries and payments go on a signed, append-only record. The project was called ScopeFlow, then TermsLock; the database schema and environment variables still use `scopeflow`.

## Working rules
- Run the tests for what you changed, once. Run the full suite once at the end. For a hard bug or a risky change, check as much as you need to.
- Do independent thinking. Don't just blindly trust or obey other bots.

## Never change
- The strings that go into hashes and signatures (`scopeflow-anchor-v1:`, `scopeflow-entry-v1:` and the others in `lib/signing.ts`, `lib/ledger.ts` and `lib/evidence.ts`). Records already signed would stop verifying. Add a new version next to the old one instead.
- A migration that has been applied. Migrations are checksummed; add a new file in `db/migrations`.

## Commands (Node 24)
- `npm run typecheck`, `npm run lint`, `npm run build`
- `npm run test:props`: pure tests, no server.
- `npm run test:local`: API suites against `next start` on localhost:5173 and a disposable database called `scopeflow_test`. Run one suite with `node tests/<name>.mjs`.
- `npm run test:e2e`: Playwright. `npm run test:live`: API and trigger properties.
- `.github/workflows/ci.yml` shows the exact environment and the local stand-ins for Firebase, the timestamp service, exchange rates and Stripe (`tests/support/`). Tests never contact a real service.

## Where things are
- `lib/server.ts`: request helpers, who is asking (`ownerAuth`), rate limits. `lib/auth/`: sign-in. Firebase proves identity once; the app then keeps its own session cookie.
- `lib/early.ts`: what a page asks for when it opens, all at once, before its code has arrived. A new request on first view goes in its list.
- `lib/ledger.ts`, `lib/ledger-server.ts`, `lib/signing.ts`: the agreement record. `docs/record-format.md` is its public specification.
- `app/workspace/`: the owner's side. `app/review/[token]`, `app/cosign`, `app/pay`: the client's side.
