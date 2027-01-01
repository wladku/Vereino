# Deployment runbook

How Vereino is deployed to Railway, checked after a deploy and rolled back (engineering standards S14.4, S14.5, ADR-012,
ADR-013, S8.10). Variables appear here by name only; values live in Railway as sealed variables and never in the
repository, a log, a spec or a transcript. Add a step here in the same pull request that makes it necessary.

One production instance serves every club, and one deploy updates every club at once (owner decision D-034,
`.ai/specs/research/decisions/D-034-many-clubs-on-one-instance.md`, epic #626). A bad release therefore reaches every
club together: [Production release](#production-release) is the process that keeps that risk small, and its
[checklist](#production-release-checklist) is what a maintainer runs for each release.

Security headers (E18-S02), nightly off-site backups and the restore drill (E18-S03, [`backups.md`](backups.md)) and
uptime monitoring and alerts (E18-S04, [`monitoring.md`](monitoring.md)) and the edge proxy that D-043 adds on a
trigger ([`edge-proxy.md`](edge-proxy.md)) have their own runbooks.

## Environments

| Environment | Where | Deploys | Data |
|---|---|---|---|
| local | a developer machine (`yarn dev`), the integration test runner (`yarn test:integration:vereino`) | by hand | throwaway |
| sandbox | the owner's machine (`vereino-sandbox-env/sandbox.mjs`), outside Railway | `node sandbox.mjs upgrade` | synthetic |
| `staging` | Railway project (Pro plan, EU West; D-039), environment `staging` | every commit on `main`, automatically | synthetic only |
| `production` | the same Railway project, environment `production` | a maintainer deploys a release tag by hand, inside the release window; never automatic | the real data of every club, plus the maintainers' demo club (synthetic) |

Each Railway environment has four services: **app**, **worker**, **PostgreSQL** (PostgreSQL 17 with pgvector) and
**Redis**, all in **EU West** (D-039), set as in [Railway service settings](#railway-service-settings). The owner runs and pays for the project (ENG-Q-03) on the Pro plan (D-039, superseding
Hobby). Volume backups and point-in-time recovery are turned on if Pro offers them; until a PITR restore is drilled,
recovery rests on the nightly off-site dump (RPO ≤ 24 h; E18-S03).

### Railway service settings

**Railway no longer reads `railway.toml`.** Since its move to infrastructure as code (`.railway/railway.ts`), a new
service built from this repository ignores the config files, and the API refuses to point a service at one ("Config as
Code (railway.json/railway.toml) is deprecated"; seen on 2026-11-27). Without the settings below a service builds with
Railpack instead of the `Dockerfile`, skips the pre-deploy step (no migrations) and has no health check.
`railway.toml`, `railway.worker.toml` and `railway.backup.toml` stay in the repository as the **reference for the
values**; set them on each service, per environment, in the service's *Settings* or with the CLI (below). Moving them
to `.railway/railway.ts` is a later change.

| Service | Source | Settings |
|---|---|---|
| **app** | this repository, branch `main` | Dockerfile path `Dockerfile`; pre-deploy `sh ./scripts/railway-predeploy.sh`; start `sh ./scripts/railway-start.sh`; health check `/api/healthz`, timeout 60 s; restart on failure, 3 retries; a public domain |
| **worker** | this repository, branch `main` | Dockerfile path `Dockerfile`; start `sh ./scripts/railway-worker.sh`; restart on failure, 3 retries; no public domain |
| **vault** | this repository, branch `main` | Root Directory `docker/vault`, Dockerfile path empty, watch paths `/docker/vault/**`; restart always; no public domain; volume at `/vault/data` ([`key-store.md`](key-store.md)) |
| **backup** (production only) | this repository, branch `main` | Root Directory `docker/backup`, Dockerfile path empty, watch paths `/docker/backup/**`; start `node scripts/backup-dump.mjs`; cron `30 2 * * *`; restart never ([`backups.md`](backups.md)) |
| **PostgreSQL** | image `pgvector/pgvector:pg17-trixie` | volume at `/var/lib/postgresql/data`; `PGDATA=/var/lib/postgresql/data/pg17-data`; no public TCP proxy (L-1) |
| **Redis** | Railway's Redis template | volume at `/data`; start command in *Redis* below; no public TCP proxy (L-1) |

**A Dockerfile outside the repository root.** On this project a *Dockerfile path* (or `RAILWAY_DOCKERFILE_PATH`) that
names another file than the root `Dockerfile` does not select it: the services report `builder: RAILPACK`, and the
`vault` service with Dockerfile path `docker/vault/Dockerfile` (also `/docker/vault/…`, also as the variable) built the
app's root `Dockerfile` on four deploys (#1326, 2026-12-08), as did a drill service with `docker/backup/Dockerfile`
(lesson `railway-staging-drills-empty-variable-and-config-as-code`). Such an image gets a **Root Directory** instead
(API: `serviceInstanceUpdate` with `{"rootDirectory":"docker/backup"}`), with the Dockerfile path left empty and no
`RAILWAY_DOCKERFILE_PATH` variable: Railway then uploads only that directory and builds the `Dockerfile` in it, and
the repository root's `Dockerfile` and `railway.toml` are not in the upload. Its `COPY` lines therefore name files
inside that directory only (`docker/vault`, `docker/backup`). `docker/backup` holds byte-for-byte mirrors of the
scripts the backup image needs (`scripts/backup-*.mjs`, `scripts/vps-host-check.mjs`,
`packages/app/scripts/vereino-ops-signal.mjs`); after changing one of them run
`node scripts/check-dockerfiles.mjs --write`, and `dockerfiles:check` (in `yarn verify`) fails on a stale mirror or a
`COPY` source outside the directory (#1328). Build them locally the same way: `docker build docker/vault`,
`docker build docker/backup`. After the first deploy of `backup` check the build log (`railway logs --build`): it
installs `postgresql17-client`, `age` and `rclone` and never runs the app's `yarn` build stages.

Every service runs in **EU West** (`europe-west4-drams3a`, Amsterdam). A new service may start in US East; move it
before it holds data: `railway service scale --service <name> --environment <env> europe-west4-drams3a=1 iad=0` (a
volume moves with it; `iad` is the id Railway gives US East in older projects, `us-east` in newer ones).

**With the CLI** (logged in as a workspace member, from a folder linked with `railway link`). The settings are not
secret, so a JSON file is fine:

```json
{"s":"<service id>","e":"<environment id>","i":{"dockerfilePath":"Dockerfile",
 "preDeployCommand":["sh ./scripts/railway-predeploy.sh"],"startCommand":"sh ./scripts/railway-start.sh",
 "healthcheckPath":"/api/healthz","healthcheckTimeout":60,"restartPolicyType":"ON_FAILURE","restartPolicyMaxRetries":3}}
```

```bash
railway api 'mutation($s:String!,$e:String!,$i:ServiceInstanceUpdateInput!){serviceInstanceUpdate(serviceId:$s,environmentId:$e,input:$i)}' --variables @app.json
railway api 'mutation($s:String!,$e:String!){serviceInstanceDeployV2(serviceId:$s,environmentId:$e)}' --raw-var s=<service id> --raw-var e=<environment id>
```

Service and environment ids come from `railway service list --json` and `railway environment list --json`. Deploy
with `serviceInstanceDeployV2` (or *Deploy* in the panel): `railway service redeploy` repeats the previous deployment
with its old settings and image. `builder` takes no `DOCKERFILE` value; the Dockerfile path `Dockerfile` selects the
root `Dockerfile` build, and any other Dockerfile needs a Root Directory (above; `{"rootDirectory":"docker/vault"}`
for the `vault` service). Check the build log (`railway logs --build`): the stages of the `Dockerfile` appear. In Git Bash on
Windows set `MSYS_NO_PATHCONV=1` first, or a value that starts with `/` is turned into a Windows path.
`railway environment edit --service-config` answered "No changes to apply" for every change on 2026-11-27; use the
API call above.

### PostgreSQL

Vereino needs PostgreSQL **17** with the **pgvector** extension (`CREATE EXTENSION vector` in the platform's
migrations; CI and local runs use `pgvector/pgvector:pg17-trixie`), and the nightly backup runs `pg_dump` 17, which
cannot dump a newer server. Railway's PostgreSQL template is version 18 without pgvector, so:

1. Add the PostgreSQL template (it brings the volume and the variables `DATABASE_URL`, `PGUSER`, `POSTGRES_PASSWORD`,
   ...) and move it to EU West.
2. **Before any other deploy**, set `PGDATA=/var/lib/postgresql/data/pg17-data` and the source image
   `pgvector/pgvector:pg17-trixie` (`serviceInstanceUpdate` with `{"source":{"image":"pgvector/pgvector:pg17-trixie"}}`),
   then deploy with `serviceInstanceDeployV2`. The template's first deploy left a version 18 cluster in
   `/var/lib/postgresql/data/pgdata`; the new directory starts clean.
3. The log shows `starting PostgreSQL 17.x`. A `postgresql.conf contains errors` with `autovacuum_worker_slots` means
   the directory was initialised by version 18 (for example by a `service redeploy` that still ran the old image):
   point `PGDATA` at another new directory while the database is empty.

### Redis

BullMQ keeps the queue (`QUEUE_STRATEGY=async`) and the scheduler's jobs in Redis, so Redis data must survive a
restart:

- attach a **volume** to the Redis service (Railway's Redis template mounts one at `/data`);
- enable append-only persistence and set `noeviction` **in the start command**. The template starts Redis without a
  config file, so `CONFIG REWRITE` cannot keep a `CONFIG SET` across restarts. Start command:

  ```sh
  /bin/sh -c "rm -rf $RAILWAY_VOLUME_MOUNT_PATH/lost+found/ && exec docker-entrypoint.sh redis-server --requirepass $REDIS_PASSWORD --save 60 1 --appendonly yes --appendfsync everysec --maxmemory-policy noeviction --dir $RAILWAY_VOLUME_MOUNT_PATH"
  ```

  It keeps the template's RDB snapshots (`--save 60 1`). BullMQ refuses to work reliably with an eviction policy, and
  evicting a job key loses a job silently;
- the app and the worker reach Redis through `REDIS_URL` (private network URL).

## Variables

The app and the worker check the required variables at boot and refuse to start, naming each missing or malformed
variable without printing a value (`packages/app/scripts/vereino-boot-env.mjs`, S8.10). The pre-deploy command runs the
same check first. `packages/app/.env.example` lists every variable with a placeholder.

Required by the boot check (production and staging run with `NODE_ENV=production`, set by the Docker image):

| Variable | Services | Notes |
|---|---|---|
| `DATABASE_URL` | app, worker | `postgres://` URL of the environment's PostgreSQL (Railway reference variable) |
| `JWT_SECRET` | app, worker | at least 32 characters, unique per environment (`openssl rand -hex 32`); the platform also rejects placeholders |
| `APP_URL` | app, worker | public `https://` base URL of the environment, used in e-mailed links |
| `REDIS_URL` | app, worker | required because the start scripts default to `CACHE_STRATEGY=redis` and `QUEUE_STRATEGY=async`; `CACHE_REDIS_URL` / `QUEUE_REDIS_URL` override it per subsystem; the rate limiter reads only `REDIS_URL` |
| `RATE_LIMIT_STRATEGY` | app, worker | `redis` (the start scripts' default): counters shared by instances and kept across deploys. On Railway anything else refuses to start (#738) |

Also set per environment (not checked at boot, but the feature they serve fails without them):

| Variable | Purpose |
|---|---|
| `AUTH_SECRET` | session and cookie signing secret, unique per environment |
| `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` | tenant data encryption fallback key; never change it on a running environment. Removed (copy kept in the password manager) at the key-store cutover, after `LOOKUP_HASH_PEPPER` holds its value ([`key-store.md`](key-store.md)) |
| `LOOKUP_HASH_PEPPER` | the key of lookup hashes (e-mail, PESEL, external ids); set it to the **current value of `TENANT_DATA_ENCRYPTION_FALLBACK_KEY`** and never change it (unset, the platform silently uses the fallback key). Required by the boot check when `VEREINO_KEY_STORE=vault` (#740, DD-K04) |
| `VEREINO_KEY_STORE` | optional; `derived` (default: tenant keys derived from the fallback key) or `vault` (tenant keys held in the Vault service, [`key-store.md`](key-store.md)). In `vault` mode the boot check requires `VAULT_ADDR`, `VAULT_TOKEN` and `LOOKUP_HASH_PEPPER`, requires `VAULT_KV_PATH` (if set) to be `secret/data`, and refuses `TENANT_DATA_ENCRYPTION_FALLBACK_KEY`, `TENANT_DATA_ENCRYPTION_KEY`, `ALLOW_DERIVED_KMS_FALLBACK` and `TENANT_DATA_ENCRYPTION` off; in `derived` mode it refuses `VAULT_ADDR` and `VAULT_TOKEN` (#740, DD-K03). Switch only with the cutover of [`key-store.md`](key-store.md) |
| `VAULT_ADDR`, `VAULT_TOKEN`, `VAULT_KV_PATH`, `VAULT_REQUEST_TIMEOUT_MS` | only with `VEREINO_KEY_STORE=vault`, on app, worker and scheduler: the Vault service's private URL, the sealed `vereino-app` token, `secret/data`, `3000` (below 3000 the boot check warns) |
| `NEXT_PUBLIC_APP_URL`, `PLATFORM_PORTAL_BASE_URL` | same value as `APP_URL` |
| `SYSTEM_EMAIL_PROVIDER`, `RESEND_API_KEY`, `NOTIFICATIONS_EMAIL_FROM`, `EMAIL_FROM` | outbound e-mail (S12.6) from the sending subdomain `mail.vereino.org`; DNS records, values and the check `yarn ops:mail-dns`: [`email.md`](email.md) |
| `OM_ENABLE_ENTERPRISE_MODULES=false` | no effect since the enterprise package was removed (ADR-023, #466); keep it false so a reinstalled package stays off |
| `DEMO_MODE=false`, `SELF_SERVICE_ONBOARDING_ENABLED=false` | no demo widgets, no self-service tenants |
| `OM_PASSWORD_MIN_LENGTH=12`, `OM_PASSWORD_REQUIRE_DIGIT=false`, `OM_PASSWORD_REQUIRE_UPPERCASE=false`, `OM_PASSWORD_REQUIRE_SPECIAL=false` | the password policy (#747, see *Password policy* below); app and worker. Unset, the platform default applies: 6 characters with a digit, an upper-case letter and a special character |
| `OM_INIT_SUPERADMIN_EMAIL`, `OM_INIT_SUPERADMIN_PASSWORD`, `OM_INIT_ADMIN_EMAIL`, `OM_INIT_EMPLOYEE_EMAIL` | only for the one-time initialisation below; remove them afterwards. Unset, `yarn initialize` creates a `superadmin` account at the platform's demo domain `acme.com` with the password `secret` |
| `VEREINO_STAFF_IDLE_MINUTES=30`, `REMEMBER_ME_DAYS=7` | the session limits of ENG-Q-12 (#737, see *Session lifetime* below); app only. Unset, the staff idle timeout is 30 minutes and "remember me" keeps a member signed in for the platform's 30 days |
| `VEREINO_CLUB_DOMAIN` | optional; the club domain of an instance with many clubs (see *Club addresses* below). Unset: one club per instance |
| `RATE_LIMIT_STRATEGY=redis` | the app's request limits (per route, per club) count in Redis, so every app replica shares them; with the default `memory` each process counts alone (many-clubs spec DD-M10, #633) |
| `VEREINO_CLUB_RATE_LIMIT_POINTS`, `VEREINO_CLUB_RATE_LIMIT_DURATION` | optional; each club's budget of authenticated API requests, default 600 per 60 s; `0` points switch it off. Tune from the capacity report ([`capacity.md`](capacity.md)) |
| `VEREINO_TLS_ASK_SECRET` | optional, sealed; only on a host of Vereino's own (VPS spec DD-H04, #944): the secret Caddy's internal site sends in `X-Vereino-Tls-Ask` when it asks `GET /api/club_core/tls-ask?domain=<host>` before it obtains a certificate on demand. The same value in the app's and Caddy's secrets files. Unset: the route answers 404 for every host, so Caddy issues no certificate. The route approves the host of `APP_URL`, the bare club domain, `www.` and every live club's address, at most 10 new hosts per hour and 40 per rolling 7 days (429 and the log line `vereino.ops.tls.limited` over it) |
| `VEREINO_ENVIRONMENT` | optional; `staging` or `production` on a host of Vereino's own, set by its Compose file (VPS spec DD-H08, #944). Set, the boot check applies the rules it applies on Railway (`RAILWAY_ENVIRONMENT_NAME`): `RATE_LIMIT_STRATEGY` must be `redis`, `RATE_LIMIT_ENABLED=false`, `OM_INTEGRATION_TEST` and `OM_TEST_MODE` refuse to start, an unset proxy depth warns. Any other value refuses to start. Never set it locally. A staging host of its own needs `staging` here for `club_core seed-pilot` (a Railway staging service has `RAILWAY_ENVIRONMENT_NAME=staging`); without a marker the seed refuses (#1050, `docs/ops/clubs.md`) |
| `VEREINO_HOME_CLUB_SLUG` | **deprecated**; the public slug of the one club of an instance without `VEREINO_CLUB_DOMAIN`, which `/` leads a guest to. Ignored once `VEREINO_CLUB_DOMAIN` is set; kept as the single-club fallback |
| `VEREINO_INSTANCE_ID` | optional; the id of this deployment that Vereino Enterprise licence keys are bound to (one for the shared cloud, its own for each dedicated instance). See *Enterprise licence keys* below |
| `VEREINO_LICENCE_KEYS`, `VEREINO_LICENCE_KEYS_FILE` | optional, sealed; the installed Enterprise licence keys. Unset: every Enterprise feature is off |
| `VEREINO_DUTIES` | optional; `on` turns volunteer duties on for the instance (volunteer duty spec, Q-VD04, #1263), app and worker. Unset or anything else: duties are inactive in every club (routes answer 404 `duties_disabled`, no reminders or notices, the panel's settings hide the switch and say why, switching on answers 409 `duties_unavailable`); each club's saved setting, slots and sign-ups are kept. **Staging: `on`. Production: unset until the lawyer answers Q-VD04** (Q-VD04 of [the volunteer duty spec](../../.ai/specs/implemented/2026-12-02-vereino-volunteer-duty-sign-up.md)) |
| `VEREINO_INVITATION_REMINDERS` | optional; `on` lets the daily club job `people:invitation-reminders` (18:00 club time) send its one reminder e-mail with a fresh 7-day invitation link to guardians who have not joined N days after the invitation (club setting *Reminder to families who have not joined*, default 5, 0 = none; family invitations spec REQ-FI05, #1848), worker. Unset or anything else: the job counts the due reminders and sends nothing. **Staging: `on`. Production: unset until the lawyer answers Q-FI06** ([the family invitations spec](../../.ai/specs/implemented/2026-12-19-vereino-family-invitations-after-import.md)) |
| `VEREINO_STYLE_REFRESH` | optional; the new app style (new app style spec DD-VS07, #2162), app only: `off` (default), `member` (member and public pages) or `all` (also the panel `/backend`). Unset or `off`: the Open Mercato look, as before. Any other value runs `off` with a boot warning; the active value is logged on start. Holds no data: switching back is a redeploy. **Staging: `all`. Production: unset until the owner signs off phase 3 (`member`) and phase 4 (`all`)** (Q-VS04 of [the new app style spec](../../.ai/specs/2026-12-30-vereino-new-app-style.md)). **Temporary:** phase 5 of the spec removes the switch after four weeks at `all` in production without a rollback (Q-VS05); from then on the new look is the only look and the variable is ignored |
| `VEREINO_PILOT_REFRESH_SLUGS` | optional, **staging worker only**: comma-separated pilot club slugs (at most 20) that the worker refreshes every night at 04:00 Europe/Warsaw (pilot club refresh spec phase 3, Q-PF07, #1608; [clubs.md](clubs.md#the-nightly-refresh-on-staging)). Unset or empty: off. The boot check refuses it on any host that is not staging. **Production: never** |

| `RATE_LIMIT_TRUST_PROXY_DEPTH` | the number of proxies in front of the app, **measured** per environment (see *Rate limits* below). Unset or `0` behind Railway's proxy, every client shares one counter: one client can block sign-in for everyone. The app starts but warns at boot |
| `RATE_LIMIT_ENABLED` | leave unset (on). On Railway or with `VEREINO_ENVIRONMENT` set, `false` refuses to start |

Never set in staging or production: `OM_TEST_MODE` (on Railway or with `VEREINO_ENVIRONMENT` the boot check refuses it), `OM_INTEGRATION_TEST` (it switches rate limits off; on Railway or with `VEREINO_ENVIRONMENT` the boot check refuses it), `OM_AUTOLOGIN_*`, `OM_ALLOW_DEV_AUTH_SECRET`.
No `VEREINO_*` variable is required at boot yet; a new one is added to the boot check, to `.env.example` and to this
table in the same pull request.

## Rate limits

Railway's edge has no configurable rate limiting, so every limit is the app's (#738; inventory of the routes and their
limits: `docs/compliance/asvs-checklist.md` → *Sessionless route inventory*). There is no edge proxy in front of the
app until a trigger of D-043 fires; an attack the app's limits cannot absorb follows [`edge-proxy.md`](edge-proxy.md),
which also says how to measure the depth below again behind a proxy. The platform limiter keys a client by its
address, which it reads from `X-Forwarded-For` only as deep as `RATE_LIMIT_TRUST_PROXY_DEPTH` allows: with `0` (the
default) it trusts no header and every client falls into one shared counter.

Measure the depth on each environment, never assume it:

1. Deploy with the depth unset. The boot log warns `RATE_LIMIT_TRUST_PROXY_DEPTH is unset or 0`.
2. From your machine, open a public club page or call `GET /api/foundation/identity/providers` once without and once
   with a made-up header: `curl -s -o /dev/null https://<host>/api/foundation/identity/providers` and the same with
   `-H 'X-Forwarded-For: 192.0.2.1'`.
3. In the app logs find `Client address unresolved behind a proxy` (component `sessionless-limits`, once per
   `forwardedEntries` value; no address is logged). `forwardedEntries` of the request without the header is the number
   of proxies that appended an address: that is the depth. When the request with the made-up header shows one entry
   more, the proxy appends to the header, and the made-up entry is never trusted at that depth; when it shows the same
   number, the proxy replaces the header, and the depth is the same.
4. Set `RATE_LIMIT_TRUST_PROXY_DEPTH` to that number on the app and the worker, redeploy, and check that the boot
   warning is gone.
5. Prove it: from two networks (for example a phone on mobile data and a laptop), sign in with a wrong password on one
   until it answers 429; the other still signs in. Restart the app service (or redeploy) and check that the first
   client still gets 429 until `Retry-After` passes — the counters live in Redis. Record the depth and both results in
   a run log (`.ai/runs/`).

When Redis cannot be reached the platform limiter keeps counting per process in memory, which resets on every deploy;
the app logs `Rate limiter store unreachable` once per outage (component `rate-limit-store-watch`) and
`Rate limiter store reachable again` when it is back. A refusal is logged as `Sessionless request over its rate limit`
with the limiter key prefix only.

## Production release

A release is a `vX.Y.Z` tag the owner creates on the merge commit of the release pull request
([`github-settings.md`](github-settings.md), section 7; ADR-021; #1057). The code of a release reaches every club in one
deploy; what can still be held back per club is behaviour, through a club setting (below).

### Stages: staging, the demo club, every club

1. **Staging.** Staging runs every commit on `main`, so it runs the tag commit as soon as the release pull request
   merges. If `main` has moved on since, redeploy the tag commit's deployment on staging (app, then worker) from
   Railway's **Deployments** list. On staging, the smoke check passes and a maintainer walks every item of the release
   notes as an administrator of the seeded demonstration club, in both languages.
2. **The demo club.** Production carries one club the maintainers own, with synthetic data and no real person in it.
   After the production deploy, the smoke check passes and the maintainer repeats the release-notes walk in this club
   before announcing anything. A behaviour behind a club setting is switched on here first and watched for at least a
   day. The demo club, like every club, is created with `yarn mercato club_core create-club`
   ([`clubs.md`](clubs.md)).
3. **Every club.** The release is announced. A behaviour behind a club setting is switched on for chosen clubs, then
   for every club, in later steps that need no deploy.

The demo-club stage cannot keep code from the other clubs: the deploy updates them all. A change that is risky for
clubs ships behind a club setting, or waits.

### Release window

Production releases happen **Tuesday to Thursday, 20:30–22:30 Europe/Warsaw**: after most evening trainings, before
the night jobs and the 06:00 and 09:00 schedules, and never on a weekend, when matches and tournaments run. No release
on the day before a public holiday, and none when no maintainer can watch the 06:00 and 09:00 jobs the next morning
(charge generation, maintenance and overdue reminders). Only a `priority-extreme` fix (outage, data loss, security) is
deployed outside the window; it follows the same checklist and its notes say why it could not wait.

### Release notes for club administrators

`CHANGELOG.md` is written for maintainers and operators. Club administrators get their own notes, in **Polish and
English**, published in the body of the tag's GitHub release and sent to the administrators at least one working day
before the window:

- what changes for administrators, coaches, guardians and members, in plain words and without internal ids;
- what a club has to do, if anything (a new setting to review, a text to check);
- what is switched on only for chosen clubs, and how a club asks for it;
- the release window, and that the app may answer slowly for a few minutes during it.

The notes carry no personal data and no club names other than the demo club. Until a message to every club's
administrators can be sent from the app, the maintainer sends it by e-mail.

### Schema changes: expand, then contract, across two releases

The pre-deploy command migrates while the previous release still serves every club, and a rollback starts the previous
release on the migrated schema (S5.4, S14.6). So every migration in a release works with the code of the release before
it:

- **Release N (expand)**: add the new table, column (nullable or with a default) or index; write both shapes or read
  both; backfill every club idempotently and in batches, so a backfill for 1,000 clubs neither locks a table nor
  stops halfway without a rerun.
- **Release N+1 (contract)**: only after release N has served production for at least a week without a
  rollback, enforce the constraint, switch the code to the new shape only, and drop the old one. Dropping a column or
  table still needs a product-owner decision and a verified backup (S5.4).

A breaking migration (rename, drop, type change, new `NOT NULL` without a default) never ships in one deploy. A pull
request with a contract step names the release that shipped its expand step; a release whose notes list a contract
step whose expand step is not yet in production is not cut.

### A new behaviour for chosen clubs only

ADR-019 still holds under D-034: **no feature-flag framework**. Its three switches cover a shared instance:

- **Club settings** carry per-club behaviour. A behaviour that must reach chosen clubs first gets a setting in
  `club_core_club_settings` (`club_core/lib/settings.ts`) whose default keeps the old behaviour. The column is an expand
  step like any other (a migration, so Ask First), and the setting is changed in that club's settings by an
  administrator or, for a rollout switch the club does not choose itself, by a maintainer. Once every club has it on and
  the old path is not needed for a rollback, a later release removes the old path, and the setting too when it is not a
  real club choice.
- **Environment kill switches** (`VEREINO_EMAIL_SENDING_ENABLED`, `VEREINO_ONLINE_PAYMENTS_ENABLED`) stop an external
  side effect for **every** club at once; they are incident tools, not a rollout tool. ADR-019 names them, but the app
  does not read them yet.
- **Module enablement** in `src/modules.ts` stays a per-instance switch for whole modules.

Revisit ADR-019 when a percentage or time-based rollout is needed, or when more than three rollout switches are live
at once; until then a new framework is out of scope (#634).

### Production release checklist

Run it in order and record it in the release's GitHub release or its tracking issue. Stop and roll back on any red
step after the deploy.

1. [ ] The release pull request is green and merged; the owner created `vX.Y.Z` and its GitHub release on its merge
   commit and relabelled the pull request `autorelease: tagged`.
2. [ ] Every migration in the release is an expand step, or a contract step whose expand step is already in production.
3. [ ] Staging runs the tag (app and worker); `node scripts/smoke.mjs <staging-url>` passes.
4. [ ] The release notes are walked on staging's demonstration club, in Polish and English.
5. [ ] The release notes (PL + EN) are in the GitHub release and were sent to club administrators a working day ago.
6. [ ] It is the window (Tue–Thu 20:30–22:30 Europe/Warsaw); a maintainer is free tomorrow until 10:00.
7. [ ] Deploy the tag to production: app, wait until healthy, then the worker from the same commit.
8. [ ] `node scripts/smoke.mjs <production-url>` passes; no new error fingerprint in the logs for 15 minutes.
9. [ ] The release notes are walked in the production demo club.
10. [ ] The per-club setup commands the release notes name are run for every club, every `schedules` entry `true`;
    `yarn mercato foundation club-jobs status` shows no `failing` club.
11. [ ] New club-setting switches are on in the demo club only; the plan for chosen clubs is in the release issue.
12. [ ] Next morning: the 06:00 and 09:00 jobs ran for every club (worker logs, `monitoring.md` checks).

## Deploy

The hosts of Vereino's own (cyber_Folks VPS, D-047) deploy through `.github/workflows/deploy.yml` and
`vereino-deploy` in the same order and with the same guarantees: [`vps.md`](vps.md). This section describes Railway,
which serves staging until spec phase 5.

Every deploy of the **app** service runs, in this order (ADR-013, S14.5):

1. **Build** the `Dockerfile` (`runner` stage; production build of the app).
2. **Pre-deploy** `sh ./scripts/railway-predeploy.sh` (the service's pre-deploy command, see
   [Railway service settings](#railway-service-settings)): the boot check, then
   `yarn db:migrate`, then `yarn mercato foundation sync-role-acls-if-changed` ([role ACL sync](#role-acl-sync)),
   then `yarn mercato foundation encryption-keys sync-maps --all --reencrypt` ([encryption map sync](#encryption-map-sync)). It
   runs once per deploy, never per replica. Any failure fails the deploy and the previous release keeps serving.
3. **Start** `sh ./scripts/railway-start.sh`: the boot check, then `yarn start`. It never migrates and never runs
   `yarn initialize`: an empty or wrong `DATABASE_URL` fails the start instead of setting up a new, empty database.
4. **Health check** `/api/healthz` (probes PostgreSQL and, with `CACHE_STRATEGY=redis`, Redis) must answer 2xx within
   60 s, or Railway keeps the previous release.

The **worker** service (`sh ./scripts/railway-worker.sh`) runs the boot check and then `yarn mercato queue worker
--all`; it never migrates. Deploy it after the app service, from the same commit.

**Uploaded files and the club export on Railway (#1381).** Railway gives each service its own disk: the app and the
worker share no volume (a Railway volume attaches to one service), and no S3 storage driver is installed. A file one
service stores in the attachments partitions is therefore invisible to the other. The club administrator's export
(`club_core-club-export`, #676) copes with that: the app's start script keeps the platform's auto-spawned queue
workers on, every process reads the partition's storage marker (`privateAttachments/club-exports/storage-id`), and a
worker whose marker differs from the app's hands the export back to the queue until the app's own worker takes it
(worker log `Club export handed on`; after 20 hand-ons the job fails with `club_core.export.storage_not_shared`). The
archive then sits on the app container's disk, which a redeploy empties: the banner then says the last export cannot
be read and the administrator exports again. An export still queued when the app is redeployed names the old disk's marker, which no process has any more: it fails after about 40 s with `club_core.export.storage_not_shared` ("The last export failed"), and the administrator starts it again. Keep the app's auto-spawned workers on (never set `AUTO_SPAWN_WORKERS=false`
on the app service) and run one app replica while exports are expected; a host of our own (`deploy/vps/compose.yml`)
mounts one `attachments` volume into app and worker and has none of these limits.

Before a change to the `Dockerfile`, the start scripts or the server packages reaches staging, the CI job
`image-smoke` runs `scripts/image-smoke.sh`: it builds the `runner` stage and runs steps 2–4 above, `yarn initialize`
and the worker against throwaway PostgreSQL and Redis containers, with the start scripts' default
`CACHE_STRATEGY=redis`. Run it locally the same way (`scripts/image-smoke.sh`; Docker and Node needed) (#727).

- **staging**: every commit on `main` deploys automatically; turn on Railway's "Wait for CI" so a red `main` never
  deploys.
- **production**: only a commit with a release tag, inside the release window, following the
  [checklist](#production-release-checklist). A maintainer opens the production environment in Railway, deploys the
  tagged commit to the app service, waits for it to turn healthy, then deploys the same commit to the worker.

### Role ACL sync

The platform's `yarn mercato auth sync-role-acls` adds every module's default role features (`setup.ts`
`defaultRoleFeatures`) to the roles of **every tenant**, and each club is a tenant (DD-M01 of the many clubs spec), so
with many clubs it costs tens of thousands of queries per deploy. The pre-deploy step therefore runs
`yarn mercato foundation sync-role-acls-if-changed` (DD-M11, #673):

- It hashes the merged role-feature defaults of every enabled module and the installed `@open-mercato/core` version
  (a platform upgrade may change the sync itself) and compares the hash with the one stored after the last successful
  sync (module config `foundation` / `role_acl_defaults_hash`, instance scope).
- Equal: no sync; it prints `{"status":"skipped","reason":"unchanged",…}`.
- Different, or nothing stored yet: it runs `auth sync-role-acls` once over every tenant (one `Synced role ACLs for
  tenant …` line per club), stores the new hash and prints `{"status":"synced","reason":"changed"|"first-run",…}`. A
  failed sync stores nothing and fails the deploy, so the next deploy syncs again.
- `--force` always syncs. Use it when role ACLs must be re-applied although no default changed, for example after a
  restore of the database or a by-hand change to a role's ACL:
  open a shell on the app service (`railway ssh` or the service's shell in Railway) and run
  `yarn mercato foundation sync-role-acls-if-changed --force`.
- The sync only **adds** features; it never removes one a release dropped (`auth/AGENTS.md`).

### Encryption map sync

The platform copies the modules' encryption maps (`encryption.ts`) to a tenant only when the tenant is created, so a
map a module adds or extends later never reached the clubs that existed already, and they wrote the new columns in
plain text (#1433). The pre-deploy step therefore runs `yarn mercato foundation encryption-keys sync-maps --all
--reencrypt` after the migrations: per tenant, in one transaction, it adds the declared maps and fields the tenant lacks
and encrypts every plain value a declared field holds; it never removes a map or a field. `--reencrypt` (since #1523)
covers the values written before a map was completed by something other than the sync: the platform's
`entities seed-encryption`, or its map seeding of a new organization, adds fields without encrypting what they hold, so
a sync that encrypted only the fields it added itself left them in plain text (on staging, 2026-12-12: 4 rentals and a
season series of one club). The read is narrowed in SQL to values that are no ciphertext, so the run stays cheap. A second run finds nothing (`unchanged` counts
every tenant). `attention` (exit 1, the deploy fails and the previous release keeps serving) names each tenant it could
not finish (`incomplete`, with the reason): deploy again; that tenant kept nothing of the run, so the next run starts it
afresh. Details and options: [`key-store.md`](key-store.md) (*Commands*). A new
`encryption.ts` therefore needs no backfill migration (`buildEncryptionMapBackfillSql`) of its own.

### Club access state sync

Last, on an instance with the pilot register (`VEREINO_OPERATOR_TENANT_ID` set), the pre-deploy step runs
`yarn mercato pilot_register access-state sync` (#1580; club access state spec DD-AS07): it writes every counted
club's access state from its register row, so the banner and the club settings' access section never wait for the next
daily run. It is idempotent: an unchanged state writes nothing, and a notice already sent (its dispatch key and the
register's sent stamps) is never sent again. Unlike the steps above, a failure does not fail the deploy: the migrations
are in, the log shows `[predeploy] club access state sync failed`, and the next `pilot_register:daily` run repairs each
club (or run the command by hand, see [`clubs.md`](clubs.md)). Without `VEREINO_OPERATOR_*` the step is skipped.

### First deploy of a new environment (one time)

The start and pre-deploy commands never initialise a database. On a new, empty database:

1. Deploy once; the pre-deploy command creates the schema through the migrations.
2. Prepare the maintainers' accounts. `yarn initialize` is the platform's `mercato init`: without the variables below
   it creates the super-administrator `superadmin` at the platform's demo domain `acme.com`; since Open Mercato 0.10
   (#498) a production `yarn initialize` refuses to run without a unique `OM_INIT_SUPERADMIN_PASSWORD` that meets the
   password policy (it rejects placeholders such as `secret` and ignores the bypass flags), and it always creates two more accounts, `admin` and `employee` at the same
   demo domain (#747, ASVS V6.3.2;
   checked on a throwaway database 2026-11-25). On the app service set, as sealed variables:
   - `OM_INIT_SUPERADMIN_EMAIL`: the address of the maintainer who signs in as super-administrator (a mailbox the
     maintainers control; never an `@acme.com` or a made-up address);
   - `OM_INIT_SUPERADMIN_PASSWORD`: a generated password (`openssl rand -base64 24`), stored in the team password
     manager first;
   - `OM_INIT_ADMIN_EMAIL` and `OM_INIT_EMPLOYEE_EMAIL`: two more addresses of the maintainers' own mailbox (for
     example plus-addresses of it), so that the two extra accounts never carry an `@acme.com` address.

   Leave `OM_INIT_ADMIN_PASSWORD` and `OM_INIT_EMPLOYEE_PASSWORD` unset: with `NODE_ENV=production` the platform gives
   the two extra accounts random passwords.
3. From a Railway shell on the app service (`railway ssh` or the service's shell), run `yarn initialize --no-examples`
   once. It refuses to run on a database that already has users. It prints the three accounts with their passwords
   in a closing box: copy nothing from it, and clear the terminal afterwards. Never pass `--password=` on the command
   line instead of the variable (it lands in the shell history).
4. Remove the four `OM_INIT_*` variables. Sign in as the super-administrator, open **Settings → Users** and delete the
   two extra accounts of step 2; then run the [default account check](#default-account-check).
5. Create each club, starting with the demo club, with `yarn mercato club_core create-club` ([`clubs.md`](clubs.md));
   it runs the per-club setup below itself.
6. On `production`: run the [lock-down checklist](#lock-down-production) and record the pass before the first real
   club data is entered.

### Default account check

Run it on every environment after its first deploy, and on staging and production once for the environments that were
initialised before #747. From a Railway shell on the app service:

```bash
yarn mercato auth list-users | grep -iE '@acme\.com|^[^|]*\| *(admin|employee)@'
```

The command lists every user with its e-mail (decrypted; it needs the environment's
`TENANT_DATA_ENCRYPTION_FALLBACK_KEY`, which the app service has); the filter prints only the platform's default
accounts. It
must print nothing. For each line it prints: delete the account in **Settings → Users** when nobody uses it; otherwise
set a generated password at once (`yarn mercato auth set-password --email <e-mail> --password "$(openssl rand -base64
24)"`; the command echoes its arguments, password included, so clear the terminal and keep nothing; the owner then
sets a password of their own through the sign-in page's password reset) and move the owner to a personal account. Record the result, without e-mails of real people, in the run log of
the deploy or the lock-down pass.

### Password policy

The platform checks a new password against four variables (`OM_PASSWORD_*`, table above) on the server: the user
create and edit, profile and password-reset API routes and `mercato auth set-password`. Production and staging use
the policy of ASVS 5.0 level 2 (V6.2.1, V6.2.5): **at least 12 characters, no character-class rules**. Set the four variables on the app and the worker of each environment.

On top of them the Vereino password check (#779, `.ai/specs/implemented/2026-11-26-vereino-password-check.md`) refuses, on every
API path that sets a password (user create and edit, profile, the reset and invitation link):

- more than 64 characters or 72 bytes (bcrypt reads no further), and a space at the start or the end;
- the about 100 000 most common passwords, from breach data (a list built into the app; nothing is sent out);
- passwords made of context words — `vereino`, `mercato`, the club's name and slug, the user's address and name.

The root layout hands the same variables to the platform's browser forms, so they state and check what the server
does. No extra variable; the check needs no configuration. `mercato auth set-password` (shell) is not checked.

### Staff second factor

Club administrators, treasurers and the platform super-admin sign in with Google or with the password and a six-digit
code e-mailed to the account's address (`.ai/specs/implemented/2026-11-26-vereino-staff-second-factor.md`, #736).
Since phase 2 (#841) one who connected Google must sign in with it: the password answers 403
`second_factor_use_google`. While Google sign-in is not configured (`VEREINO_OAUTH_GOOGLE_*` unset) nobody can, so
the e-mail code stays their way in. It holds only while these are true:

- **Transactional e-mail works.** The code is the fallback's only channel; while the provider is down the sign-in of
  staff without Google answers 503 and the logs show `foundation.second_factor.unavailable` (fail closed). The
  operator's own sign-in needs a working mailbox too.
- **`OM_AUTOLOGIN_*` stays unset** (variables above): autologin issues a session without any factor.
- **The smoke account holds no staff role**: a club administrator or treasurer gets a code instead of a session, so
  the `no-store` check could not sign in.

The release that ships phase 1 (and any environment set up before it) runs, in this order:

1. `yarn mercato foundation sync-role-acls-if-changed` (the [role ACL sync](#role-acl-sync), part of every deploy):
   the club administrator and treasurer roles of existing clubs get `foundation.second_factor.required` and the
   administrator `foundation.second_factor.reset`. Until it ran, existing clubs are not challenged.
2. For each club: `yarn mercato foundation second-factor end-sessions --tenant <tenantId> --org <organizationId>`. It
   ends the sessions of every user holding the requirement, so a session issued before the release cannot outlive it
   (Q-2F05); it prints the counts and a repeat finds nothing. The platform super-admin's tenant is one of these runs.

**A lost factor.** A club administrator resets another staff member on the person record (Account → Sign-in
methods → Reset second factor) after verifying them, for example by calling back the number on the record. For the
last administrator of a club, or the super-admin, the operator verifies the person by their own procedure and runs:

```bash
yarn mercato foundation second-factor reset --tenant <tenantId> --org <organizationId> \
  --email <the person's e-mail> --note "<how the person was verified>"
```

It removes the person's sign-in identities and ends all their sessions; the note goes to the command log. Record the
reset, without the person's e-mail, in the run log of the support case.

### Session lifetime

ENG-Q-12 (answered 2026-11-26, #737; engineering standards S8.5). A **staff account** — any role besides member and
payer, the platform's `superadmin`, `admin` and `employee` included — is signed out after `VEREINO_STAFF_IDLE_MINUTES`
(30 in staging and production) without input, and never later than 8 hours after sign-in; "remember me" changes nothing
for it. The server enforces it on the session row: the sign-in sets its expiry to the idle timeout and the app shell's
activity report (`POST /api/foundation/session/activity`, at most once a minute while the user types or clicks) moves
it forward. A script or API client that signs in as staff therefore needs a fresh sign-in after the idle timeout. A
**member** keeps the platform lifetime: 8 hours, or `REMEMBER_ME_DAYS` (7 in staging and production) with "remember
me". An own login e-mail change needs the current password (the backend profile page asks for it). Staff sessions
opened before the deploy keep their old expiry until their first activity report narrows it.

## After every deploy

1. Run the smoke check against the environment:

   ```bash
   node scripts/smoke.mjs https://<environment-host>
   ```

   It reports each check (`health`, `sign-in page`, `security headers`, `no-store`) and exits 0, or 1 naming the failed
   checks. `security headers` requires the S8.4 set — CSP (without `'unsafe-eval'`), `Referrer-Policy`,
   `X-Content-Type-Options`, `X-Frame-Options`, `Permissions-Policy` and `Strict-Transport-Security`. The `no-store` check signs in with a dedicated smoke account given in `VEREINO_SMOKE_EMAIL` and
   `VEREINO_SMOKE_PASSWORD` (a user without club data; never a real person's account) and is skipped without them.
2. Run the per-club setup steps below when the release notes name one.

### Per-club jobs: one sweep per job type

Every club runs the same scheduled jobs in its own time zone. Since #629 (many-clubs spec phase 1, DD-M04) they run
on **one sweep schedule per job type**, whatever the number of clubs: the sweep wakes every 5 minutes, finds the
clubs whose run is due in `foundation_club_jobs` and enqueues one job per club on the module's own queue. A daily job
runs at its local time plus a stable offset of 0–20 minutes per club (the clubs do not all start at once); an interval
job keeps a stable slot inside its interval. A club's time-zone change moves its daily jobs at once. A failed run of
one club is logged (`"Club job run failed; retried later"`), stored as an error code and retried after 15 minutes;
the other clubs are not affected.

| Module | Job type | When (club's local time) |
|---|---|---|
| `foundation` | `foundation:dispatch-sweep` | every 2 minutes, one system-wide sweep over the clubs with queued e-mail (not per club) |
| `people` | `people:life-cycle`, `people:sync-role-expiry`, `people:retention-sweep`, `people:purge-import-rows` | 01:30, 02:00, 03:00, 04:00 |
| `activities` | `activities:generate-occurrences`, `activities:absence-notices-daily`, `activities:send-declaration-reminders` | 03:00, 08:00, 18:00 |
| `activities` | `activities:expire-guardian-confirmations`, `activities:warn-unassigned-sessions`, `activities:purge-declaration-links` | every 15 minutes, 15 minutes, daily |
| `facilities` | `facilities:maintenance-reminders` | 06:00 |
| `facilities` | `facilities:rental-lifecycle`, `facilities:expire-requests`, `facilities:purge-rental-links` | every 15 minutes, 15 minutes, daily |
| `payments` | `payments:verify-invariants`, `payments:generate-charges`, `payments:overdue-reminders`, `payments:cash-handover-reminders` | 03:00, 06:00, 09:00, 09:00 |
| `payments` | `payments:reconcile-checkouts`, `payments:close-order-campaigns`, `payments:purge-order-links` | every 15 minutes, 15 minutes, daily |

A club's setup (`seedDefaults`, or the idempotent `yarn mercato <module> set-up-club --tenant <id> --org <id>` of
`activities`, `payments` and `facilities`, and `people bootstrap-admin`) creates its job state; it prints a
`schedules` entry per job, which must be `true`. A club created before a job existed gets it the same way: after the
release with #1421 run `yarn mercato activities set-up-club --tenant <id> --org <id>` for every club, so it gets
`activities:absence-notices-daily` (`absenceNoticesDaily: true`). `people:life-cycle` is set up for an existing club only by
`yarn mercato people life-cycle --register-schedule` after the confirmed dry run. The same holds for the former
participants' retention sweep (club spec REQ-041; #471): its first real run anonymises everyone who left the club
`former_participant_retention_months` ago or earlier (default 12), so run
`yarn mercato people retention-sweep --tenant <id> --org <id> --dry-run` first and, when the club confirms the counts,
`yarn mercato people retention-sweep --tenant <id> --org <id> --register-schedule` (it prints
`scheduleRegistered: true`).

**Moving an instance onto the sweeps (once, after the release with #629; Ask First on staging and production).**
Until then each job type runs per club on its old schedules. Per job type, or for all of them:

```bash
yarn mercato foundation retire-club-schedules --dry-run            # counts only
yarn mercato foundation retire-club-schedules --job payments:generate-charges
yarn mercato foundation retire-club-schedules                       # every job type
yarn mercato foundation club-jobs status                            # sweep: true, perClubSchedules: 0, failing: 0
```

The command creates the job state of every club that has the old schedule, registers the job type's sweep and then
removes the per-club schedules; it is idempotent. Afterwards `scheduled_jobs` holds 20 system-scope rows and none per
club, and a club set up later gets no per-club schedule. Rollback per job type (it re-registers the per-club schedule
for every club with job state and removes the sweep):

```bash
yarn mercato foundation restore-club-schedules --job payments:generate-charges
```

**Operator tools.** `yarn mercato foundation club-jobs status [--job <key>]` prints per job type whether its sweep
runs, the per-club schedules left and the clubs, due, leased and failing counts. `yarn mercato foundation club-jobs
sweep [--job <key>]` runs one sweep now. One club's job still runs by hand without the sweep, as before, for example
`yarn mercato payments run-job --job generate-charges --tenant <id> --org <id>`.

## Lock down production

The Railway settings that keep the production environment closed (E25-S01, #735; epic #734). Railway encrypts data at
rest and in transit, but on Pro every member of the workspace reaches every project and environment in it, project and
workspace tokens bypass two-factor sign-in, and the workspace audit log is kept 30 days (D-039). This list closes what
the application cannot.

**When.** The owner runs the whole list once on the production environment **before the first real club data**, and
again after every change of the Railway plan, of the workspace members or roles, or of the services of the project
(a service added, removed or renamed, a database template replaced). Each pass is recorded in a run log
(`.ai/runs/YYYY-MM-DD-production-lock-down.md`), item by item, **without values**: names of variables, services and
tokens only, never a secret, a URL with a password or a token. The first pass is recorded in
`.ai/runs/2026-11-25-issue-735-production-lock-down.md`.

Out of scope here (settled elsewhere): signing Railway's DPA, volume backups and PITR, and two-factor enforcement for
the workspace (D-039, `docs/compliance/processors.md` P-1).

### Lock-down checklist

| # | Item | How to check and fix | Source (read 2026-11-25) |
|---|---|---|---|
| L-1 | **No public TCP proxy** on PostgreSQL or Redis in `production` | Each database service → *Settings* → *Networking*: no *Public Access* / *TCP Proxy* entry; delete one if present. Railway databases are private unless public access is added, which creates the proxy and its `DATABASE_PUBLIC_URL` | [PostgreSQL](https://docs.railway.com/guides/postgresql), [TCP proxy](https://docs.railway.com/networking/tcp-proxy) |
| L-2 | The app, the worker and the backup job reach the databases **only over `*.railway.internal`** | Their `DATABASE_URL` and `REDIS_URL` are references to the database service's private variables (`${{Postgres.DATABASE_URL}}`, `${{Redis.REDIS_URL}}`), never `DATABASE_PUBLIC_URL` or a proxy host; the resolved host ends in `.railway.internal` (check the service's *Variables* tab, never copy the value out). Each environment has its own isolated private network over WireGuard | [Private networking](https://docs.railway.com/reference/private-networking) |
| L-3 | Every production **secret is a sealed variable** | `JWT_SECRET`, `AUTH_SECRET`, `TENANT_DATA_ENCRYPTION_FALLBACK_KEY`, `LOOKUP_HASH_PEPPER`, `VAULT_TOKEN` and the Vault service's `VAULT_UNSEAL_KEY_1` / `VAULT_UNSEAL_KEY_2` ([`key-store.md`](key-store.md)), `RESEND_API_KEY`, `VEREINO_LICENCE_KEYS`, the `BACKUP_S3_*` keys, the backup job's `BACKUP_VAULT_TOKEN` ([`backups.md`](backups.md#key-store-snapshot); `BACKUP_VAULT_ADDR` is a plain variable) and any provider key added later: *Seal* in the variable's menu. A sealed value is given to builds and deployments but never shown in the UI or returned by the API or `railway variables` / `railway run`, and it cannot be unsealed. Keep a copy of `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` (it must never change) and of the licence keys in the team password manager before sealing | [Sealed variables](https://docs.railway.com/guides/variables) |
| L-4 | **No secret shared with staging** | Every production secret has its own value, generated for production (`openssl rand -hex 32` for the signing secrets); no project-level shared variable (`${{shared.…}}`) holds a secret; staging never references a production service | [Variables](https://docs.railway.com/guides/variables) |
| L-5 | **PR environments are off** for the project that holds production | *Project Settings* → *Environments*: PR environments disabled. A PR environment would deploy unreviewed code into the project that holds club data | [Environments](https://docs.railway.com/guides/environments) |
| L-6 | **Token inventory**: production holds only the tokens the maintainers need | Project tokens (*Project Settings* → *Tokens*; one environment each) and workspace tokens (account settings → *Tokens*; the whole workspace) keep working without two-factor sign-in. List every token that can reach production in the [token inventory](#token-inventory) with its owner and purpose; revoke every token that is not on it | [Public API](https://docs.railway.com/reference/public-api), [Two-factor enforcement](https://docs.railway.com/access/two-factor-enforcement) |
| L-7 | **CI and the build agents hold no Railway token for production** | No Railway token in the GitHub repository's or organisation's Actions secrets, in a GitHub environment, or on the machines of the build agents (Cezar runs, sandboxes). Staging deploys from GitHub through Railway's own integration, not through a token; the backup job runs inside Railway ([`backups.md`](backups.md)) | — (repository rule) |
| L-8 | **Workspace members** | The workspace's member list and roles match the people the owner decided may reach production (D-039: every role reaches every project of the workspace). When a member leaves, revoke the tokens they own the same day (L-6) | [Workspaces and roles](https://docs.railway.com/projects/workspaces) |
| L-9 | **Audit log export** is in place | The [monthly export](#audit-log-export) ran within the last 30 days | [Audit logs](https://docs.railway.com/enterprise/audit-logs) |

Database access for a maintainer (a restore, a one-off query) goes through a shell inside the environment (`railway
ssh` on the app service), not through a proxy. If a restore really needs a public proxy, add it, use it and delete it
in the same session, and write both times in the incident note.

### Token inventory

Kept in the team password manager next to the tokens themselves, never in this repository. One row per token that can
reach production:

| Token name (as shown in Railway) | Type (project / workspace / account) | Reaches | Owner | Purpose | Created | Next review |
|---|---|---|---|---|---|---|

Rules: a project token is preferred over a workspace token because it reaches one environment only; a token has one
owner and one purpose; a token whose owner leaves, or whose purpose is gone, is revoked the same day; the inventory is
reviewed at every lock-down pass. An account token reaches every workspace of the account and is never created for
production work.

### Audit log export

Railway keeps the workspace audit log 30 days on Pro (48 hours on Hobby, 18 months on Enterprise), so an
investigation that reaches further back needs an exported copy. An Admin of the workspace exports it **once a month,
within 30 days of the previous export**, and at once when an incident starts ([`incident.md`](incident.md)).

Export through Railway's GraphQL API (`https://backboard.railway.com/graphql/v2`, query `auditLogs`), with a token
held only for the export (listed in the [token inventory](#token-inventory)) given through an environment variable,
never on the command line or in a file in the repository:

```bash
curl -s https://backboard.railway.com/graphql/v2 \
  -H "Authorization: Bearer $RAILWAY_AUDIT_TOKEN" -H 'Content-Type: application/json' \
  -d '{"query":"query($w:String!,$after:String){auditLogs(workspaceId:$w,after:$after){edges{node{id eventType createdAt projectId environmentId payload context}}pageInfo{endCursor hasNextPage}}}","variables":{"w":"<workspace id>","after":null}}' \
  > audit-YYYY-MM.page-1.json
```

Repeat with `"after"` set to the previous page's `pageInfo.endCursor` while `hasNextPage` is true. Railway's page
documents the query and its fields but not its pagination arguments: on the first export confirm the argument names
against the API schema and correct this command here if they differ.

The events identify the workspace members who acted (the `payload` and `context` fields), so the pages are personal data
of the maintainers: they go to the maintainers' storage (the team password manager or the private incident folder), are kept
12 months, and never enter this repository, an issue, a log or a transcript. The run log of the export records the
month, the number of events and where the file was stored, nothing else.

## Enterprise licence keys

Vereino Enterprise features are switched on per tenant by a licence key (`.ai/specs/2026-11-23-vereino-enterprise-package.md`,
DD-E04, DD-E05, DD-E07; #649). A key is `vereino-lic.v1.<payload>.<signature>`, signed offline by the owner with
Ed25519 for one instance, one tenant, a list of features and an expiry; the app verifies it offline against the public
keys compiled into `foundation/lib/licence-public-keys.ts`. No key, no variable and no Enterprise package: every
Enterprise feature is off and the core works exactly as before.

Trusted signing keys: kid `2026-1` (Ed25519, SHA-256 fingerprint of the DER SPKI `edf53837e141c6e9`), created by the
owner on 2026-12-12; its private half stays offline with the owner only and never enters a repository, CI, a server or
a variable. A key whose payload names another `kid` is rejected as `unknown_kid`. Rotation: the new `kid` ships in a
release before the first key signed with it is issued, and the old `kid` stays until its last key expires.

1. Set `VEREINO_INSTANCE_ID` once per environment (for example `cloud-eu-1`, `staging-1`); a key signed for another
   instance id is rejected as `wrong_instance`. Never reuse an instance id for another deployment.
2. Add the key to `VEREINO_LICENCE_KEYS` as a **sealed** Railway variable (newline- or comma-separated with the keys
   already there), or to the file named by `VEREINO_LICENCE_KEYS_FILE`, on the app and the worker. Keys name customers:
   never paste one into an issue, a pull request, a log or a run log; refer to a key by its `lid`.
3. Restart (a redeploy does it). Keys are read once at boot; the app logs
   `[foundation] licence keys: <n> valid of <m> installed; rejected: <lid> (<reason>)` — never the key.
4. Check from a shell on the app service (`railway ssh` or the service's shell): `yarn mercato foundation licence-status` prints one JSON line: the instance id,
   per valid key its `lid`, tenant, features with their state (`on`, `read_only`) and the expiry, and the rejected keys
   by `lid` (or position) and reason (`unknown_kid`, `bad_signature`, `malformed`, `invalid_payload`, `wrong_prefix`,
   `wrong_instance`). Without keys it prints `"message":"no licence keys installed"`.

Expiry: a feature stays `on` until `expiresAt` plus the key's grace period (14 days), with a renewal notice from
`expiresAt`; after that it is `read_only` — the club still reads and exports its data, writes answer 409
`enterprise_feature_read_only`. **Keep an expired key installed**: removing the last key of a tenant turns its features
`off` (404 `enterprise_feature_disabled`), so remove it only after the customer's export or termination. A renewal is a
new key added next to the old one; the key whose grace period ends last wins.

### Building an Enterprise image

The image ships Enterprise modules only when it is built with the private package (spec DD-E12, #713, #1056). No secret
ever enters the Docker build: Railway builds the same Dockerfile and accepts no `RUN --mount` but `type=cache`
(`dockerfile invalid: … other mount types are not supported`, 2026-12-03), and a token inside a build would risk the
image history, cache and provenance. The build takes two inputs:

- the build argument `ENTERPRISE_REF`: the **full 40-character commit SHA** of `wladku/vereino-enterprise` that was
  fetched (a tag or branch name is refused, so a moved tag cannot change what an image contains);
- the named build context `enterprise-source`: a folder holding `enterprise/` with that commit's files and no `.git`. It
  replaces the empty `enterprise-source` stage of the Dockerfile. The read-only token for that one repository is used
  only to fetch it, on the machine that builds, never inside Docker.

The builder refuses a build where the two disagree (`ENTERPRISE_REF is set but no Enterprise sources reached the build`,
or sources without `ENTERPRISE_REF`).

```bash
# outside Docker; ENTERPRISE_TOKEN only in this shell
SHA=<commit sha>; CTX="$(mktemp -d)"; git init -q "$CTX/enterprise"
# The header reaches git through its environment, never an argument: `ps` shows every user a command line.
GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader \
  GIT_CONFIG_VALUE_0="Authorization: Basic $(printf 'x-access-token:%s' "$ENTERPRISE_TOKEN" | base64 | tr -d '\n')" \
  git -C "$CTX/enterprise" fetch -q --depth 1 https://github.com/wladku/vereino-enterprise.git "$SHA"
git -C "$CTX/enterprise" -c advice.detachedHead=false checkout -q FETCH_HEAD
test "$(git -C "$CTX/enterprise" rev-parse HEAD)" = "$SHA" && rm -rf "$CTX/enterprise/.git"
docker buildx build --target runner --build-arg ENTERPRISE_REF="$SHA" --build-context enterprise-source="$CTX" .
```

In GitHub Actions (`.github/workflows/enterprise-staging-image.yml`, next section), `actions/checkout` fetches the private repository (`repository: wladku/vereino-enterprise`, `ref:` the
SHA, `token: ${{ secrets.ENTERPRISE_TOKEN }}`, `persist-credentials: false`, a `path:` under the workspace that
`.dockerignore` excludes), a step removes its `.git`, and `docker/build-push-action` gets `build-args: ENTERPRISE_REF=<sha>`
and `build-contexts: enterprise-source=<the parent folder>`. Railway never builds an overlay image. Never put the token
into an `ARG` or a `RUN --mount`: `yarn dockerfiles:check` fails on both.

The builder copies the package sources from that context, runs `scripts/enterprise-overlay.mjs` (which fails when the package would change a third-party
resolution in `yarn.lock`) and sets `NEXT_PUBLIC_VEREINO_ENTERPRISE=true` for the build and in the image. Without
`ENTERPRISE_REF` the image is the public one. The server refuses to start when the switch, the installed package and the
generated module registry disagree (`Refusing to start: NEXT_PUBLIC_VEREINO_ENTERPRISE is set but @vereino/enterprise is
not installed`, and the other way round). Build the app and the worker from the same variables.

Staging and production never trust the committed test key pair (`packages/app/.ai/qa/fixtures/licence-test-key-pair.json`,
kid `test-…`): a test-signed key shows as `unknown_kid` there. That is the exit check of phase 1a.

### Enterprise image for Railway staging

Railway builds only the public image, so staging clubs get Enterprise features (grants, skill assessment and the
other licensed modules) from an overlay image that GitHub Actions builds (#1520):
`.github/workflows/enterprise-staging-image.yml` builds the `runner` stage exactly as *Building an Enterprise image*
describes and pushes it to the **private** GHCR package `ghcr.io/wladku/vereino-enterprise-app` with two tags:
`<public commit sha>-<first 12 characters of the vereino-enterprise sha>` (immutable) and `staging` (moved to the newest
build). The app and the worker run the same image, so they always have the same variables.

- **When it runs:** by hand (*Actions → Enterprise staging image → Run workflow*, on `main` only; input `enterprise_sha`
  = a full 40-character commit SHA of `wladku/vereino-enterprise`, empty = its `main` HEAD), and after every successful
  `CI` on a push to `main` while the repository variable `ENTERPRISE_STAGING_IMAGE_ENABLED` is `true`. Never on a pull
  request. Without the secret `ENTERPRISE_TOKEN` it fails in its first step with a message naming the secret.
- **What stays private:** this repository is public, and so are its run logs and artifacts. The token reaches only the
  SHA lookup and `actions/checkout`; the Docker build runs quiet (`BUILDKIT_PROGRESS=quiet`), uploads no build record or
  summary, and has no provenance or SBOM; no Actions cache is written. A failed build therefore shows only the error of
  the failing step: reproduce it with the commands of *Building an Enterprise image*.
- **A module registered here before vereino-enterprise has it:** `packages/app/src/modules.ts` can register an
  Enterprise module before vereino-enterprise's `main` has it (the public CI generates against the fixture package).
  Every overlay build runs `scripts/enterprise-switch.mjs` before `yarn generate`, and it fails naming the missing module.
  This workflow alone passes the build argument `ENTERPRISE_SKIP_MISSING_MODULES=true`: the staging image is then built
  without that module, and the step *Enterprise modules this commit lacks* names it in an annotation on the run. The
  module appears in the next image after its vereino-enterprise PR merges (#1729).
- **Visibility check:** before the build and after the push the workflow reads the package's visibility through the API
  and fails loudly unless it is `private`; `staging` moves only after that check passes. The first run creates the
  package: the owner checks it at once (*Package settings* → visibility **Private**, *Manage Actions access* →
  `wladku/Vereino` with role **Write**). If a run ever reports another visibility, set it to Private and delete the
  package's versions before anything else.

Owner steps (settings in [`github-settings.md`](github-settings.md) section 10a first):

1. **A read-only token for Railway:** a classic personal access token of a maintainer with only **`read:packages`**
   (GHCR accepts no fine-grained token), named `vereino-railway-staging-ghcr`. It goes only into Railway's registry
   credentials of step 2.
2. **Switch the source:** on the Railway staging `app` and `worker` services, *Settings → Source* → *Docker Image*
   `ghcr.io/wladku/vereino-enterprise-app:staging`, with the registry credentials (user = the token's owner, password =
   the token). Keep every other setting of [Railway service settings](#railway-service-settings): the pre-deploy, start
   command, health check and restart policy are service settings and still apply; the Dockerfile path no longer does.
   Railway does not pull a moved tag by itself: after a new image, deploy both services (*Deploy*, or
   `serviceInstanceDeployV2`; not `railway service redeploy`, which repeats the old image). No Railway build variable
   reaches this image (as for the VPS image), so nothing build-time is set on Railway for it.
3. **Switch Enterprise on:** set `NEXT_PUBLIC_VEREINO_ENTERPRISE=true` on both services (the image already carries it;
   the variable keeps the switch visible), `VEREINO_INSTANCE_ID` (for example `staging-1`) and the sealed
   `VEREINO_LICENCE_KEYS` signed for that instance (*Enterprise licence keys* above).
4. **Check:** `yarn mercato foundation licence-status` from the app service's shell lists the keys as valid with their
   features `on`; open a staging club with a key and use one licensed feature.
5. **Rollback:** switch the source of both services back to this repository, branch `main` (Dockerfile path
   `Dockerfile`), and deploy. Unset `NEXT_PUBLIC_VEREINO_ENTERPRISE` at the same time, or the public image refuses to
   start; the licence keys may stay (without the package every Enterprise feature is off).

## Club addresses

With `VEREINO_CLUB_DOMAIN` set (many clubs spec phase 3, DD-M02; #631), every club is reached at
`https://<public slug>.<club domain>`, from the public slug in its settings:

- **Before setting it:** a wildcard DNS record `*.<club domain>` (and the bare domain) points at the app service, with
  a certificate for both (owner action, D12; on Railway a wildcard custom domain plus the delegated `_acme-challenge`
  record). Keep `APP_URL` on its own host (for example `app.<club domain>`); it stays the instance's address.
- **What changes:** `/` on a club's address opens that club (its public page while published, else its sign-in page);
  its sign-in page signs in to that club only; `/p/<slug>` pages opened anywhere else move to the club's address, so
  printed links and QR codes keep working; links in Vereino e-mails point at the recipient's club address and the
  sender's display name is "<club> via Vereino" in front of `NOTIFICATIONS_EMAIL_FROM`'s address (kept by the local
  patch of the Resend adapter since Open Mercato 0.11.0, [`email.md`](email.md) step 3; #1930, #1932). The bare domain and
  `APP_URL`'s host show a neutral landing page and the maintainers' sign-in; any other host answers 404. A session of
  one club opened on another club's address is sent back to its own club's address.
- **Still on `APP_URL` (owner's decision of 2026-11-23 on #631, option (c)):** the platform's password reset (`/reset`
  on a club's address moves to `APP_URL`), the platform's own notification e-mails and the account invitations, which
  link to the reset page. A later decision moves them (an upstream change or an override).
- **Check after setting it:** open `https://<slug>.<club domain>/` of two clubs, the bare domain and an unknown label
  (404); send a test announcement and check its link and sender.
- **Rollback:** while one club exists, unset the variable. With several clubs, unsetting it strands every club but the
  one in `VEREINO_HOME_CLUB_SLUG` and breaks e-mailed links; fix forward instead.

## Rollback

Roll back to the previous release when the smoke check or the health check fails after a deploy, or when a defect
reaches production. A rollback, like a deploy, changes every club at once. Decide within 30 minutes of the defect being
seen during the window; outside it, follow the severity levels of [`incident.md`](incident.md).

When the defect sits behind a club setting, switch that setting off for the affected clubs first: it needs no deploy
and leaves the other clubs alone. Roll back only when that is not enough:

1. In Railway, open the app service's **Deployments**, pick the last good deployment and choose **Redeploy** (or
   **Rollback**); do the same for the worker. The old image starts without migrating.
2. Breaking schema changes use expand/contract across two releases (S5.4), so the previous release keeps working on the
   migrated schema. When a
   release's migration itself is the defect, do not revert it by hand; fix forward with a new migration in a new
   release, or restore the database (E18-S03 runbook) when data was damaged.
3. Run the smoke check against the environment again and record the rollback, its reason and the release tags in the
   incident or release notes.
4. Tell the club administrators, in Polish and English, that the release was withdrawn and what they may have seen;
   the withdrawn release's expand steps stay in the database, and their contract steps wait until a fixed release has
   served production for at least a week.

## Checks of this runbook

- ENG-TEST-12 (local): `yarn test:integration:vereino --filter ENG-TEST-12` starts the production build with
  `CACHE_STRATEGY=redis` and no Redis URL and expects a non-zero exit naming the variable; it also runs the smoke check
  against the runner's app. On staging: remove a required variable from the app service,
  deploy, and expect the deploy to be marked failed while the previous release keeps serving.
- ENG-TEST-13 (local, same filter): `scripts/railway-start.sh` with an empty `DATABASE_URL` fails and never initialises.
  On staging: point the app service at an empty database URL and deploy; the pre-deploy command fails.
- ENG-TEST-11 (local): `yarn test:integration:vereino --filter ENG-TEST-11` checks the headers on the production build,
  `no-store` on authenticated API responses, runs the smoke check with a throwaway smoke account and opens the admin UI
  under the CSP without a violation. On staging: `node scripts/smoke.mjs <staging-url>` with the smoke account; every
  check must pass (none skipped).
