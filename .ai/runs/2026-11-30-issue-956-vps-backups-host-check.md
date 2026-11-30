# Run: issue #956, backups, monitoring and the restore drill on the host (VPS spec phase 4)

- **Date**: 2026-11-30
- **Trigger**: cezar task (vereino-issue workflow, `om-auto-fix-issue`) on the label event of #956.
- **Issue / spec / branch**: #956 (E33-S05, epic #934) / `.ai/specs/2026-11-29-vereino-own-vps.md` phase 4 /
  `feat/issue-956-backups-monitoring-restore-drill`.

## Goal

The repository part of phase 4: a files step in `backup-dump.mjs` / `backup-restore.mjs` with tests and `yarn
test:backup`; the `vereino-backup` timer; `scripts/vps-host-check.mjs` with tests and its timer; the new optional
variable `VEREINO_OPS_HOST_HEARTBEAT_URL`; `backups.md`, `monitoring.md` and `incident.md` describing the host. The
bucket, the uptime monitor, DRILL-H01 and the exit gate are owner steps (O-5, O-6); the PR uses `Refs #956`.

## Steps

1. Duplicate guard: no other queued or running run for #956. Claimed the issue (assignee, `in-progress`, claim comment).
   #955 (phase 3, which the issue names as a dependency) is open and claimed by another run; phase 4's files are
   disjoint from phase 3's deliverables, so this run kept off `deploy.yml`, `host-setup.sh`, `vps.md`,
   `github-settings.md` and `key-store.md` and went ahead (code and docs only, as the issue scopes it).
2. Read the spec (phase 4, DD-H14…DD-H18, J-H04, the integration-coverage rows), the backup scripts and their tests,
   `deploy/vps/` of phase 2 (the `vereino-backup` units already existed), `vereino-ops-signal.mjs`, the three runbooks.
