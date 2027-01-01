# The ContractLock record, version by version

This is the public description of a signed ContractLock record. With it, a record file and the public
key, anyone can check a record without ContractLock: with the free checker
(`/contractlock-verify.mjs` on the site, `public/contractlock-verify.mjs` in this repository) or with
their own code in any language that has SHA-256 and Ed25519.

The prefixes still say `scopeflow`, the product's first name. They are part of what was signed, so
they never change.

## Check a record

    node contractlock-verify.mjs contractlock-record-….json --keys signing-keys.json

Save `signing-keys.json` from `/api/signing-key` yourself, ideally on the day you sign. The key inside
the record file is only a convenience: whoever forges a record can put their own key in it.
`--earlier-copy older.json` also proves that nothing an older copy contained has disappeared.
Exit codes: 0 every part holds, 1 something is broken, 2 nothing is broken but part is not proved.

## Building blocks

- **Hash**: SHA-256, written as 64 lowercase hex digits, of the UTF-8 text.
- **JSON**: `JSON.stringify` output: no spaces, keys in the order they stand in the file, numbers in
  their shortest form, only the escapes JSON requires. Parse the file with a parser that keeps key order.
- **Signature**: `<key id>.<base64url of the 64-byte Ed25519 signature>`, over the UTF-8 message.
- **Key**: a JWK (`kty` OKP, `crv` Ed25519). The key id is the first 16 hex digits of SHA-256(`x`).
- `|` and `:` below are those characters. A missing signer or date is an empty string.

## The decision

    anchor   = SHA-256( scopeflow-baseline-v1|project_id|version|JSON(content)|signer|decided )
    facts    = {"status","comment","acknowledged","owner_session","via_api","contact_since","identity"}   in this order
    message  = scopeflow-anchor-v2:<anchor>:<SHA-256( scopeflow-decision-v2|JSON(facts) )>

`status` is `approved` or `changes_requested`. `owner_session` is true when the answer came from the
creator's own signed-in browser, `via_api` when it did not come from the review page.
`contact_since` is set when the client's address was changed after sending. `identity` is null, or
`{"method","email" or "phone","verified_at","otp_id"}` in this order, with the address masked.

**Version 1** (decisions made before December 2026) signed only `scopeflow-anchor-v1:<anchor>`: the
text, the name and the date, **not whether the answer was yes or no**. Such a record is shown as
"Agreed text verified · older seal". The network address and browser name are kept for a limited time
and are not sealed, because they are deleted later.

A one-time code has its own seal over `scopeflow-evidence-v1:<anchor>:<SHA-256(JSON(identity))>`.

## Changes and payments

Every later event is one entry in a chain. Entry 1 has `prev_hash` = 64 zeros.

    payload_hash = SHA-256( JSON(payload) )
    hash         = SHA-256( scopeflow-entry-v1|prev_hash|seq|kind|baseline_version|anchor of that version|actor|created|payload_hash )
    message      = scopeflow-entry-v1:<hash>

`payload` is null where the creator's private note (`goodwill`) was left out of the client's copy, or where
personal data was deleted; the fingerprint keeps the chain whole. The checker passes a missing private note, and
says of anything else without contents that part is not proved. `actor` is `owner`, `client` or `system`. An
entry without a seal after a sealed one (a decision counts, with either version of its seal) was not written by
ContractLock, and neither was any unsealed part dated 1 January 2027 or later.

A delivery is two entries: `delivery` (the creator says what was handed over and when) and the client's
answer, `delivery_accepted` or `delivery_objected`, whose `delivery_seq` names the delivery it answers and
whose `signer` is the name typed. In the agreement's content, `payer: "sender"` means the person who sent
it pays; without it, the person who approved it pays.

A request for something more is `change_request`, always with `actor` `client`: what they asked, in their
own words, and the name typed. The creator answers it either with a `change_order` whose `request_seq` names
it, which the client then approves or declines like any other, or with a `request_answer` (`included`, or
`declined` with a reason). A request alone changes nothing in the agreement.

When the sender pays (`payer: "sender"`), the person who was paid answers each recorded payment with
`payment_answer`, always with `actor` `client`: `payment_seq` names the payment, `answer` is `arrived` or
`missing`, and `note` and the name typed go with it. The last answer counts, and `arrived` is final. It never
changes an amount: a payment said to be missing still stands as recorded, with both statements beside it.

## Kept, asked and answered (the side record)

