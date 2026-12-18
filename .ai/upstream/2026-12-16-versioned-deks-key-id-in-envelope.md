---
title: "feat(encryption): versioned tenant DEKs with a key id in the ciphertext envelope, for online DEK rotation"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/13080"
found: 2026-12-16
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `dfb5dded5` (2026-12-16).

- `packages/shared/src/lib/encryption/aes.ts`, `encryptWithAesGcm` (line 80): the envelope is
  `iv:ciphertext:tag:v1`. It names no key; `v1` is the format version.
- One current DEK per tenant: `KmsService.getTenantDek` / `resolveWriteDek` (`kms.ts`). Vault stores it at
  `<VAULT_KV_PATH>/tenant_key_<tenantId>`, field `key` (`packages/kms-driver-vault/src/client.ts`, `buildKeyPath`).
- `getTenantReadDeks` (KMS-unavailable policy phase 1, #11582) returns several keys to *try*, current first; it exists
  so the Vault key and the env fallback key can both be read. Decryption tries each key in turn, there is no key id to
  pick one.
- Rotating a tenant's DEK is the maintenance command `entities rotate-encryption-key` with the old key in
  `TENANT_DATA_ENCRYPTION_OLD_KEY`; it rewrites the tenant's mapped columns and requires stopping writers for policy
  retirement (`.ai/specs/2026-09-30-encryption-key-rotation-hardening.md`: "Operators stop all writers …").
- The Enterprise `encryption_keys` module (`rewrap`, `enterprise_kms_dek_envelopes.generation`) rewraps DEKs under a new
  KEK; it does not give the ciphertext a key id either.

Duplicate search (2026-12-16, `gh search issues --repo open-mercato/open-mercato --include-prs`): "DEK rotation",
"key version envelope", "versioned DEK", "key rotation online", "encryption key rotation". Related, not duplicates:
#10670 / #11937 (Enterprise cloud KMS drivers, KEK side), #11818 (complete tenant and system key rotation), closed
#5951 (nested envelope after a DEK change — the symptom a key id would prevent).

## Vereino workaround

None in code. DD-K06c of `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`: a club's DEK is rotated only on
suspected compromise, with the platform's rotation command and the club in maintenance; wrapping keys (Vault's barrier
key, the app token) rotate yearly instead. DD-K08: the pilot club's imported key stays derivable from the pinned
pepper, so its data is not crypto-shreddable until the platform can re-key it online. Once upstream ships versioned
DEKs, plan a re-key of that club and a scheduled DEK rotation.

## Text to file

**Title:** feat(encryption): versioned tenant DEKs with a key id in the ciphertext envelope, for online DEK rotation

**Problem.** Each tenant has one DEK, and the AES-GCM envelope (`iv:ciphertext:tag:v1`) does not say which key sealed
it. Rotating a DEK therefore means rewriting every encrypted column of the tenant with the old key supplied to a
maintenance command, while writers are stopped; during the run values sealed with the new key and the old key cannot be
told apart except by trying both. A deployment cannot rotate a DEK on a schedule, nor re-key a tenant whose key was
derived from a shared secret, without downtime.

**Where.** `packages/shared/src/lib/encryption/aes.ts` (envelope), `kms.ts` (`KmsService`: one DEK per tenant,
`getTenantReadDeks` as an unordered try-list), `packages/kms-driver-vault/src/client.ts` (one KV entry per tenant), and
`entities rotate-encryption-key`.

**Proposal.**
1. A new envelope version (`v2`) that carries a short key id (for example the KV v2 version number or a fingerprint)
   next to the IV; `v1` stays readable.
2. `KmsService` gains `getTenantDekById(tenantId, keyId)` and returns the current key with its id; the Vault driver
   maps ids to KV v2 versions of the same path (a new key = a new version, old versions stay readable).
3. Writes always seal with the current key; reads pick the key by id. A background re-seal job (resumable, with
   compare-and-set per row) moves old values to the current key, and a status command reports how many values each key
   still seals, so an old version can be destroyed once it seals nothing.
