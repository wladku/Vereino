# Restore drills

One record per drill, newest first, from the template in [`backups.md`](backups.md#drill-record-template)
(ENG-TEST-09, ENG-TEST-10, DRILL-H01). A drill over its RTO target, or a failed one, also lists an action item with an
owner and a date.

## Drill 2026-12-12 (single club)

First single-club restore drill (`backups.md` → *Single-club restore drill*), E22 staging exit gate (#852; run log
[`.ai/runs/2026-12-12-single-club-restore-drill-test-bramka.md`](../../.ai/runs/2026-12-12-single-club-restore-drill-test-bramka.md)).

| | |
|---|---|
| Run by | Claude Code (cezar run `45bd3f38`) for Władysław Kuć, owner request of 2026-12-12 on #852 |
| Backup restored | `test-bramka-export-2026-12-12.zip` (70 346 bytes, sha256 `c116574bea48b8eb59570979c19fc66fff1f0886253da3048fd6d1ffb6b8a6fb`, checked before the restore), the synthetic club `test-bramka` exported on the Railway staging by its administrator through the "Export club data" banner (#1381); manifest `exportedAt` 2026-12-12 20:26:44 UTC |
| Key-store snapshot | not used: the archive is decrypted. Staging runs `VEREINO_KEY_STORE=vault` (#740); the scratch target ran `derived` with a throwaway `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` and no `VAULT_*`. `encryption-keys verify --club test-bramka`: `status: ok`, 628 rows, 628 decrypts, `fails: 0`, `plaintext: 0` |
| Uploaded files | none in the archive (`files: 0`; `missingFiles: []` on the check export) |
| Where | scratch `pgvector/pgvector:pg17-trixie` container on the build host (`cezar-ws`), localhost port, database `staging`, migrated with `yarn db:migrate` from `main` at `7e82ee83e`; removed with its volume after the drill |
| Started / restored / verified (UTC) | 20:29:22 / 20:30:06 (`restore-club`, `status: "restored"`) / 20:30:15 (check export) |
| RTO measured | 0.9 minutes to step 4 (target ≤ 60), of which migrating the empty database took 30 s. Not measured: index rebuild and an app serving the club |
| RPO at restore time | 3 minutes since the export (target ≤ 24 h) |
| Tables / rows compared | 30 module files, 154 tables, 1 053 rows of the source (24 non-empty tables: `audit_logs` 625, `integrations` 296, `auth` 24, `foundation` 20, `entities` 47, `dictionaries` 10, `groups` 9, `activities` 5, `notifications` 4, `scheduler` 4, `dashboards` 3, `people` 2, `directory` 2, `club_core` 1, `communication_channels` 1), compared as parsed JSON row by row by `id`. Differences: (1) `audit_logs.action_logs` +1 row, "Restore the club data" (`club_core.club_settings`, 20:30:06), expected; (2) `auth.users.email_hash` of the one user: the source holds staging's keyed hash, the check export a `v2:` HMAC under the scratch key — `email` equal in both, and the new hash equals HMAC-SHA-256 of the e-mail under the scratch target's pepper, so the restore computed it again for the target as designed (the runbook now names this case). Nothing else differs |
| Result | passed |
| Action items | none. Owner's step outside the drill: delete `test-bramka` on staging after its notice ends (2027-01-08) |

## Drill 2026-12-06

First drill, phase E4 exit gate on the Railway staging (#855; run log
[`.ai/runs/2026-12-05-issue-855-e4-exit-gate-live-3.md`](../../.ai/runs/2026-12-05-issue-855-e4-exit-gate-live-3.md)).

| | |
|---|---|
| Run by | Claude Code (cezar run `21217f31`) for Władysław Kuć, owner decisions of 2026-12-05 on #855 |
| Backup restored | `staging/daily/vereino-2026-12-06.dump.age` (dump time 2026-12-06 00:27 UTC, 15 911 506 bytes), encrypted to the [staging drill key](backups.md#staging-drill-key) |
| How the dump was taken | staging has no nightly backup job and no bucket yet, so one dump was taken for the drill: a temporary staging-only service `drill-855` (image `node:24-alpine` pinned by digest, `postgresql17-client`, `age`, `rclone`, the real `scripts/backup-dump.mjs`, `backup-common.mjs` and `vereino-ops-signal.mjs` of `main` at `ffda5503`) ran `rclone serve s3` on a private folder as the bucket stand-in, then `backup-dump.mjs` against it (`backup.dump.succeeded`, 3.5 s), then `backup-restore.mjs --counts-only` against staging for the source counts; the build host read the ciphertext through the service's temporary domain. Service and domain were deleted at 00:28 UTC |
| Key-store snapshot | not in vault mode (`backup.vault.skipped`) |
| Uploaded files | not covered: Railway has no files archive (`backup.files.skipped`) |
| Where | scratch `pgvector/pgvector:pg17-trixie` container on the build host (`cezar-ws`), private Docker network; restored with the locally built job image (`docker/backup/Dockerfile`) and `scripts/backup-restore.mjs` |
| Started / restored / verified (UTC) | 00:27:55 / 00:28:05 / 00:28:10 |
| RTO measured | 0.25 minutes for the database restore (target ≤ 60). Not measured: pointing an app at the restored database, which the drill did not do (owner decision: restore into a scratch database only) |
| RPO at restore time | under 1 minute since the dump (target ≤ 24 h). On staging the RPO is unbounded until a nightly job runs there (action item 1) |
| Tables / rows compared | 199 tables, 120 248 rows; `diff` of the per-table counts (source at 00:27 UTC, restore at 00:28 UTC): none |
| Result | passed |
| Action items | 1. A nightly backup job and bucket for staging (Railway cron or the VPS timer), encrypted to the staging drill key, so the next drill restores a real nightly copy — owner, before the VPS staging host goes live. 2. Next drill restores into a sibling app as well and measures the full RTO to "app serving" — owner, with the quarterly drill (2027-03). |
