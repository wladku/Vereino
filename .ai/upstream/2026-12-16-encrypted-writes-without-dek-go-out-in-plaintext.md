---
title: "fix(encryption): writes of encrypted fields while no tenant key is reachable are stored without encryption"
status: fixed-upstream
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/pull/11616"
found: 2026-12-16
open_mercato_version: 0.10.1
---

## Upstream evidence

Already fixed on upstream `main`; nothing to file. Checked at `dfb5dded5` (2026-12-16).

- The installed 0.10.1 stores an encryption-map field unencrypted when no DEK is reachable (lesson
  `vault-kms-fault-writes-plaintext-and-fallback-key-is-the-pepper`; DD-K12 of
  `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`).
- Upstream designed the fix publicly in `.ai/specs/implemented/2026-11-25-tenant-encryption-kms-unavailable-policy.md`
  (spec PRs #10648, #11519, #11796) and built it in #11582, #11616, #11799, #11800, #11803 and #11817 (wrap-up #11873).
  #11616 ("KMS-unavailable policy Phase 2 — policy and enforcement", merged 2026-12-05): "With encryption on and no
  usable tenant key, writes of encrypted fields are refused with `503 ENCRYPTION_UNAVAILABLE` (default
  `OM_ENCRYPTION_UNAVAILABLE_POLICY=reject`)", through one decision point (`TenantDataEncryptionService.requireWriteDek`)
  for the subscriber, custom fields, custom-entity and index documents, the vector index, the access log and web-search
  secrets.
- On `main`: `packages/shared/src/lib/encryption/toggles.ts` (`OM_ENCRYPTION_UNAVAILABLE_POLICY`, default `reject`),
  `kms.ts` (`resolveEncryptionMode`, boot banner), `tenantDataEncryptionService.ts`.
- Not in a stable release yet: npm `latest` is 0.10.1 (2026-11-25); the fix ships in the 0.11 line.

Duplicate search (2026-12-16, `gh search issues --repo open-mercato/open-mercato --include-prs`):
"OM_ENCRYPTION_UNAVAILABLE_POLICY", "KMS unavailable", "fail closed encryption", "vault" → the PRs above; open #10176
and #2241 report the same behaviour from other angles.

## Vereino workaround

`packages/app/src/modules/foundation/services/encryption-guard.ts` (DD-K12, `docs/ops/key-store.md` → *Fail-closed
writes*): with `VEREINO_KEY_STORE=vault` a unit-of-work write whose encrypted fields would be stored unencrypted answers
503 `key_store_unavailable`. At the platform upgrade that includes #11616: keep `OM_ENCRYPTION_UNAVAILABLE_POLICY` at
`reject` (add it to the boot check), run `TEST-K05` (`foundation/TEST-K05-vault-outage-write.spec.ts`) against the platform's 503, then remove the guard
and its error code, and update DD-K12, `docs/ops/key-store.md` and the lesson.

## Text to file

Nothing to file: fixed upstream by #11616 (and the KMS-unavailable series above).

## Upgrade check

Released in Open Mercato 0.11.0: `OM_ENCRYPTION_UNAVAILABLE_POLICY` defaults to `reject` (`shared/src/lib/encryption/toggles.ts:54-65`). Vereino's `foundation/services/encryption-guard.ts` stays until `TEST-K05` is rewritten against the platform's 503 (#1930).
