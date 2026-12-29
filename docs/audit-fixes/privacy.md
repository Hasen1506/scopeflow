# Audit of 2026-12-29: sign-in, tokens, uploads, API boundaries and privacy

Tests named below are in `tests/property/audit-dec29-privacy.test.mjs` (P) and `tests/ws-audit-dec29-privacy.mjs` (S, needs the server).
Every test of a "Fixed" row fails without the fix, except where the row says so.

| ID | What | Verdict | Proof |
|---|---|---|---|
| SEC-02 | `ws08_close_account` leaves `oauth_grants`, `otp_spend`, `inbound_quarantine`, `inbound_allow` | Handled in the record area (migration 0037) | not in this branch |
| SEC-02 | E-mail address or phone in old `review_otps` rows never deleted | Fixed: the housekeeping job deletes codes after 30 days, except on legal hold. What a decision needs is in the decision itself | S "SEC-02: old one-time codes…" |
| SEC-03 | A 100 KB PNG unpacks to 100 MB | Fixed: unpacking stops at the size the picture's header needs | P "SEC-03: a small PNG…", S "SEC-03: the logo address…" |
| SEC-03 | `/api/brand/<hash>` decodes and packs the picture again on every request, with no limit | Fixed: it serves the saved bytes; 600 requests a minute per address (mail services fetch for many readers) | P "SEC-03: a saved logo…", S "SEC-03: the logo address…" |
| SEC-05 | DMARC fail counted as a pass when any DKIM signature passed | Fixed | P "SEC-05: a DMARC fail…", S "SEC-05: mail that fails DMARC…" |
| SEC-05 | Results written by the sender could fill in for the receiving server's | Fixed: only the first `Authentication-Results` and `Received-SPF` count; ARC copies do not | P "SEC-05: only the receiving server's…" |
| SEC-05 (seen while fixing) | With no DMARC result at all, an SPF or DKIM pass counts even if it belongs to another domain than the From address | Left open, owner's choice. Asking for a DMARC pass is safer, but holds more genuine mail for the owner to release. Recommendation: do it once the mail provider is chosen and known to send DMARC results | – |
| SEC-06 | Many guesses at once get more than five tries per code | Not a bug: a right code is only accepted by an update that itself requires fewer than five counted tries, so a burst shares the same five | S "SEC-06: guesses sent at the same moment…" (passes before and after) |
| SEC-07 | Formula text in the dispute pack's CSV files | Fixed with the escaping the event lists already use; numbers stay numbers. The exact words are still in `records.json` | P "SEC-07…" |
| SEC-08 | The client's review link was sent to the eSign provider | Fixed: the provider sends the signer to a new plain page, `/esign/done` | S "SEC-08: the eSign provider…" |
| SEC-08 | `publicOrigin()` ignored | Fixed: used for the callback and return address | same test |
| SEC-08 | Signing address not checked for https | Fixed | P "SEC-08: a signing address…" |
| SEC-08 | HMAC-SHA1 on the provider's callback | Not a bug: the provider decides how it signs, and the known SHA-1 collision attacks do not break HMAC | – |
| SEC-09 | Owner routes that still opened a project of a closed account: send, inbound, export, dispute-pack, ledger, radar, notifications, insights, rate-card quote | Fixed: all of them use the one condition the other routes use, `owner_deleted IS NULL` | S "SEC-09: a project of a closed account…", "SEC-09: the price list…" |
| SEC-09 (not listed) | The same gap in periods, refunds, overview, share, payment claims (list and decision), draft deletion, project mode and the radar's price examples | Fixed the same way. The audit export lists closed projects on purpose and is unchanged | same tests (overview, share, mode and price examples: same condition, no test of their own) |
| SEC-09 | Payment claim accepted on a closed account | Fixed: 409 `account_closed` | S "SEC-09: a project of a closed account…" |
| SEC-10 | Reserved app names with look-alike letters | Fixed: look-alikes from other alphabets, accents and capital I for l are read as the eye reads them | P "SEC-10…" |
| SEC-10 | An API key can change `legal_hold` and `retention_days` | Fixed, as the owner chose: a key may place a hold and keep records longer; lifting a hold or shortening a period is refused (403 `session_required`) and is the owner's, on the website | `tests/ws-audit-dec29-stricter.mjs` "SEC-10..." |
| SEC-10 | An API key can shorten `context_retention_days`, which deletes IP addresses at once and for good | Fixed the same way, also for `draft_expiry_days` (it deletes archived drafts) and for a switch to Enterprise that would shorten the period | `tests/ws-audit-dec29-stricter.mjs` and P "SEC-10..." |
| SEC-11 | Dispute pack holds up to 100 MB in memory, 20 a minute | Fixed: one at a time per account and ten a minute. The pack is still put together in memory; streaming it would be a larger change | P "SEC-11: packs of one account…", S "SEC-11: an account asks for only so many…" |
| SEC-11 | Workspace text placed in the AI's instructions | Fixed: it travels beside the question, marked as data | S "SEC-11: workspace text…" |
| SEC-11 | No `maxOutputTokens` in the chat | Fixed: 16,000, which leaves room for a whole agreement | same test |
| SEC-11 | A request that is refused still uses up the day's AI allowance (chat and extract) | Fixed: counted just before the model is asked | S "SEC-11: only a question that reaches the model…" |
| VSYS-03 | Side-record routes do not check `scopes:write` | Fixed, though it could not be used: OAuth tokens are accepted only at `/mcp`, which has no side-record tools, and API keys always hold both scopes | P "VSYS-03…" |
| SEC-12 | NUL character in an object key | Fixed | P "SEC-12: a NUL character…" |
| SEC-12 | Routes that skip `parseJson`: ai/chat, ai/extract, draft, profile/brand, oauth token and revoke, oauth/register | Fixed | S "SEC-12…" (draft: same call, not tested on its own) |
| SEC-12 | inbound/email and whatsapp/webhook (and mail/events) skip `parseJson` | Fixed differently: the NUL is left out, because a refused message would only be sent again | P "SEC-12: a NUL character…", S "SEC-05…" |
| SEC-12 | `lib/oauth.ts` "crashes" on JSON `null` | Not a bug for a caller: the token and revoke routes already answered 400. The reader now refuses anything that is not an object | P "SEC-12: a token request…" |
| SEC-13 | `%E0` in OAuth Basic credentials gives a server error | Fixed: 401 `invalid_client` | P and S "SEC-13: malformed…" |
| SEC-13 | Client address with a password in it accepted | Fixed | P "SEC-13: a client address…" |
| SEC-13 | `cimdCache` grows without end | Fixed: 100 entries | same test |
| SEC-13 | Cloudflare with `HOPS=0` trusts `cf-connecting-ip` | Not a bug: this is the documented setting for Cloudflare Tunnel, where nothing else can reach the app, and an existing test fixes it. It must not be used without the tunnel | – |
| SEC-13 | Any `*.run.app` host skips the canonical-host check | Not a bug: Google only delivers hosts of this very service to it, and the app cannot know their names in advance | – |
| SEC-13 | `verifyIdToken` without `checkRevoked` | Not a bug: only a sign-in less than ten minutes old is accepted, after which the app's own session counts. The check needs a Google service credential, and without one it would stop every sign-in | – |
| SEC-13 | One-time-code limits treat `A@x` and `a@x` as two addresses | Fixed, with an index (migration 0038) | S "SEC-13: the daily limit on codes…" |
| SEC-13 | Kept-file limit can be passed by uploads at the same moment | Fixed: checked again under a lock | S "SEC-13: uploads at the same moment…" |
| SEC-13 | SES webhook accepts the Postmark secret | Left open, owner's choice: kept on purpose so existing subscriptions go on working. Recommendation: set `SCOPEFLOW_SES_WEBHOOK_TOKEN`; the fallback then no longer applies | – |
| SEC-13 | WhatsApp `hub.verify_token` compared with `===` | Fixed: constant-time comparison | S "SEC-13: the WhatsApp subscription check…" (guards the behaviour; timing cannot be tested) |
| SEC-13 | No limit on overview, insights, analytics, share (GET, PATCH) | Fixed with the account's usual limits | S "VER-02, SEC-13…" (two tests) |
| SEC-13 | No limit on `/mcp` tool calls | Fixed: the account's read limit (300 or more a minute) | S "SEC-13: tool calls…" |
| SEC-13 | `DELETE /api/oauth/grants` works without an `Origin` header | Not a bug: a browser always sends `Origin` with a DELETE, so a request without one cannot be another site using somebody's cookie. Every other route works this way | – |
| SEC-13 | `review-link` ignores an `Authorization` header and uses the cookie | Fixed: 401 | S "SEC-13: a request that brings a token…" |
| SEC-13 | CSP keeps `script-src 'unsafe-inline'` | Left as it is: Next.js writes inline start scripts, and most pages are built in advance, so a nonce would mean building every page on each request. Worth its own project, not a quick fix | – |
| SEC-13 | CSP allows localhost in `form-action` | Not a bug: apps on the user's own computer get their OAuth answer there (RFC 8252) | – |
| SEC-13 | MCP answers could hold GSTIN, address or UPI details | Fixed | P "SEC-13: tax, address…" |
| SEC-13 | An older link shows the replaced link of the newer version | Fixed: a link that was replaced on purpose is not shown to holders of older links, and a replaced or withdrawn link leads to nothing newer. The page still says that a newer version exists | S "SEC-13: replacing a link…" |
| SEC-13 | `ai/chat` answers 200 when signed out | Not a bug: the advisor page opens without an account and loads an empty history; asking still needs a sign-in | – |
| SEC-13 | Account notice and statement do not know replaced links | Fixed, and the client's invoice PDF, which had the same gap | S "SEC-13: a replaced link of an agreed version…" |
| SEC-13 | The proxy skips `api/esign/` | Not a bug: it is the provider's callback, and its MAC is checked | – |
| SEC-13, VSYS-04 | The proxy skips `api/side-files`, so an API key works on another host | Fixed: the route makes the same check itself (421) | P "VSYS-04…" |
| VER-02 | No limit on `POST /api/review/<token>/cosign` | Fixed | S "VER-02: the old countersign address…" |
| VER-02 | `DELETE /api/key` | Fixed | S "VER-02, SEC-13: every signed-in change…" |
| VER-02 | `DELETE /api/payment-accounts/<id>` | Fixed | same test |
| VER-02 | `POST /api/payments/alerts/<id>` | Fixed (and it now asks for `scopes:write`) | same test |
| VER-02 | `GET` and `DELETE /api/oauth/grants` | Fixed | both "VER-02, SEC-13" tests |
| VER-02 | `GET` and `DELETE /api/ai/chat` | Fixed | both "VER-02, SEC-13" tests |
| VER-02 | `DELETE /api/account` | Fixed | S "VER-02, SEC-13: every signed-in change…" |
| VER-03 | `/cosign` pages lack `Referrer-Policy` and `X-Robots-Tag` headers | Fixed | P "VER-03…" |
| SEC-14 | Secret scan of the history | Information only: Firebase web keys are public by design | – |
