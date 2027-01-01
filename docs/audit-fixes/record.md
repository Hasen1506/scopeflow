# Audit of 29 December 2026: the signed record

Pure tests (P) are in `tests/property/audit-dec29-record.test.mjs`, server tests (S) in `tests/ws-audit-dec29-record.mjs`. Every test named below starts with its audit ID. Run against the old code all 13 server tests fail, and 16 of the 19 pure tests; the other three pin what was already right (tokens of real authorities, elliptic-curve tokens and honest record files keep verifying). Migration: `0037_audit_record.sql`. No string that is hashed or signed was changed, and the record format is the same; `docs/record-format.md` only says more exactly what the checker does.

| ID | What | Verdict | Proof |
|---|---|---|---|
| REC-01 | A forged TSTInfo in an unsigned part of a genuine token was read as its date | Fixed: one function reads every part from its fixed place, for reading and for checking | P "REC-01: a date written into an unsigned part…", P "REC-01: what is read is exactly what the signature covers…" (recorded DigiCert and FreeTSA tokens) |
| REC-01 | The nonce in the reply was never checked | Fixed | P "REC-01, INF-03: an answer to another request is refused…" |
| REC-01, INF-03 | The default timestamp authority is reached over plain http | Not a bug: the token itself is signed and its certificate checked, and with the nonce and the fixed parser someone on the way can only make it fail; DigiCert offers this address over http | same test |
| REC-02 | Wrong SHA-256 stored for a signed PDF | Fixed | S "REC-02: the fingerprint of a signed PDF…" |
| REC-02 | Rows already stored with the wrong hash | Fixed when read: the receipt now computes it from the stored PDF, so old rows show the right one without being rewritten. A receipt printed earlier keeps the wrong line | S "REC-02…" (its second half) |
| REC-03 | Closing an account deleted what the client kept, asked or answered | Fixed: such a project is kept read-only, with the version the client opened, so that their link still works | S "REC-03, VER-01, SEC-02, MON-PAY-02: closing an account…" |
| REC-03 | `delete_project_tombstone` had the same gap | Fixed (`refused_ledger`) | S "VER-01, VER-04…" |
| REC-04 | Entries written without a seal when signing is off, which marks the record altered for good | Fixed at the one place every entry goes through (`appendEntries`): 503, nothing saved | S "REC-04: without the signing key no entry is written…" |
| REC-04 | What payment webhooks do then | Fixed with it: the event is kept with an alert and answered 500, and the provider's repeat or the reconcile job records it | same test |
| REC-04 | A one-time code was used up although nothing could be saved | Fixed (found on the way) | same test |
| REC-05 | A code for another action or change order could approve a change order | Fixed | S "REC-05: a code backs only the change order it was asked for" |
| REC-05 | A code asked for without naming the change order had no target | Fixed when one is waiting. When several wait and the caller names none, the code still backs exactly one change order; ContractLock's own page always names it | same test |
| REC-06 | A full record renamed to the side format was checked as less than it is | Fixed. A cut-down file is compared with the earlier copy, and the checker no longer says "nothing had been agreed" | P "REC-06…" |
| REC-07 | Contents taken out of a payment or change order still gave "verified" | Fixed: a note and "not fully verified" (the specification allows missing contents, so it is not called broken) | P "REC-07…" |
| REC-08 | The outside checker never looked at the token | Fixed: it checks fingerprint, time, certificate name and signature (RSA and elliptic curve), and says that it does not check who owns the certificate | P "REC-08…" (three tests) |
| REC-08 | `ledger:<seq>` accepted for any entry; entries of later versions counted | Fixed on the server and in the checker | S "REC-08, REC-11…", P "REC-08: a timestamp counts only…" |
| REC-09 | `--earlier-copy` skipped without a sealed count, or passed for another project with a count of 0 | Fixed | P "REC-09…" |
| REC-10 | Older decision seal + unsealed entry: note instead of failure | Fixed; checked against the server's own rule | P "REC-10: the checker and the server agree…" |
| REC-10 | The opposite: an honest record whose sealing began between two versions was called broken | Fixed (found on the way) | same test |
| REC-10 | `side.checkpoint.project_id` ignored | Fixed | P "REC-10: a side count of another project…" |
| REC-10 | Missing `decision.facts` crashed the checker | Fixed: any damaged file fails in plain words | same test |
| REC-11 | `loadSide` ignored a published list that does not verify | Fixed | S "REC-11, REC-19…" |
| REC-11 | Side timestamps handed out without checking the token | Fixed | S "REC-08, REC-11…" |
| REC-12 | A countersignature taken out of a copy goes unnoticed | Fixed against an earlier copy | P "REC-12…" |
| REC-12 | The same without an earlier copy | Fixed with version 2 of the record file: the sealed end covers countersignatures, timestamps and what was kept. Older files stay checkable | P "REC-12: what was taken out…" |
| REC-12 | The seal on a change of contact was never checked | Fixed for the client's page (`contact_history[].seal`). The owner's API still returns the raw signature, as before | S "REC-12: a rewritten change of contact…" |
| REC-13 | `side_files`: a kept file could be deleted, the table emptied, a closed account added to | Fixed. Unkept uploads are still cleared, and a file can still be taken away with an entry that says so | S "REC-13…" |
| REC-13 | New rows for a closed account in `credit_notes`, `receipt_vouchers`, `tds_credits`, `delivery_acceptances`, `payment_claims`, `refunds_pending`, `esign_records`, `version_links`, `version_link_aliases`, `contact_history` | Fixed. Updates stay possible, because a provider may still report how a refund or eSign ended | S "REC-03, VER-01, SEC-02, MON-PAY-02…" (its last part) |
| REC-13 | `milestone_schedules`, `cosign_invites` | Fixed, without an error: the client's own page writes these on first need, so a refusal would have closed the page | same test |
| REC-13 | `timestamps` | Not a bug: a timestamp is asked for after the answer was given and may arrive just after closing; only an outside authority can make one, and each is checked when read | |
| REC-14 | The certificate was matched by serial number only, ESSCertID skipped | Fixed: issuer first, and the signed certificate fingerprint must match | P "REC-14: the certificate must be the very one…" |
| REC-14 | Certificate not made only for timestamps, or not marked critical | Fixed; both recorded authorities comply | same test |
| REC-14 | SHA-1 | Fixed for new tokens. One already stored keeps verifying, so no honest record breaks | P "REC-14: a new token over SHA-1…" |
| REC-15 | PDF signing key that is not the certificate's | Fixed: the PDF stays unsigned and the log says why | P "REC-15…" |
| REC-15 | Silent fall back to a signature without timestamp, kept in the receipt cache for good | Fixed: logged, served, not kept; the cache key knows the certificate and whether timestamps are on | same test |
| REC-16 | Trailing parts after a seal accepted | Fixed, on the server and in the checker | P "REC-16…" |
| REC-16 | `publishedKeys(env)` ignored `env` for the current key | Fixed | same test |
| REC-17 | The 2027 rule compared dates as text | Fixed, and the outside checker applies the same rule | P "REC-17…", P "REC-10: the checker and the server agree…" |
| REC-18 | `published_head` is compared with the whole record in a file of an older version | Not a bug: it says what the published list said about the whole record; compared with the shortened copy, every honest older file would report missing entries. Now explained in `docs/record-format.md` | |
| REC-19 | A published head was looked for in both chains | Fixed | S "REC-11, REC-19…" |
| REC-19 | Date format not checked for side entries | Fixed (same condition as the ledger; the app never writes another format) | same test runs it |
| REC-19 | A list without its timestamp was cached for good | Fixed: five minutes until the timestamp is there | same test |
| REC-20 | Files stored open without `SCOPEFLOW_ENCRYPTION_KEY` | Not a bug: documented, marked on each row, and shown as off in the readiness check | |
| REC-20 | A key that is set but unusable also stored files open | Fixed (found on the way): the upload is refused | P "REC-20…" |
| REC-21 | Redaction possible on a project under legal hold | Fixed in the database for all three tables | S "REC-21…" |
| REC-21 | `redaction_only()` does not ask for the table owner | Not a bug: the retention job runs as the app's own role, and the function lets nothing change but the address and browser | |
| REC-21 | `projects` and `created` of a published list changeable with a late timestamp | Fixed | S "REC-11, REC-19…" |
| REC-21 | UPDATE on `head_digests` not revoked from the app | Not a bug: the late timestamp needs it, and the trigger allows nothing else | |
| REC-22 | `doubleAllowed` and the KMS emulator do not look at `NODE_ENV` | Not a bug: they need `APP_URL` to be localhost and their own setting besides, and the tests run the production build on localhost, so such a check would only switch the tests off | |
| REC-23 | A change order can be decided without proof of what was shown, unless `SCOPEFLOW_CO_PROOF=strict` | Fixed, as the owner chose: a yes without the proof is refused (400 `co_proof_required`), and the switch is gone. A no may come without it. Yeses already recorded stand and verify | `tests/ws-audit-dec29-stricter.mjs` "REC-23..." |
| VER-01 | A change of contact on an undecided project blocked deleting it, and the whole account | Fixed | S "VER-01, VER-04…", S "REC-03, VER-01…" |
| VER-04 | Deleting a project of a closed account answered 409 instead of 404 | Already fixed in the privacy area | `tests/ws-audit-dec29-privacy.mjs` "SEC-09: a project of a closed account is gone…" |
| VER-05 | `billing_invoices`, `billing_superseded` without guards | Fixed: invoices never change; a replaced subscription only learns when it was cancelled | S "VER-05…" |
| VER-05 | `billing_events` | Fixed for editing and emptying. Deleting one row stays possible: the app takes an event back when handling it failed, so that the provider's repeat counts | same test |
| SEC-02 | `oauth_grants`, `otp_spend`, `inbound_quarantine`, `inbound_allow` left behind after closing | Fixed | S "REC-03, VER-01, SEC-02…" |
| SEC-02 | Client addresses in `review_otps` | Fixed at closing; the monthly clearing is in the privacy area | same test |
| MON-PAY-02 | Closing deleted payments that were begun | Fixed: any payment keeps its project | same test |
| MON-PAY-02 | Closing deleted the payment account a client may be paying into, so the provider's message could not be checked | Fixed: with a payment begun in the last two days the account is switched off and kept, sealed, for seven days, then deleted by housekeeping. What the app then does with such a payment is in the payments area | same test |
| AGR-04 | A countersignature could land on a version that was just replaced | Fixed: saved under the project's lock and only while the version is in force | S "AGR-04…" |
| AGR-05 | The old contact's code survived a change of contact | Fixed twice: the change ends open codes and sessions, and a code counts only while its address is the one on file | S "AGR-05…" |
| AGR-05 | One "on file since" date for email and phone; removing the phone erased it | Fixed: it follows the address codes go to | same test |
| AGR-05 | The change is possible on an archived project | Not a bug: archiving tidies the owner's list; its settings stay editable, and the old address is told | |
