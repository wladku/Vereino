# Monitoring and alerts

What watches Vereino on `staging` and `production`, which signal raises which alert, and the checklist the owner follows
to set it up. Engineering standards S15.4–S15.6 and S15.9, owner decision ENG-Q-05 (epic #460): an external uptime
monitor plus log-based alerts, no tracing or error-tracking backend in 1.0. What to do once an alert fires is in
[`incident.md`](incident.md).

## Signals on a host of Vereino's own

Staging and production run on cyber_Folks VPS hosts (D-047, VPS spec `.ai/specs/2026-11-29-vereino-own-vps.md`,
REQ-H10, #956). Nothing on the host sends a notification by itself, so every alert that must reach the maintainers
within minutes goes through the external uptime monitor (P-5, owner action O-6) or through GitHub:

- **HTTP checks** of each host's public URLs (*Uptime monitor checks*): the app, PostgreSQL and Redis behind
  `/api/healthz`, Caddy and TLS in front of it.
- **Heartbeat checks** (push checks: a job calls a URL; a missing call or a `/fail` call alerts) for the worker, the
  nightly backup, the payments invariants and the **host check** (*Host check*): disk, memory and out-of-memory kills,
  which the host measures every 5 minutes, because no vendor sees inside it.
- **Deploy failures** come from the GitHub job: `deploy-staging`, `deploy-production` and `rollback` of
  `.github/workflows/deploy.yml` fail when `vereino-deploy` exits 1 (the old release keeps serving), and GitHub notifies
  both maintainers of a failed workflow run (*Owner checklist* step 5).
- **Logs** stay on the host: the containers' logs in Docker's `local` driver (20 MB × 5 files per container), the
  systemd units (`vereino-backup`, `vereino-host-check`) and SSH in journald (at most 1 GB and 30 days, DD-H17). The
  log filters below are the documented signatures for triage and the weekly digest; no log vendor receives them
  (D-047 *Not decided here*). The jobs write the log lines too, so an alert can be built on them later without
  changing code.

## Alerts (S15.5)

Every alert goes to **both maintainers by e-mail and by phone push** (the monitor's mobile app or SMS). Everything
marked *digest* goes into the weekly review instead.

| Symptom (S15.5) | Signal | Alert rule | Worst-case time to alert |
|---|---|---|---|
| App unavailable | uptime HTTP check of `/api/healthz` | 3 consecutive failed checks, 1-minute interval | 3–4 min |
| PostgreSQL or Redis down | the same check: the route answers 503 within 2 s (measured below) | as above | 3–4 min |
| Host down or unreachable | the same check, and the host-check heartbeat stops | as above | 3–4 min |
| Public pages or sign-in broken | HTTP checks of `/p/<club-slug>` and `/login` | 2 consecutive failures, 5-minute interval | 10 min |
| Worker, scheduler or queue stopped | heartbeat `VEREINO_OPS_WORKER_HEARTBEAT_URL` | no ping for period 3 min + grace 2 min | 5 min after the last ping |
| Backup failed | backup job pings `<VEREINO_OPS_BACKUP_HEARTBEAT_URL>/fail`; log line `vereino.ops.backup.failed` | a `/fail` ping alerts at once | < 1 min |
| Backup missed (job never ran) | heartbeat `VEREINO_OPS_BACKUP_HEARTBEAT_URL` | period 1 day + grace 2 h (S15.5: no successful run in 26 h) | 26 h |
| Payments invariant drift (S10.6, REQ-043) | job `payments:verify-invariants` pings `<VEREINO_OPS_PAYMENTS_INVARIANTS_HEARTBEAT_URL>/fail`; log line `vereino.ops.payments.invariants.drift` | a `/fail` ping alerts at once | < 1 min after the nightly run (03:00 club time) |
| Payments invariant check missed | heartbeat `VEREINO_OPS_PAYMENTS_INVARIANTS_HEARTBEAT_URL` | period 1 day + grace 2 h | 26 h |
| Deploy failed | the GitHub job `deploy-staging` / `deploy-production` / `rollback` fails | GitHub's failed-workflow notification | < 1 min after the job ends |
| Disk above 70 % (D-047 point 7: plan the next plan) | host check: `vereino.ops.host.disk.high`, `/fail` ping of `VEREINO_OPS_HOST_HEARTBEAT_URL` | a `/fail` ping alerts at once; repeats every 5 minutes while it holds | 5 min |
| Disk above 85 % (PostgreSQL stops on a full disk) | host check: `vereino.ops.host.disk.critical`, `/fail` ping | as above | 5 min |
| Memory above 75 % for a week (D-047 point 7) | host check: `vereino.ops.host.memory.high` (7-day average of used memory), `/fail` ping | as above, once 7 days of readings exist | 5 min after the average crosses |
| A container killed for lack of memory | host check: `vereino.ops.host.oom` (the kernel's `oom_kill` counter grew), `/fail` ping | as above, for the run that sees it | 5 min |
| Key store sealed on a host of Vereino's own (VPS spec DD-H19: no shares on the host, Vault starts sealed after every restart) | host check: `vereino.ops.host.vault.sealed` (Vault initialised and sealed), `/fail` ping; `vereino-deploy deploy` and `rollback` also log it and report `"vault":"sealed"` on their JSON line (#1089); unseal per [`key-store.md`](key-store.md) → *Unseal after a start* | a `/fail` ping alerts at once; repeats every 5 minutes while it holds | 5 min |
| Host check cannot run or read its inputs | heartbeat `VEREINO_OPS_HOST_HEARTBEAT_URL` (no ping), `vereino.ops.host.check.failed` (`/fail` ping) | period 5 min + grace 10 min; `/fail` at once | 15 min |
| Swap in use, reboot pending | host check: `vereino.ops.host.swap.used`, `vereino.ops.host.reboot.required` | *digest only* | — |
| HTTP 5xx above 1 % for 5 minutes | no per-request log on the host (Caddy's access log is off, DD-H17) | *gap*; the health and page checks catch a broken app | — |
| Webhook signature or processing failures | log search (see *Log filters*) | *digest only* | — |
| Queue backlog older than 15 minutes | none; the worker heartbeat catches a stopped worker, not a slow one | *gap* | — |
| Errors with a `reportError` fingerprint | log search `"Application error reported"` | *digest only* | — |
| TLS gate over its issuance limit (DD-H05) | host check: `vereino.ops.host.tls.limited` (3 or more app log lines `vereino.ops.tls.limited` since its last run), `/fail` ping; fewer: the `tlsLimited` count on the host check's line | a `/fail` ping alerts at once; fewer refusals are *digest only* | 5 min |

A failed scheduled job other than the backup shows up as `"Job failed"` in the worker log (digest); a job that stops
running at all stops the worker heartbeat only when it is `foundation:dispatch-sweep`, so the digest also checks the
`info` lines of the daily jobs.

## Uptime monitor checks

| Check | URL | Interval | Passes when | Notes |
|---|---|---|---|---|
| Health | `https://<host>/api/healthz` | 1 min | HTTP 200, body contains `"status":"ok"` | `vereino-deploy` and Caddy's upstream health check use the same path (S15.4, DD-H12) |
| Public club page | `https://<host>/p/<club-slug>` | 5 min | HTTP 200 | staging: the seeded demonstration club; production: the pilot club |
| Sign-in page | `https://<host>/login` | 5 min | HTTP 200 | proves the app renders pages, not only the health route |

Use two or more probe regions in the EU when the vendor offers them, so one network blip does not page anyone. Never
put a credential, token or member's page in a check URL.

### What `/api/healthz` does

The platform route probes PostgreSQL (`SELECT 1`) and, when `CACHE_STRATEGY=redis` (set by
`scripts/vereino-start.sh`), Redis, each with a 1 500 ms timeout, and answers `{"status":"degraded"}` with HTTP 503
when one fails, logging `[healthz] Infrastructure probe failed` with the component (`database` or `redis`).
Measured on 2026-11-20 with a production build (`next start`, `NODE_ENV=production`) — the local part of ENG-TEST-08:

| Case | Answer | Time |
|---|---|---|
| Both up | 200 `{"status":"ok"}` | 4 ms |
| PostgreSQL stopped (connection refused) | 503 `{"status":"degraded"}` | 7 ms |
| PostgreSQL hung (`docker pause`) | 503, `database healthcheck timed out` | 1.50 s |
| Redis stopped (`CACHE_STRATEGY=redis`) | 503, `redis healthcheck timed out` | 1.50 s |

## Heartbeat checks

| Check | Variable (service) | Pinged by | Period / grace |
|---|---|---|---|
| Worker | `VEREINO_OPS_WORKER_HEARTBEAT_URL` (worker; `/etc/vereino/app.env`) | the `foundation:dispatch-sweep` job after each successful sweep — the scheduler starts it every 2 minutes (for every club, or once for all clubs after `retire-club-schedules`, #629), through the queue and the worker, and it reads PostgreSQL; at most one ping a minute per process | 3 min / 2 min |
| Payments invariants | `VEREINO_OPS_PAYMENTS_INVARIANTS_HEARTBEAT_URL` (worker; `/etc/vereino/app.env`) | the nightly `payments:verify-invariants` job of every club (03:00 in the club's time zone, #531): `<url>` after a clean run, `<url>/fail` when a charge does not match its payments or the `KP`/`RG` numbering has a duplicate or a gap; by hand: `yarn mercato payments run-job --job verify-invariants --tenant <id> --org <id>`. Once the job runs on its sweep (`retire-club-schedules`, #629), the clubs ping nothing themselves: each sweep run pings **once**, after every club it enqueued has finished (or the runs' leases are over), `<url>/fail` when any of them drifted, failed or gave no result (#852; the round check `foundation:club-job-round`). A sweep run covers the clubs due in that 5-minute tick, so a night with clubs in several ticks or time zones still pings more than once, and a later clean run can clear the check; the `/fail` notification has already gone out, and `club-jobs status` keeps counting a drifted club as `failing` until its next clean run. Per-club schedules of the old setup ping per club as before | 1 day / 2 h |
| Backup | `VEREINO_OPS_BACKUP_HEARTBEAT_URL` (backup job, E18-S03 #464; `/etc/vereino/backup.env`) | `scripts/backup-dump.mjs` at the end of every nightly run (#519; `vereino-backup.timer`, 02:30 UTC): `<url>` after a successful run (dump, key-store snapshot, uploaded files), `<url>/fail` after any failed step, through the helpers of `packages/app/scripts/vereino-ops-signal.mjs`, which the job image copies in; by hand: `node packages/app/scripts/vereino-ops-signal.mjs backup.succeeded …` or `… backup.failed …` | 1 day / 2 h |
| Host check | `VEREINO_OPS_HOST_HEARTBEAT_URL` (host check, #956; `/etc/vereino/host-check.env`, optional) | `scripts/vps-host-check.mjs` every 5 minutes (`vereino-host-check.timer`): `<url>` when no alert holds, `<url>/fail` while disk, memory or an out-of-memory kill is over its threshold or the check cannot read its inputs (*Host check*); by hand: `sudo vereino-deploy host-check` | 5 min / 10 min |

The worker heartbeat needs the dispatch sweep's schedule (`docs/ops/deploy.md` → *Per-club jobs*): one system-wide
schedule once the instance runs on the sweeps, before that at least one club's — with neither there is no sweep and
the check alerts. A ping carries no
payload. A refused ping is logged by the worker as `Worker heartbeat ping failed`, by the backup job as
`"msg":"backup.heartbeat.failed"` and by the host check as `"msg":"host.heartbeat.failed"` (with the variable name,
never the URL) and by the manual helper as
`ops-signal: the heartbeat ping of VEREINO_OPS_BACKUP_HEARTBEAT_URL failed`; a refused ping never changes the job's
exit code. A backup or host check that never runs (a stopped timer, a host that is down) pings nothing, so the
missed-run alert fires after period plus grace.

## Host check

VPS spec DD-H16, REQ-H10, BR-H5 (#956). The host has no Node, so `vereino-host-check.timer` (every 5 minutes, first run
2 minutes after boot) starts `vereino-host-check.service`, which runs `sudo vereino-deploy host-check`: the Compose job
`host-check` of the serving release, `scripts/vps-host-check.mjs` in its backup image, with the Docker data root
mounted read-only and its state in `/var/lib/vereino/host-check/state.json`. It reads:

| Reading | Source | Threshold | Signal | Ping |
|---|---|---|---|---|
| Disk of the Docker data root (every volume, image and container log lives there, DD-H06) | `statfs` of `/var/lib/docker`, used share as `df` shows it | above 70 % | `vereino.ops.host.disk.high` | `/fail` |
| the same | the same | above 85 % | `vereino.ops.host.disk.critical` | `/fail` |
| Memory | `/proc/meminfo` (`MemTotal` − `MemAvailable`), averaged per hour, kept 7 days | 7-day average above 75 %, once 167 hours of readings exist | `vereino.ops.host.memory.high` | `/fail` |
| Out-of-memory kills | `/proc/vmstat` `oom_kill` (host-wide; a reboot resets it) | grew since the last run | `vereino.ops.host.oom` | `/fail` |
| Refusals of the TLS gate (DD-H05, #972) | app log lines `vereino.ops.tls.limited` of the slots `app-blue` and `app-green` since the last run | 3 or more | `vereino.ops.host.tls.limited` | `/fail` |
| Vault's seal (DD-H19, #1089) | `vault status -format=json` of the `vault` service (`initialized`, `sealed` only) | initialised and sealed; an uninitialised Vault (before its setup) alerts nothing | `vereino.ops.host.vault.sealed` | `/fail` |
| Swap | `/proc/meminfo` (`SwapTotal` − `SwapFree`) | 64 MB or more in use | `vereino.ops.host.swap.used` | none (digest) |
| Pending reboot | `/run/reboot-required` on the host (unattended-upgrades installed a kernel or libc) | present | `vereino.ops.host.reboot.required` | none (digest) |
| — | an input cannot be read or the state cannot be saved | — | `vereino.ops.host.check.failed` with a `reason` (`proc-unreadable`, `meminfo-unparsed`, `vmstat-unparsed`, `disk-unreadable`, `app-logs-unreadable`, `vault-status-unreadable`, `state-unwritable`), exit 1 | `/fail` |
| — | none of the above | — | `vereino.ops.host.ok` | `<url>` |

Each run writes one JSON line per signal (or one `vereino.ops.host.ok`), each with the readings `diskPercent`,
`memoryPercent`, `memoryWeekPercent` (once the week is covered), `swapUsedMb`, `oomKills` (new kills) and
`tlsLimited` (refusals of the TLS gate since the last run) and `vaultSealed` (once Vault's state is read), into the
journal of `vereino-host-check.service`:

```json
{"level":"warn","time":1796000000000,"name":"ops","signal":"vereino.ops.host.disk.high","msg":"Disk above 70 percent","diskPercent":72.4,"memoryPercent":48.1,"swapUsedMb":0,"oomKills":0}
```

One run pings once: `/fail` when any alert holds, the plain URL otherwise, so the check turns *down* while a threshold
holds and *up* again once it clears; digest-only signals never ping `/fail`. A damaged state file is started afresh
(`"stateReset":true`; the 7-day average then needs a week again). Disk and memory above their thresholds are the
upgrade triggers of D-047 point 7 (BR-H5): plan the next plan ([`capacity.md`](capacity.md)), and free disk at once
above 85 % (`docker image prune`, old releases, logs). An out-of-memory kill names no container; find it with
`journalctl -k --since -1h | grep -i 'killed process'` and `docker ps -a --filter status=exited`. Read the history:
`journalctl -u vereino-host-check --since -7d -o cat | grep vereino.ops.host`.

The TLS gate's refusals come from the app slots' logs, which the check's container cannot read (it has no Docker
socket): before each run `vereino-deploy host-check` writes the lines of `docker compose logs --timestamps --since 70m
app-blue app-green` that carry `vereino.ops.tls.limited` into `/var/lib/vereino/host-check/tls-limited.log` (or
`#unreadable` when the logs cannot be read, which fails the check with `app-logs-unreadable`). The check counts the
lines after its last counted run (`tlsCountedUntil` in its state), so a refusal is counted once. Three or more in one
run alert (`vereino.ops.host.tls.limited`): new clubs or a burst of new hosts used up 10 new hosts per hour or 40 per 7
days. A guest's address then waits for its certificate until the window frees (`Retry-After`); nothing has to be
done unless the refusals continue; then check in `docker logs vereino-caddy-1 --since 1h` which hosts Caddy asked for
and that each is a real club.

Vault's seal comes the same way: before each run `vereino-deploy host-check` asks the `vault` service
(`docker compose exec -T vault vault status -format=json`) and writes only `initialized` and `sealed` to
`/var/lib/vereino/host-check/vault-status.json` (or `#unreadable` when Vault gave no answer, e.g. its container is not
running, which fails the check with `vault-status-unreadable`). While Vault is initialised and sealed every run alerts
(`vereino.ops.host.vault.sealed`, `/fail`): Vault restarted (host reboot, crash, a deploy that recreated it) and holds
no unseal shares on the host (DD-H19). The app keeps the keys it read in the last 15 minutes; unseal it now
([`key-store.md`](key-store.md) → *Unseal after a start*). The alert clears on the next run after the unseal.

The `/fail` suffix is the convention of Healthchecks.io and Better Stack heartbeats; with another vendor, check that
it accepts a failure ping at `<url>/fail` before relying on it.

## Log filters

On the host (as a maintainer, `sudo`): the containers' logs with `docker logs <container> --since 168h 2>&1 | grep -F
'<filter>'` (containers `vereino-app-blue-1`, `vereino-app-green-1`, `vereino-worker-1`, `vereino-caddy-1`,
`vereino-vault-1`), the jobs' logs with `journalctl -u vereino-backup` or `journalctl -u vereino-host-check`. The
platform logger writes pino JSON with a numeric `level` (50 = error), so the filters match text.

| What | Filter | Written by |
|---|---|---|
| Backup failed | `vereino.ops.backup.failed` | `scripts/backup-dump.mjs` through `packages/app/scripts/vereino-ops-signal.mjs` (`vereino-backup` journal) |
| Backup succeeded / started | `vereino.ops.backup.succeeded`, `vereino.ops.backup.started` | the same |
| Disk over a threshold | `vereino.ops.host.disk.` (`vereino.ops.host.disk.high`, `vereino.ops.host.disk.critical`) | `scripts/vps-host-check.mjs` (`vereino-host-check` journal) |
| Memory high for a week | `vereino.ops.host.memory.high` | the same |
| Out-of-memory kill | `vereino.ops.host.oom` | the same |
| TLS gate refused new hosts in a run | `vereino.ops.host.tls.limited` | the same |
| Vault sealed (DD-H19) | `vereino.ops.host.vault.sealed` | the same |
| Host check could not run | `vereino.ops.host.check.failed` | the same |
| Host healthy / digest items | `vereino.ops.host.ok`, `vereino.ops.host.swap.used`, `vereino.ops.host.reboot.required` | the same |
| Health probe failed | `"[healthz] Infrastructure probe failed"` | `/api/healthz` (app slots) |
| Worker alive | `"Dispatch sweep finished"` | `foundation:dispatch-sweep` (worker), every 2 min per club |
| Worker heartbeat not delivered | `"Worker heartbeat ping failed"` | the same |
| Payments invariant drift | `vereino.ops.payments.invariants.drift` | `payments:verify-invariants` (worker), `error` line `Payments invariants drift` with `organizationId`, the counts, `chargeDrifts` (`[chargeId, kind, status, expectedStatus]`) and `numberingDrifts` (`[series, kind, month, count, numbers]`); ids and counts only, at most 50 of each |
| Payments invariants clean | `vereino.ops.payments.invariants.verified` | the same, `info` line `Payments invariants verified` |
| Payments invariants sweep run | `"Payments invariants sweep found failing clubs"` (`error`, token `vereino.ops.payments.invariants.drift`), `"Payments invariants sweep verified"` (`info`) | the round check of a sweep run (worker, #852): `clubs`, `failingClubs`, `unfinishedClubs`; counts only, the per-club lines above name the clubs |
| Payments invariants heartbeat not delivered | `"Payments invariants heartbeat ping failed"` | the same |
| Scheduled or queued job failed | `"Job failed"`, `"Job exhausted all attempts"` | platform queue (worker) |
| Error with a fingerprint | `"Application error reported"` | platform `reportError`; the line carries `error.code` = `<module>.<reason>` (S15.2) |
| Key store sealed or down after a start | `"[vereino-vault] unsealing failed"`, `"[vereino-vault] only one of VAULT_UNSEAL_KEY_1 and VAULT_UNSEAL_KEY_2 is set"`, `"[vereino-vault] Vault did not answer"`, `"[vereino-vault] the Vault server exited"` | `docker/vault/vereino-vault-entry.sh` (Vault, [`key-store.md`](key-store.md)) |
| Key store sealed, waiting for the owner (the normal start on a host of Vereino's own, DD-H19; on Railway a missing auto-unseal) | `"[vereino-vault] no unseal shares set"` | the same |
| Key store unsealed after a start | `"[vereino-vault] Vault is unsealed"` | the same |
| TLS gate over its limit | `vereino.ops.tls.limited` | `GET /api/club_core/tls-ask` (app slots, DD-H05) |
| Stripe webhook failures | `/api/payment_gateways/webhook/stripe` with an `error` level | app slots |

The backup line is one JSON record, for example:

```json
{"level":"error","time":1795000000000,"name":"ops","signal":"vereino.ops.backup.failed","msg":"Backup failed","step":"upload","exitCode":1}
```

Its fields hold step names, exit codes, sizes and durations only; a value that looks like a URL or a connection string
is written as `[redacted-url]` (S15.1). `packages/app/scripts/__tests__/vereino-ops-signal.test.mjs` checks that the
failure line matches `vereino.ops.backup.failed`, that the started and succeeded lines do not, and that this page
names every filter, variable and signal of the script (the host check's included).

### `reportError` fingerprints need `TELEMETRY_BACKEND=console`

`reportError` writes nothing while telemetry is off (`TELEMETRY_BACKEND` unset). With `TELEMETRY_BACKEND=console` the
platform logs every reported error as `Application error reported` with its `error.code` fingerprint and exports
nothing to any vendor (the console provider only writes logs; spans are `debug` and hidden at `OM_LOG_LEVEL=info`).
Set it in `/etc/vereino/app.env` (read by both app slots and the worker). This is not a tracing backend, so S15.3 and
ENG-Q-05 still hold.

## Weekly digest

Every Monday one maintainer runs the *digest only* filters over the last 7 days on each host, including
`journalctl -u vereino-host-check --since -7d -o cat | grep -E 'host\.(swap\.used|reboot\.required)' | tail -n 3`
(a pending reboot is planned into the next release window, DD-H18; swap that stays in use is a sign of the memory
trigger to come), opens an issue for every new fingerprint or failing job, and notes "digest done" with the date in
the team channel. Spending
the 30-day error budget (S15.6) stops feature deploys; see [`incident.md`](incident.md) → *Service level objectives*.

## Vendor candidates

The owner chooses; no agent creates an account. Prefer a vendor that stores data in the EU and offers HTTP checks,
heartbeat checks with a `/fail` URL, phone push and two notification recipients on the plan you pick. The monitor sees
only the public URLs and the timings, no personal data; still add the chosen vendor to the processor register
(`docs/compliance/processors.md`, E19) with its region and terms.

| Candidate | HTTP checks | Heartbeats | Notes to verify before choosing |
|---|---|---|---|
| Better Stack (Uptime) | yes | yes, with `/fail` | EU data region, phone push in the free tier, number of monitors |
| UptimeRobot | yes | on paid plans | heartbeat plan price, mobile push |
| Healthchecks.io | no | yes, with `/fail` | pair it with an HTTP monitor; self-hostable |
| Uptime Kuma (self-hosted) | yes | yes (push monitors) | needs its own host outside the VPS, or it goes down with the app |

## Owner checklist

Do it on `staging` first, run ENG-TEST-08, then repeat for `production` (P-5, owner action O-6).

1. Choose the vendor; create the account with both maintainers as recipients (e-mail and phone push).
2. Create the three HTTP checks of *Uptime monitor checks* for the environment's public host.
3. Create the four heartbeat checks with the periods and graces of *Heartbeat checks* (worker, payments invariants,
   backup, host check); copy each ping URL.
4. On the host (root files, mode 0600, [`vps.md`](vps.md)):
   - `/etc/vereino/app.env`: `VEREINO_OPS_WORKER_HEARTBEAT_URL=<worker ping URL>`,
     `VEREINO_OPS_PAYMENTS_INVARIANTS_HEARTBEAT_URL=<payments ping URL>`, `TELEMETRY_BACKEND=console`; then redeploy
     the serving release (`sudo vereino-deploy deploy <current digest> --allow-older`) so the app and worker read it;
   - `/etc/vereino/backup.env`: `VEREINO_OPS_BACKUP_HEARTBEAT_URL=<backup ping URL>` ([`backups.md`](backups.md) →
     *Variables of the backup job*);
   - `/etc/vereino/host-check.env` (template `deploy/vps/env/host-check.env.example`):
     `VEREINO_OPS_HOST_HEARTBEAT_URL=<host-check ping URL>`;
   - the timers: `sudo systemctl enable --now vereino-backup.timer vereino-host-check.timer`, then
     `systemctl list-timers 'vereino-*'`.
5. GitHub: both maintainers keep *Settings → Notifications → Actions* on "Notify me for failed workflows only" (e-mail
   and the mobile app), so a red `deploy-*` or `rollback` job reaches them.
6. Wait 5 minutes; the worker heartbeat and the host-check heartbeat turn *up*. If not, search
   `"Dispatch sweep finished"` and `"Worker heartbeat ping failed"` in the worker log, and run
   `journalctl -u vereino-host-check -n 20`.
7. Test the backup alert: in a shell of the backup image (`sudo docker run --rm --env-file /etc/vereino/backup.env
   ghcr.io/wladku/vereino-backup@<backup digest> node packages/app/scripts/vereino-ops-signal.mjs backup.failed
   step=drill` — the digest as in [`backups.md`](backups.md) → *Restore drill* step 5): an alert must arrive within 1
   minute; then run the same with `backup.succeeded` to close it. Then start the job once by hand
   (`sudo systemctl start vereino-backup.service`): the check gets a success ping when the run succeeds.
8. Test the disk alert with a forced threshold (VPS spec phase 4 exit gate): fill the Docker data root's filesystem
   above 70 % with a placeholder file, run the check by hand, and remove the file:

   ```bash
   df -B1 --output=size,used /var/lib/docker | tail -n 1     # size and used, in bytes
   sudo fallocate -l <0.72 × size − used, in bytes> /var/lib/docker/vereino-disk-drill
   sudo systemctl start vereino-host-check.service
   journalctl -u vereino-host-check -n 5 -o cat | grep vereino.ops.host.disk.high
   sudo rm /var/lib/docker/vereino-disk-drill && sudo systemctl start vereino-host-check.service
   ```

   Both maintainers' phones must show the host-check alert within 1 minute of the run, and the recovery after the
   second run. Record the times in the phase's run log.
9. Save the *Log filters* as a note for the weekly digest.
10. Run ENG-TEST-08 below and record the evidence.

### ENG-TEST-08 on staging (owner part)

1. Note the time (UTC). On the staging host stop PostgreSQL: `sudo docker stop vereino-postgres-1`.
2. Within 5 minutes both maintainers receive the alert. Record the minute it arrived and the `/api/healthz` answer
   (`curl -s -w '%{http_code}\n' https://<staging-host>/api/healthz` → `503`).
3. Start PostgreSQL (`sudo docker start vereino-postgres-1`); the check recovers (record the recovery notification).
4. Repeat with Redis (`vereino-redis-1`).
5. Record both runs (stop time, alert time, recovery time, who received it) in the run log and on the epic (#460). An
   alert later than 5 minutes is an action item: shorten the check interval or the failure count.
