# The signing key

Every approval, change, delivery and payment entry is signed with one Ed25519 key. Without it the app refuses
approvals (503 `signing_unavailable`, and a notice on both the owner's and the client's page) rather than
save an unsigned record.

There are two places the key can live.

| | A secret in the app's settings | A key inside Google Cloud KMS |
| --- | --- | --- |
| Set-up | one variable, two minutes | about fifteen minutes |
| Can someone copy the key? | anyone who can read the app's settings | nobody, including you |
| Is each use recorded? | no | yes, in Cloud Audit Logs (turn on Data Access logs for KMS) |

## A secret

    openssl rand -base64 48

Set the result as `SCOPEFLOW_SIGNING_SECRET` and restart. Keep a copy in a password manager: records signed
with a lost secret still verify for anyone holding a receipt, but the app can no longer check them unless the
public key is kept (see "Changing the key").

## Cloud KMS

    gcloud kms keyrings create contractlock --location asia-southeast1
    gcloud kms keys create records --keyring contractlock --location asia-southeast1 \
      --purpose asymmetric-signing --default-algorithm ec-sign-ed25519
    gcloud kms keys versions get-public-key 1 --key records --keyring contractlock \
      --location asia-southeast1 --output-file records.pem
    npm run signing-key -- records.pem

Give the Cloud Run service's identity the role `roles/cloudkms.signer` on that key, and nobody else. Then set:

* `SCOPEFLOW_SIGNING_KMS_KEY`: `projects/<project>/locations/asia-southeast1/keyRings/contractlock/cryptoKeys/records/cryptoKeyVersions/1`
* `SCOPEFLOW_SIGNING_PUBLIC_KEY`: the `public_key` the last command printed
* `SCOPEFLOW_MAIL_UNSUBSCRIBE_SECRET` and `SCOPEFLOW_ANALYTICS_SALT`: two more random values. Without a
  signing secret there is nothing to derive them from.

If KMS cannot be reached, nothing is saved and the person is asked to try again. If only one of the two KMS
variables is set, signing is off; the app never falls back to the secret quietly.

## Changing the key

Records name the key that signed them, so an old key must stay known for checking:

* `SCOPEFLOW_SIGNING_SECRET_PREVIOUS`: old secrets, comma-separated; or better
* `SCOPEFLOW_SIGNING_RETIRED_KEYS`: old public keys, comma-separated. `npm run signing-key -- --from-secret`
  prints the public key of the secret in the environment. Once it is listed here the old secret can be destroyed.

## What this does and does not prove

A signature proves the record was sealed by this service and has not changed since. Someone who controls the
service could still ask the key to sign something false *from now on*. What stops that being passed off as an
old record is outside the service: each decision's fingerprint is timestamped by an independent authority
(DigiCert unless `SCOPEFLOW_TSA_URL` names another, `off` to disable; only the fingerprint is sent, never the
agreement), a signed list of all records is published every day, and both sides hold their own copy of the
record file, which can be checked without this service (`docs/record-format.md`).