3. Files step: `backup-common.mjs` (names, retention, `filesArchiveForDump` sharing the snapshot's pick logic),
   `backup-dump.mjs` (`BACKUP_FILES_DIR`, `tar | age`, upload, prune to 30; runs even after a failed dump; keeps the
   first failed step), `backup-restore.mjs` (`--files-target`, `--files-object`; target must be missing or empty,
   refused before any download; decrypted before the database is touched, unpacked after it). Unit tests in
   `backup-files.test.mjs`; older tests updated for the new `files` name and the `backup.files.skipped` line. A new
   case in `backup-drill.e2e.mjs`: two files (one 256 KiB random) archived from a read-only mount, restored as the host
   user, compared byte for byte; a missing mount is `backup.files.failed`, step `files-archive`, exit 1.
4. Host check: `scripts/vps-host-check.mjs` (disk via `statfs`, `/proc/meminfo`, `/proc/vmstat` `oom_kill`, the reboot
   flag; hourly memory buckets over 7 days in a state file written atomically; one ping per run), the `host.*` events,
   heartbeat variable and alert filters in `vereino-ops-signal.mjs`, the Compose job `host-check`, `vereino-deploy
   host-check`, `systemd/vereino-host-check.{service,timer}`, `env/host-check.env.example`, `BACKUP_FILES_DIR` on the
   `backup` service, `vps-host-check.mjs` copied into the backup image.
5. Docs: `backups.md` (where it runs: the timer; variables in `backup.env`; files archive; owner setup on the host
   with the `vereino_backup` role; drill steps with `--files-target`; *Rebuilding a lost host* for J-H04/DRILL-H01),
   `monitoring.md` (signals of the host, alert table with the D-047 point 7 thresholds, *Host check*, log filters on
   the host, owner checklist with the forced disk alert), `incident.md` (first look on the host, playbooks for the
   host signals, rollback through `vereino-deploy`, *Host lost*). `.env.example`, BC §7 and `deploy/vps/README.md`.

## Decisions and reasons

- **No `env_file` for the host check.** Compose resolves the `env_file` of every service of an active profile when it
  loads the project (checked: `docker compose --profile jobs config` fails on a missing `backup.env`), so a new
  required file would break `compose run backup` and `run migrate` on a host that lacks it. `vereino-deploy host-check` reads the
  optional `/etc/vereino/host-check.env` and passes the URL with `compose run -e NAME` (environment, never argv).
- **No `/proc` or `/run` mount.** `/proc/meminfo` and `/proc/vmstat` are host-wide inside a container (checked: the
  container's reading equals the host's), and mounting `/run` would expose the Docker socket; `vereino-deploy` checks
  `/run/reboot-required` and passes a flag. Only the Docker data root is mounted, read-only, as DD-H16 says.
- **Memory week**: hourly `[hour, sum, count]` buckets (at most 168), average counted only once the oldest bucket is
  167 hours old, so a new host does not alert on its first day. Swap is a digest item from 64 MB (a few MB are always
  swapped on a busy host). Disk alerts above 70 % and, separately, above 85 % (`critical`).
- **Exit 0 on alerts**: the alert travels by the ping; exit 1 only when the check could not run, so systemd shows real
  failures only.
- **Files step runs after a failed dump** so a broken step does not cost the night's files; the reported step stays
  the first failure.
- **Not built (follow-ups)**: the Caddy certificate archive of DD-H15 (Caddy's keys are root-only 0600 and the job
  runs as uid 1000; reading them needs a root job — a privilege decision for the owner), and counting
  `vereino.ops.tls.limited` in the host check (it needs the app containers' logs). Both are noted in the spec
  changelog row and the PR.

## Files changed

`scripts/backup-{common,dump,restore}.mjs`, `scripts/vps-host-check.mjs`, `packages/app/scripts/vereino-ops-signal.mjs`,
`packages/app/scripts/__tests__/{backup,backup-vault,backup-files,vps-host-check,vereino-ops-signal}.test.mjs`,
`packages/app/scripts/__tests__/backup-drill.e2e.mjs`, `deploy/vps/{compose.yml,README.md,bin/vereino-deploy}`,
`deploy/vps/systemd/vereino-host-check.{service,timer}`, `deploy/vps/env/host-check.env.example`,
`docker/backup/Dockerfile`, `docs/ops/{backups,monitoring,incident}.md`, `packages/app/.env.example`,
`BACKWARD_COMPATIBILITY.md`, `.ai/specs/changelog/2026-11-29-vereino-own-vps/2026-11-30-issue-956-phase-4.md`.

## Commands and results

- `node --test` of the backup, files, host-check and ops-signal tests with coverage: `backup-common.mjs`,
  `backup-dump.mjs`, `backup-restore.mjs`, `vps-host-check.mjs`, `vereino-ops-signal.mjs` all 100 % lines, branches,
  functions.
- `yarn test:backup`: 6 passed, 0 failed (includes `#956 the uploaded files are archived and come back byte for byte;
  a missing volume fails the run`).
- `node scripts/vps-compose-check.mjs`: every rule holds. `yarn dockerfiles:check`: passed.
- `shellcheck` (koalaman/shellcheck v0.10.0 in Docker) on `vereino-deploy`: only findings that predate this change
  (lines 283, 285, 293, 363, 475); none in `cmd_host_check`.
- The host check run by hand on this machine and inside the built backup image (read-only disk mount, state mount,
  reboot flag): one JSON line per signal, state file mode 0600, exit 0.
- `vereino-deploy host-check` with `VEREINO_PREFIX` and a stub `docker`: `compose run --rm --no-deps -T -e
  VEREINO_OPS_HOST_HEARTBEAT_URL -e HOST_CHECK_REBOOT_REQUIRED=0|1 host-check`, the URL only in the environment, an
  absent `host-check.env` gives an empty URL, the state directory created 0700 for uid 1000, a failing run emits
  `{"status":"failed","step":"host-check",…}` with exit 1. `docker compose --profile jobs config` renders `host-check`.
- `yarn verify` and `yarn guard`: see the PR.

## Open problems / next steps

- Owner: O-5 (bucket), O-6 (monitor and the four heartbeats), `host-check.env`, the timers, the forced disk alert on
  both phones, DRILL-H01 with its RTO in `docs/ops/restore-drills.md` (phase 4 exit gate).
- Follow-ups: the Caddy certificate archive (root job decision) and `vereino.ops.tls.limited` in the host check.
- Phase 3 (#955) installs the units with `host-setup.sh`; it should install `vereino-host-check.*` next to
  `vereino-backup.*`.
