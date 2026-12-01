# Run: count `vereino.ops.tls.limited` in the VPS host check (#972)

- **Trigger:** cezar run `8ebc6283-3045-4dff-a46b-9514b660aad2` (workflow `vereino-issue`), skill `om-auto-fix-issue`.
- **Issue:** #972 (follow-up of PR #957, VPS spec `.ai/specs/2026-11-29-vereino-own-vps.md` phase 4, DD-H05, DD-H16).
- **Branch:** `feat/issue-972-tls-limited-host-check`.
- **Route:** `direct` (follow-up the spec already promises: "the host check reports `vereino.ops.tls.limited`"); no
  new module, dependency, migration or route.

## Goal

The host check counts the TLS gate's refusals (`vereino.ops.tls.limited` in the app slots' logs) since its last run
and alerts above a threshold through the same heartbeat `/fail` path as the other checks.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other queued or running run for 972. Claimed the issue (assignee,
   `in-progress`, `🤖` comment naming the run, worktree and branch).
2. Read `scripts/vps-host-check.mjs`, its tests, `vereino-ops-signal.mjs`, `deploy/vps/bin/vereino-deploy`
   `cmd_host_check`, the Compose job `host-check` and the route `club_core/api/tls-ask` (pino JSON line with
   `"signal":"vereino.ops.tls.limited"`).
3. Implemented the count, the alert, the `vereino-deploy` side, tests and docs (below).
4. `yarn test:scripts` (coverage 100 %), then `yarn verify`.

## Decisions

- **How the container reads app logs.** The check's container has no Docker socket on purpose (phase 4 kept `/run`
  unmounted), and the `local` log driver's files are a binary format. So `vereino-deploy host-check` (root, on the
  host) writes `docker compose logs --no-log-prefix --timestamps --since 70m app-blue app-green | grep -F
  vereino.ops.tls.limited` into `/var/lib/vereino/host-check/tls-limited.log` (temporary file, then rename; owned by
  uid 1000, mode 0600), or `#unreadable` when `compose logs` fails. Not stdin: a hand-run of the Compose job with a TTY
  would hang, and a file lets an older host script simply not write it.
- **"Since its last run".** The state keeps `tlsCountedUntil` (ISO time of the last run that counted); a line counts
  when its Docker timestamp is after it and not after now, so overlapping 70-minute windows never count a refusal
  twice. A first run (no mark) counts the whole file, which the shell bounds to 70 minutes. The state stays version 1
  (the field is optional), so a rollback to a release before #972 keeps the memory week; that release drops the field,
  and the next newer run counts the last 70 minutes once more (rare, accepted).
- **Threshold:** 3 or more refusals in one run alert (`vereino.ops.host.tls.limited`, `warn`, `/fail`). One or two are
  usually one guest's retries that the window frees (`Retry-After`); they still show as `tlsLimited` on the run's line
  (digest).
- **Unreadable logs** fail the check (`host.check.failed`, `reason: app-logs-unreadable`, exit 1), as every other
  unreadable input does. A **missing** file (host script one release older than the image, BC §7) counts nothing and
  keeps the previous mark.

## Files changed

- `scripts/vps-host-check.mjs` — `countTlsLimited`, `TLS_LIMITED_*` constants, state field `tlsCountedUntil`,
  `evaluate` signal `host.tls.limited`, reading `tls-limited.log`.
- `packages/app/scripts/vereino-ops-signal.mjs` — event `host.tls.limited`, alert filter `hostTlsLimited`.
- `packages/app/scripts/__tests__/vps-host-check.test.mjs` — fake log stream tests (count window, threshold, no double
  count, missing file, unreadable file).
- `deploy/vps/bin/vereino-deploy` — `collect_tls_limited` before the host-check job.
- `docs/ops/monitoring.md`, `BACKWARD_COMPATIBILITY.md`, spec changelog
  `.ai/specs/changelog/2026-11-29-vereino-own-vps/2026-11-30-issue-972-tls-limited-host-check.md`.

## Commands and results

- `node --test scripts/__tests__/vps-host-check.test.mjs scripts/__tests__/vereino-ops-signal.test.mjs` — first run 36/37:
  `the runbook documents every alert filter` failed on `vereino.ops.host.tls.limited` until `monitoring.md` named it;
  then 37/37.
- `yarn test:scripts` — first run `99.97% branch coverage does not meet threshold of 100%` (`?? null` of a first run
  with a log file); after one more test: 853 pass, 0 fail, 100 % lines/branches/functions.
- `sh -n deploy/vps/bin/vereino-deploy` — ok (shellcheck not installed on this host).
- `yarn guard` — no blocking findings.
- `yarn verify` — first run failed at `format:check` (`packages/app/scripts/__tests__/vps-host-check.test.mjs is not
  formatted`); after `prettier --write`, `yarn verify --from format:check` passed, then one full `yarn verify` on the
  commit: all 25 steps passed (`test:scripts` 100 % lines, branches and functions).
- `collect_tls_limited` with a stub `compose`: a matching line is kept, other lines dropped, an empty file when none
  match, `#unreadable` when `compose logs` fails; mode 0600, no temporary file left; arguments
  `logs --no-color --no-log-prefix --timestamps --since 70m app-blue app-green`.
- `node scripts/vps-host-check.mjs` on a fake state dir with 3 refusal lines: `vereino.ops.host.tls.limited`,
  `tlsLimited: 3`, `tlsCountedUntil` saved; a second run counts 0.

## Not verified

- `collect_tls_limited` was not run against a real Docker host (no VPS here; `vps-smoke` does not run `host-check`). It
  uses only `docker compose logs` flags that exist in Compose v2 (`--no-color`, `--no-log-prefix`, `--timestamps`,
  `--since`).

## Next steps

- None for the issue. Out of scope as the issue says: the Caddy certificate archive (#956).
