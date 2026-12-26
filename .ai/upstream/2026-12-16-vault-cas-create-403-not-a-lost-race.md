---
title: "bug(kms-driver-vault): a create-only (cas 0) write answered 403 by a create-only policy is treated as a Vault fault, not a lost race"
status: fixed-upstream
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/13078"
found: 2026-12-16
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `dfb5dded5` (2026-12-16); the same code is in the installed 0.10.1
(`@open-mercato/shared/dist/lib/encryption/kms.js`).

- `packages/kms-driver-vault/src/client.ts`, `writeVault` (lines 483–509): with `opts.cas` set, only **400** is read as
  a check-and-set conflict (`return 'conflict'`, breaker stays healthy). Every other non-2xx status calls
  `markTransientFailure()` and returns `'error'`.
- The DEK create path (lines 596–628) re-reads the slot and adopts the winner's key only after `'conflict'` (or in
  strict mode). After `'error'` it logs "Failed to store tenant DEK in Vault" and returns `null`.
- Vault checks the policy before the CAS check: a write to a path that already holds a secret needs the `update`
  capability. A least-privilege app policy that grants only `create` and `read` on `<mount>/data/tenant_key_*` (so the
  app can never overwrite a key) therefore gets **403**, not 400, when it loses the race to create a tenant's first DEK.
- Result: two processes creating the same tenant's first key at once (a new tenant's first writes in the app and the
  worker) — the loser counts a transient Vault failure, opens the breaker for the cooldown and fails the write, although
  the key exists and one read would return it.

Duplicate search (2026-12-16, `gh search issues --repo open-mercato/open-mercato --include-prs`): "CAS conflict 403",
"vault check-and-set", "vault policy update cas", "Vault token", "vault". No issue or PR on this. Related, not
duplicates: #11800 (Vault response classification, KMS-unavailable phase 3a) classifies 401/403 on reads as `denied`.

## Vereino workaround

None in code. Vereino's policy `vereino-app` grants `create` and `read` only (BR-K2 of
`.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`), so the race answers 403. Vereino creates a club's key
once, at club creation (`setupInitialTenant` → `kms.createTenantDek`), which makes the race rare; if it happens, the
losing write fails like a Vault outage (503 `key_store_unavailable` from `foundation/services/encryption-guard.ts`) and
the next request reads the winner's key. Vereino's own key-store client (`foundation/services/key-store.ts`, used by
`encryption-keys import-derived`) reads 403 on its cas-0 write as `denied` and stops. Nothing to remove once fixed.

## Text to file

**Title:** bug(kms-driver-vault): a create-only (cas 0) write answered 403 by a create-only policy is treated as a Vault fault, not a lost race

**Problem.** `VaultKmsClient.writeVault` treats only a 400 as a check-and-set conflict. Vault evaluates the token's
policy before the CAS check, so with a least-privilege policy that grants `create` and `read` but not `update` on the
tenant key paths — the policy you want, because it makes overwriting a DEK impossible for the app — a process that loses
the race to create a tenant's first DEK gets **403**. The client then calls `markTransientFailure()`, opens the breaker
and fails the write, although the winner's key is already stored and one read would return it.

**Where.** `packages/kms-driver-vault/src/client.ts`: `writeVault` (`if (typeof opts?.cas === 'number' && res.status === 400)`)
and the DEK create path that re-reads the slot only after `'conflict'`.

**Reproduce.** Vault KV v2, policy `path "secret/data/tenant_key_*" { capabilities = ["create", "read"] }`. Store a key
at `secret/data/tenant_key_<id>`, then call the create path for that tenant with a client whose cache does not hold it
(or race two processes on a new tenant). Vault answers 403 to `{"options":{"cas":0}}`; the client logs "Vault write
failed", marks a transient failure and returns no key.

**Proposal.** For a cas-0 write answered 403, read the slot once with the same token: if it holds a valid key, adopt it
as the winner (as for 400) without touching the breaker; if the read is also refused, keep today's `denied`/fault
handling. Document that the recommended app policy is `create` + `read` (no `update`, no `delete`).

## Upgrade check

Released in Open Mercato 0.11.0 (closed by #13123): `kms-driver-vault/src/client.ts:503,550-561,628-637` tells a check-and-set conflict from a refused create. Vereino had no workaround in code (#1930).
