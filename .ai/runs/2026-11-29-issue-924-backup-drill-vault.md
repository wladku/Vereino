# Backup drill covers the Vault snapshot (#924)

- **Date:** 2026-11-29
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue, Cezar run a8cc55af
- **Trigger:** `cezar` label on issue #924 (owner-filed follow-up of PR #916)
- **Spec / issue / branch:** `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`, #924 (refs #740), `test/issue-924-backup-drill-vault`
- **Status:** completed

## Goal

`yarn test:backup` restores a database and the Vault snapshot and decrypts a club's data afterwards; it fails when the
snapshot is missing.

## Steps

1. Claimed #924; found the job and restore scripts already support the snapshot (`BACKUP_VAULT_*`, `--vault-target`,
   PR #916); only the e2e drill lacked it.
2. `startVault` (`packages/app/scripts/vereino-ephemeral-vault.mjs`) takes an optional Testcontainers `network` and
   `alias`, so the job container reaches Vault on the drill network; unit test added.
3. Drill (`packages/app/scripts/__tests__/backup-drill.e2e.mjs`): source Vault set up like production
   (`setupVault`), a club key created with the platform's `HashicorpVaultKmsService` and the app token, one club row
   encrypted with the platform's `encryptWithAesGcm`; the dump runs with the snapshot token and must log
   `backup.vault.succeeded`; a new test restores into `restored_keys` with `--vault-target` into a fresh scratch Vault
   (which answered 403 for the production app token before), unseals it with the production share, reads the key back
   through the platform KMS and decrypts the restored row; a second new test dumps under another prefix without Vault
   (`backup.vault.skipped`) and checks the restore fails with `no-snapshot` and leaves the target empty.
4. First run failed on the job image: `EACCES` on `/backup/scripts/backup-restore.mjs` because this worktree is checked
   out with umask 077 and `COPY` keeps modes; added `RUN chmod -R a+rX /backup` to `docker/backup/Dockerfile`.
5. Second run: the scratch Vault reported unsealed right after `snapshot-force`, then sealed; replaced the one-shot
   check with a loop that unseals whenever `sys/health` says sealed and returns once the production app token works.
6. Docs: `docs/ops/backups.md` (automated drill paragraph), `docs/ops/key-store.md` (rollout row); workflow
   `backup-drill.yml` also triggers on `docker/vault/**` and the Vault helper; spec changelog file.

## Decisions

- Platform crypto (`@open-mercato/shared/lib/encryption/kms` and `aes`) instead of hand-written AES — the drill proves
  the key format the app actually reads (`secret/data/tenant_key_<tenantId>`, `{ key }`).
- Missing snapshot proven with a separate bucket prefix rather than deleting the snapshot, so the earlier tests' state
  stays intact.
- Dockerfile `chmod` instead of `COPY --chmod`, which needs BuildKit on every builder.

## Files changed

- `packages/app/scripts/__tests__/backup-drill.e2e.mjs`
- `packages/app/scripts/vereino-ephemeral-vault.mjs`, `packages/app/scripts/__tests__/vereino-ephemeral-vault.test.mjs`
- `docker/backup/Dockerfile`
- `.github/workflows/backup-drill.yml`
- `docs/ops/backups.md`, `docs/ops/key-store.md`
- `.ai/specs/changelog/2026-11-26-vereino-key-store-and-key-inventory/2026-11-29-issue-924-backup-drill-vault.md`

## Commands and results

- `yarn test:backup` (1st): 2 of 5 failed — `Error: EACCES: permission denied, open '/backup/scripts/backup-restore.mjs'`.
- `yarn test:backup` (2nd): 1 failed — `Error: [internal] Vault did not become active` (scratch Vault sealed after the restore).
- `yarn test:backup` (final): 5 passed, 0 failed.
- `yarn test:scripts`: passed, coverage 100 % (`vereino-ephemeral-vault.mjs` 100/100/100).
- `yarn verify`: all 24 steps passed. `yarn guard`: no blocking findings (warnings: agent rule files `AGENTS.md`, `backup-drill.yml` changed).
- `yarn test:backup` (rerun on the formatted tree): 5 passed.

## Open problems

None in scope. Standing up Vault on staging and production stays the owner's step on #740.

## Next steps

Owner runs the real restore drill (ENG-AC-09, #855) with the snapshot once an environment runs `vault` mode.

## Lessons recorded

- `.ai/lessons/vault-seals-after-snapshot-force.md`
