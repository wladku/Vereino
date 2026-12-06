# Run: #855 phase E4 exit gate on staging (third attempt)

- **Trigger:** cezar `vereino-issue` run `21217f31`, issue #855 relabelled `cezar` after the owner replaced the Railway
  token (owner comment 2026-12-05 21:21Z).
- **Spec:** `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` (ENG-AC-08…10, ENG-TEST-08…13).
- **Branch:** `docs/issue-855-phase-e4-exit-gate` (carries the logs of the two earlier attempts, `…-live.md` and
  `…-live-2.md`).
- **Scope (owner decisions 2026-11-27 and 2026-12-05):** staging only, night window 01:00–05:00 Europe/Warsaw
  (00:00–04:00 UTC), pilot data untouched, never production, the restore goes into a scratch PostgreSQL on the build
  host.
- **Result:** ENG-TEST-08 (health part), -09/-10, -11 (headers), -12 and -13 passed on staging between 2026-12-05
  21:32 and 2026-12-06 00:28 UTC; staging restored to its prior state. Open: alert times (owner), production, `no-store`.

## Steps

1. Duplicate guard: runs `1e59b8c8` and `b012ce69` of #855 are `done`; continued. Claimed #855 (assignee,
   `in-progress`, claim comment 7445701344).
2. Railway access, 21:28Z: `railway status` with `~/.config/vereino/railway-staging.env` names project `vereino`,
   environment `staging`; services `app`, `worker`, `Postgres` (`pgvector/pgvector:pg17-trixie`, volume), `Redis`
   (`redis:8.2`, volume). The app runs `sh ./scripts/railway-predeploy.sh` as pre-deploy command and `/api/healthz` as
   health check. The project token cannot open `railway ssh` (`Unauthorized`), staging has no TCP proxy on Postgres and
   no backup cron service, so the nightly off-site dump does not exist on staging yet.
3. ENG-TEST-11, 2026-12-05T21:32Z: `node scripts/smoke.mjs https://app.staging.vereino.org` → `PASS health` (200),
   `PASS sign-in page`, `PASS security headers` (CSP, Referrer-Policy, X-Content-Type-Options, X-Frame-Options,
   Permissions-Policy, HSTS), `SKIP no-store` (no staging smoke account); `smoke: passed`, exit 0.
4. Staging drill key pair (owner decision 2026-12-05 21:00Z): `age-keygen` in the locally built backup image; private
   key as `BACKUP_AGE_IDENTITY_STAGING` and public key as `BACKUP_AGE_RECIPIENT_STAGING` in
   `~wkuc/.config/vereino/railway-staging.env` (mode 600). Public key
   `age10wc5n2cl4tn3x65j299kstk4e75cfqylc9clap8x5rs52q45k5msvzjcpg`. It is not added to
   `docker/backup/age-recipients.txt`: that file is shared with production, whose dumps must stay readable only with
   the owner's key.
5. Dump path rehearsal (local only): with no SSH and no TCP proxy, the dump is taken inside staging by a temporary
   service built from `docker/backup/Dockerfile` (the real job image) that runs `rclone serve s3` on a local folder and
   then the real `scripts/backup-dump.mjs` against it; the build host's restore reads the ciphertext through that
   service's temporary public domain with the real `scripts/backup-restore.mjs`. Rehearsed against two local
   PostgreSQL 17 containers: `backup.dump.succeeded` (`staging/daily/vereino-2026-12-05.dump.age`), restore printed
   `public.t 500`, `1 tables`. Containers, network and keys of the rehearsal removed.

## Decisions

- **Dump transport:** a temporary staging-only service (created with the staging `environmentId`; staging is a fork,
  so the service exists only there) is the least intrusive way to run `pg_dump` next to the database: no public
  PostgreSQL port, the database credential stays a Railway reference, and only age ciphertext leaves Railway, behind a
  random S3 key pair. The service and its domain are deleted right after the restore.

## Night window (2026-12-06, all times UTC; 01:00–05:00 Europe/Warsaw = 00:00–04:00 UTC)

Railway access through the GraphQL API with the staging project token (`Project-Access-Token`), environment
`staging` only. Before: health 200; app `8cc7755e` (deployed by `main` at 22:31), worker `09b31fc8`, Postgres
`da2e4f54`, Redis `c45873cf`, all `SUCCESS`.

### ENG-TEST-12 — required variable removed (passed)

| Time | Step |
|---|---|
| 00:00:14 | `variableDelete` `APP_URL` on app |
| 00:00:40 | `deploymentRedeploy` of `8cc7755e` → `3467ff8c` |
| 00:01:25 | `3467ff8c` `FAILED`, step `PRE_DEPLOY_COMMAND`: "Pre-deploy command failed"; log: `[vereino] Refusing to start: required environment variables are missing or invalid (S8.10): - APP_URL is missing (the public http(s) base URL)` |
| 00:01:38 | `APP_URL` restored (`https://app.staging.vereino.org`, `skipDeploys`), read back |

`/api/healthz` answered 200 throughout (serving release `8cc7755e`).

### ENG-TEST-13 — empty database URL (passed on the second attempt)

| Time | Step |
|---|---|
| 00:01:44 | attempt 1: `variableUpsert` `DATABASE_URL=""` → `true`, but the read-back still held the 26-character reference `${{Postgres.DATABASE_URL}}`; Railway ignores an empty value |
| 00:01:45–00:03:13 | redeploy `d9b9cd6e` therefore `SUCCESS` with the normal URL (void as a test; one health probe at 00:02:47 timed out after 10 s during the switch to the new release) |
| 00:03:23 | attempt 2: `variableDelete` `DATABASE_URL`, read back: absent |
| 00:03:25 | `deploymentRedeploy` of `d9b9cd6e` → `db1e5dbf` |
| 00:04:04 | `db1e5dbf` `FAILED`, step `PRE_DEPLOY_COMMAND`; log: `[vereino] Refusing to start: … - DATABASE_URL is missing (a postgres:// connection URL)`. The boot check is the pre-deploy step's first command, so neither `yarn db:migrate` nor any `yarn initialize` ran |
| 00:04:22 | `DATABASE_URL` reference `${{Postgres.DATABASE_URL}}` restored, read back |