Photos, screenshots, questions and answers live in a **second chain** of the same project. It can start
before anything is agreed, so it does not name an agreed version, and it never changes the first one. It
stands under `side` in the record file; a file made before there is a decision holds only this
(`"format": "contractlock-side-v1"`).

    payload_hash = SHA-256( JSON(payload) )
    hash         = SHA-256( contractlock-side-v1|prev_hash|seq|project_id|kind|actor|created|payload_hash )
    message      = contractlock-side-entry-v1:<hash>
    end          = contractlock-side-head-v1:<project_id>:<count>:<head>:<at>

`actor` is `owner` or `client`. The kinds:

- `kept`: a photo, message, document or note. Each file carries two fingerprints: `sha256` of the original
  on that person's own device, and `copy_sha256` of the smaller copy ContractLock stores. `happened` is the
  day the person says it happened; `created` is when it was kept. `again_of`, when present, is the
  `seq` of an earlier photo of the same thing: how it was, and how it is now. `payload` is null when it is private.
- `kept_answer` (`client`): the other side says entry `ref_seq` is `right` or `wrong`, with a name.
- `shown`: a private entry was shown from now on. `file_removed`: a stored copy was deleted; its
  fingerprints stay in the `kept` entry, so an original can still be matched.
- `point` and `point_reply`: a question and what was said to it. `to_seq` names the words being answered.
  A settled point is what both said, not a change to the agreement: that still takes a change order or a
  new version. If the asker listed `options`, answering with one of them word for word settles the point at
  once, because both have then said the same thing.

A change order in the agreement's own chain may name the point it came from as `point_seq`. That point must be
settled, and a point can be behind only one proposed or approved change at a time.

`--file photo.jpg` tells whether a file you hold is on the record, and since when. A timestamp's subject
is `side:<seq>` and its digest that entry's `hash`.

## The end of the record

A chain that lost its last entries still looks perfect, and nothing in it says who countersigned. So each file
ends with a seal over how long it was and what else was in it:

    parts   = SHA-256( JSON( [cosigns, timestamps, kept] ) )
    message = contractlock-head-v2:<project_id>:<version>:<count>:<head>:<number of cosigns>:<number of timestamps>:<parts>:<at>

`cosigns` is a list of `[cosigner_id, role, signer, signed, signature]` and `timestamps` a list of
`[subject, digest, tsa, gen_time, token]`, both in the order of the file. `kept` is `null`, or
`[number of entries, hash of the last one, its timestamps]` for the part described above. Without entries
`<head>` is 64 zeros. Every file that says `contractlock-record-v2` has this seal; without it, or with any other
countersignature or timestamp than the sealed ones, the file is broken.

**Version 1** (`contractlock-record-v1`, files saved before January 2027) sealed the entries only:

    message = scopeflow-head-v1:<project_id>:<count>:<head>:<at>

Such a file still checks. That a countersignature was taken out of it shows only against an earlier copy. ContractLock
no longer writes this seal, so a newer file cannot be passed off as an older one. A checker saved before January 2027
says that it does not know a version 2 file: take the current one.

Compare a later copy with it (`--earlier-copy`). ContractLock also publishes a daily signed list of
the latest entry of every record at `/api/heads`, and the client's page remembers on the client's
device how far the record had got. `published_head`, when present, is what that list last said about the whole
record; in a file of an older version it can name an entry later than the ones in the file.

## Countersignatures and timestamps

    message = scopeflow-cosign-v1:<anchor>:<SHA-256(JSON({"cosigner_id","role","signer","signed"}))>

A timestamp's `digest` is the SHA-256 of the decision message (v2), the anchor (v1), the countersign
message, or an entry's `hash`; its `subject` says which (`decision`, `cosign:<cosigner_id>`, `ledger:<seq>`).
`token` is an RFC 3161 token. The checker reads the fingerprint and the time from the signed part of the token and
checks the signature on it, not whose certificate made it. For that, check the authority with

    openssl ts -verify -digest <digest> -in token.tst -token_in -CAfile <the authority's CA>

## What a valid record does not prove

- **That a photo is genuine, or was taken that day.** It proves the file existed when it was kept and has
  not changed since. What it shows is the word of the person who kept it, until the other side says it is right.
- **Who typed the name.** Only a one-time code links the answer to an address, and only to whoever
  could read that address then.
- **That ContractLock itself is honest.** ContractLock holds the signing key. The outside timestamp,
  the published daily heads and the copies both sides keep are what would expose a rewrite.
- **Legal effect.** That depends on the law that applies and on the facts.
