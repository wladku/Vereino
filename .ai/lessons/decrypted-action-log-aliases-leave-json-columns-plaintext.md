---
title: "A decrypted action log carries snake_case aliases that make the platform seal the alias, not the JSON column"
modules: ["foundation", "audit_logs", "platform"]
areas: ["module-data", "debugging"]
topics: ["encryption", "action-logs", "undo", "key-store", "mikro-orm", "subscribers"]
---

# A decrypted action log carries snake_case aliases that make the platform seal the alias, not the JSON column

**Context**: PR #916 (key store phases 2–3, #740) went red on all eight integration shards right after main moved to
Open Mercato 0.10.1 and MikroORM 7 (#887): about 35 specs got 503 `key_store_unavailable` from the fail-closed write
guard (DD-K12), almost all on an undo (`audit_logs:action_log`, fields `command_payload`, `snapshot_before`,
`snapshot_after`, `changes_json`, `context_json`).

**Problem**: `ActionLogService.findByUndoToken` (and its other readers) decrypt a **managed** entity in place:
`decryptEntries` `Object.assign`s a payload that holds the decrypted camelCase properties *and* snake_case aliases
(`command_payload`, `snapshot_before`, …). The baseline still holds ciphertext, so the log is dirty. An atomic-replay
undo (`atomicReplay: true`, every Vereino `undo` that flushes `ctx.transactionalEm`) flushes it with its own changes. The
platform's `TenantEncryptionSubscriber` encrypts through `findKey`, which tries the snake_case name first: it seals the
alias (no mapped property, dropped) and leaves the real JSON property as plaintext, so the update would write those
columns unencrypted in either key-store mode. The guard was right to refuse it.

**Rule**: Before encryption, drop own keys of an entity that are no mapped property but a snake_case/camelCase alias of
one (`registerEncryptionAliasCleanup` in `foundation/services/encryption-guard.ts`, rule `strayAliasKeys` in
`foundation/lib/key-store.ts`). It registers from `di.ts`, so it runs before the platform subscriber (lesson
`module-di-subscribers-run-before-platform-encryption`). When the guard refuses a write, find out what the platform was
about to write before loosening the guard: dump the change set, the entity's own keys and its baseline
(`__helper.__originalEntityData`) from the guard's refusal branch.

**Applies to**: `foundation/services/encryption-guard.ts`, `foundation/lib/key-store.ts`, any undo or flush that shares
an `em` with an action log read through `ActionLogService`; `@open-mercato/core/modules/audit_logs/services/actionLogService`,
`@open-mercato/shared/lib/encryption/subscriber` (0.10.1). Worth an upstream issue: decrypt a detached copy, or re-baseline.
