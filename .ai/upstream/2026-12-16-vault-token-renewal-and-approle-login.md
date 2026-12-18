---
title: "feat(kms-driver-vault): renew the Vault token and support AppRole login"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/13079"
found: 2026-12-16
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `dfb5dded5` (2026-12-16).

- `packages/kms-driver-vault/src/client.ts` authenticates every request with a static token: `resolveToken` (line 400)
  returns `VAULT_TOKEN`, or since #12330 (merged 2026-12-11, not in 0.10.1) the content of `VAULT_TOKEN_FILE`, read
  for each request so that an external agent can rotate the file.
- The client only calls `auth/token/lookup-self` (capability and readiness checks). There is no
  `auth/token/renew-self` and no login method: `grep -ri "renew-self\|approle"` over `packages/` finds neither outside
  the unrelated `sso` module. The OpenBao driver (`packages/kms-driver-openbao`) has none either.
- So a deployment without a Vault Agent sidecar must use a long-lived token: once its TTL runs out, every key read and
  create is refused and, under the default `OM_ENCRYPTION_UNAVAILABLE_POLICY=reject`, encrypted writes answer 503.

Duplicate search (2026-12-16, `gh search issues --repo open-mercato/open-mercato --include-prs`): "vault token
renewal", "vault token renew", "AppRole", "Vault token", "vault". Related, not duplicates: #12330 ("support rotating
Vault token files", the file-based route through an external agent) and open #235 (default Vault in the Docker files).

## Vereino workaround

DD-K13 of `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`: the app token is created non-periodic with an
explicit TTL of 400 days (token auth mount `max_lease_ttl` raised to 9600 h), `yarn mercato foundation encryption-keys
status` reports `tokenExpiringSoon` 30 days before expiry, and `docs/compliance/key-inventory.md` rotates the token every
12 months (`docs/ops/key-store.md`). A sidecar was rejected as one more moving part on Railway. Once upstream renews
tokens or logs in with AppRole, switch to a short-lived periodic token or AppRole and drop the 400-day TTL.

## Text to file

**Title:** feat(kms-driver-vault): renew the Vault token and support AppRole login

**Problem.** The Vault KMS client uses a static token (`VAULT_TOKEN`, or `VAULT_TOKEN_FILE` since #12330) and never
renews it or logs in. Without a Vault Agent sidecar writing the token file, an operator has to issue a token whose TTL
outlives the deployment's release cycle (Vault's default maximum is 32 days), or the app loses its tenant keys when the
token expires: encrypted writes answer 503 and values not yet cached stay unreadable. Platforms such as Railway or a
plain container host make a sidecar awkward.

**Where.** `packages/kms-driver-vault/src/client.ts` (`resolveToken`, the request helpers); the KMS boot banner and
readiness checks in `packages/shared/src/lib/encryption/kms.ts`.

**Proposal.**
1. Token renewal: when `auth/token/lookup-self` reports a renewable token, renew it (`auth/token/renew-self`) at about
   two thirds of its TTL, log the new expiry, and warn (boot banner / readiness check) when the token is not renewable
   and expires within N days.
2. AppRole login (`VAULT_ROLE_ID` + `VAULT_SECRET_ID` or `VAULT_SECRET_ID_FILE`, optional `VAULT_APPROLE_MOUNT`): log
   in at start and again before the token expires, keeping one in-flight login per process.
3. Keep `VAULT_TOKEN` / `VAULT_TOKEN_FILE` unchanged; at most one source may be configured.
