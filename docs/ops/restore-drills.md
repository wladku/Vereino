# Restore drills

One record per drill, newest first, from the template in [`backups.md`](backups.md#drill-record-template)
(ENG-TEST-09, ENG-TEST-10, DRILL-H01). A drill over its RTO target, or a failed one, also lists an action item with an
owner and a date.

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