Health 200 throughout attempt 2 (serving release `d9b9cd6e`).

### ENG-TEST-08 — PostgreSQL, then Redis stopped (health part passed; alert times: owner)

| Service | Stop requested | First 503 seen | Last 503 | Start requested | 200 again | Outage |
|---|---|---|---|---|---|---|
| PostgreSQL (`deploymentStop` / `deploymentRestart` `da2e4f54`) | 00:04:29 | 00:04:39 | 00:09:56 | 00:09:58 | 00:10:10 | 5 min 41 s |
| Redis (`deploymentStop` / `deploymentRestart` `c45873cf`) | 00:10:24 | 00:10:40 | 00:15:45 | 00:15:47 | 00:15:59 | 5 min 35 s |

During both outages `/api/healthz` answered 503 in 1.6–2.1 s (the 1.5 s probe timeout), probed every 10–15 s. The
worker process (`09b31fc8`, pid 33) stayed up through both: jobs failed during the gaps and `Job completed` lines
resumed at 00:10:00 and 00:16:05. Volumes were kept; no data was touched. `node scripts/smoke.mjs` after the Redis
outage: `smoke: passed`. **Alert times:** the owner confirms on #855 when the uptime monitor's alerts arrived for the
two outages above (expected within 5 minutes of 00:04:29 and 00:10:24; the monitor fires after 3 failed 1-minute
checks).

### Restore drill — ENG-TEST-09/10 (passed)

| Time | Step |
|---|---|
| 00:17:21 | `serviceCreate` `drill-855` with the staging `environmentId` (only in staging), variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, random S3 key pair, staging drill recipient; domain `drill-855-staging.up.railway.app` → port 8080 |
| 00:17:47–00:24:42 | attempt 1: repository source with `dockerfilePath: docker/backup/Dockerfile` built the root `Dockerfile` (app image) anyway: `pg_dump: command not found` (exit 127), nothing dumped |
| 00:25:12–00:25:58 | attempt 2 with `RAILWAY_DOCKERFILE_PATH`: same (the root `railway.toml` pins `dockerfilePath = "Dockerfile"`) |
| 00:26:56–00:27:12 | attempt 3: image `node:24-alpine@sha256:116b800c…` + `apk add postgresql17-client age rclone`, the real scripts fetched at `main` `ffda5503`: `backup.dump.succeeded`, key `staging/daily/vereino-2026-12-06.dump.age`, 15 911 506 bytes, 3 495 ms; `backup-restore.mjs --counts-only` on staging: 199 tables |
| 00:27:55 | restore decision (RTO clock); scratch `pgvector/pgvector:pg17-trixie` ready at 00:28:01 |
| 00:28:05 | `backup-restore.mjs --identity … --target postgres://…@drill855-db` (local job image) → `Restored staging/daily/vereino-2026-12-06.dump.age`, 199 tables |
| 00:28:10 | `diff` of source and restored per-table counts: identical (199 tables, 120 248 rows) |
| 00:28:23 | `serviceDelete` `drill-855` (domain answers 404 after), scratch container, network, identity and bucket files deleted |

RTO 15 s for the database restore; RPO under 1 minute. Record in `docs/ops/restore-drills.md`.

### After

`railway status`: app, worker, Postgres, Redis online, no `drill-855`; app variables `APP_URL` and `DATABASE_URL` as
before the window; health 200. The app's latest deployment is the failed `db1e5dbf`; the serving release is
`d9b9cd6e` (same commit as `8cc7755e`, redeployed with unchanged variables). Window used: 00:00–00:28.

## Decisions (night)

- ENG-TEST-13 uses a **removed** `DATABASE_URL`: Railway silently drops an empty value, and the boot check treats
  missing and blank alike (`isSet` trims).
- ENG-TEST-12 removes `APP_URL`: no `VEREINO_*` variable is required at boot yet (`vereino-boot-env.mjs`), and
  `APP_URL` is required in production mode and not a secret, so it can be restored exactly.
- Outages were held about 5 minutes each so that the uptime monitor (3 failed checks, 1-minute interval) had its full
  alert budget, and not longer.
- ENG-AC-08/09/10 stay unticked: no production deploy exists (`app.vereino.org` does not answer), the alert times
  need the owner, and the drill restored into a scratch database, not a sibling app. Their gap notes now cite this
  evidence.

## Files changed

- `docs/ops/restore-drills.md` (new, first drill record), `docs/ops/backups.md` (*Staging drill key*),
  `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` (ENG-AC-08/09/10 gap notes), its changelog file
  `2026-12-06-issue-855-staging-exit-gate.md`, lesson `railway-staging-drills-empty-variable-and-config-as-code`,
  this log and the two earlier logs of #855.

## Open problems and next steps

1. Owner: confirm on #855 the alert arrival times for the outages at 00:04:29 and 00:10:24 UTC (both maintainers);
   later than 5 minutes is an action item (`docs/ops/monitoring.md`).
2. Production part of ENG-AC-08/10 once production exists (VPS, D-047): a release through the pre-deploy (`migrate`)
   step and `node scripts/smoke.mjs <production-url>`.
3. A staging smoke account without the staff second factor for the smoke's `no-store` check.
4. Restore-drill action items in `docs/ops/restore-drills.md` (nightly staging job; sibling-app restore with full RTO).
