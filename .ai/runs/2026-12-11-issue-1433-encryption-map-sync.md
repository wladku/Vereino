# Run: encryption maps added after a club was created reach it (#1433)

- **Date:** 2026-12-11
- **Agent / tool:** Claude Code (Opus 5.5), `om-auto-fix-issue` with the repo override, cezar `vereino-issue` run `edfa5901`
- **Trigger:** label `cezar` on #1433 (filed by the owner)
- **Spec / issue / branch:** #1433; key-store spec #740 (`foundation encryption-keys`); branch `fix/issue-1433-encryption-maps-never-reach-clubs`
- **Status:** completed

## Goal

Every live club holds every encryption map its modules declare after each deploy; values written before the map
existed get encrypted; a regression test for "a new map reaches an existing club"; ops docs say when the sync runs.

## Steps

1. Duplicate guard (no other run for #1433), claim (assignee, `in-progress`, `🤖` comment).
2. Root cause: the platform copies `encryption.ts` maps into `encryption_maps` only in `setupInitialTenant`
   (`entities seed-encryption`); only facilities (#1244) backfilled its maps by migration
   (`buildEncryptionMapBackfillSql`). Nothing runs on deploy.
3. Pure planner `foundation/lib/encryption-map-sync.ts` (declared tenant maps, per-scope inserts and field appends, never
   a removal, switched-off maps left off, tenants without own maps left alone) with unit tests at 100 %.
4. `foundation/services/encryption-map-sync.ts`: applies the plan for one tenant (tenant-narrowed SQL in
   `foundation/data/queries.ts`) and encrypts the plain values of the added fields through `tenantEncryptionService`,
   with a compare-and-set update; a changed row or a missing key throws `MapSyncIncompleteError`.
5. New action `foundation encryption-keys sync-maps (--all|--club|--tenant) [--dry-run] [--reencrypt]`, one
   transaction per tenant (an incomplete tenant rolls back, status `attention`, exit 1).
6. `scripts/vereino-predeploy.sh` runs `sync-maps --all` after the role ACL sync (Railway pre-deploy and the VPS
   `migrate` job share the script).
7. `club_core` restore runs the sync for the restored club right after the archive's maps go in, before its rows are
   encrypted (an archive older than a map).
8. Integration test `ISSUE-1433-encryption-map-sync`; docs `deploy.md` (_Encryption map sync_), `key-store.md`
   (_Commands_), `clubs.md`; lesson `new-encryption-map-reaches-existing-tenants-at-deploy`.

## Decisions

- An action of `foundation encryption-keys`, not a new command: the DD-K11 tenant listing is approved for those
  shell-only commands; every further read and write is narrowed to one listed tenant.
- Sync at pre-deploy instead of a migration per map: one generic step covers every future `encryption.ts` and restored
  clubs; migrations stay schema-only.
- Encrypt only the fields the run added (cheap on every deploy); `--reencrypt` is the operator's repair for writes an
  old release made during the deploy window.
- A tenant with no live map of its own gets nothing (encryption off when it was created, or a deleted club).
- Values that are not text are reported (`rowsUnsupported`), not failed: the platform's `rotate-encryption-key` handles
  them.

## Checks

- `jest` `encryption-map-sync.test.ts` + `key-store.test.ts`: 35 passed, 100 % lines/branches/functions of both files.
- `yarn typecheck`: exit 0.
- `yarn test:integration:vereino --filter ISSUE-1433`: first run failed on my expectation (the fixture club keeps maps
  in two scopes, tenant-wide and organization, so the map is added twice); test fixed, second run `1 passed`.
- `yarn test:integration:vereino --filter TEST-M07` (club export, delete, restore; the filter also matched the communication TEST-M07): 2 passed.
- `yarn verify`: lint first failed on two unnecessary type assertions in the new code (fixed); `yarn verify --from lint`: all 23 steps passed (the steps before lint passed in the first run, `yarn typecheck` re-run after the fix: exit 0).

## Open problems / next steps

- After merge and the staging deploy: run `yarn mercato foundation encryption-keys sync-maps --all --dry-run` (expect
  `unchanged` = all tenants), `verify --all`, and record the counts on #1433 (no keys, no values). Then production.
