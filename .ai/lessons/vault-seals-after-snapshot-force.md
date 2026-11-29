---
title: "A Vault restored with snapshot-force from another cluster seals seconds later; poll, then unseal with the source's share"
modules: ["platform", "foundation"]
areas: ["testing", "integration"]
topics: ["vault", "key-store", "backup", "restore", "raft"]
---

# A Vault restored with snapshot-force from another cluster seals seconds later; poll, then unseal with the source's share

**Context**: The backup drill (#924) restores the production Vault's Raft snapshot into a fresh scratch Vault through
`POST sys/storage/raft/snapshot-force` (`scripts/backup-restore.mjs --vault-target`). Right after the call
`sys/seal-status` still said `sealed: false`, but `sys/health` answered 503 `sealed: true` from then on; a single
seal-status read followed by `waitForVaultActive` timed out with `Vault did not become active`.

**Problem**: The restored keyring is the source cluster's, not the one the scratch node was unsealed with, so the node
seals shortly after the restore. A one-shot status read races that, and the scratch Vault's own unseal key and root
token no longer work afterwards.

**Rule**: After `snapshot-force` from another cluster, poll `sys/health`; whenever it reports `sealed`, unseal with the
**source** cluster's share; treat the node as restored only when it is active and a source token (for example the app
token, `auth/token/lookup-self` = 200) works there. Use source tokens for every read that follows.

**Applies to**: `packages/app/scripts/__tests__/backup-drill.e2e.mjs`, the manual restore drill in `docs/ops/backups.md`
(step 4), any test or runbook that restores a Vault snapshot.
