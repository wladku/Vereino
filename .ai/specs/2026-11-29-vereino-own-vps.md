# Vereino on its own VPS

**Date**: 2026-11-29
**Status**: In progress — the owner answered Q-H01, Q-H02, Q-H03, Q-H05, Q-H07 and Q-H08 in chat with Claude Code on 2026-11-29, all as recommended; Q-H04 and Q-H06 keep the defaults Cezar applied that morning (the owner may override them). Purchases, DNS changes and production steps stay owner actions in the order the phases give.

Issue: #935. Epic: #934. Decision: `.ai/specs/research/decisions/D-047-own-vps-at-cyber-folks-instead-of-railway.md`
(on the branch `docs/d047-vps-cyberfolks` of PR #936 until it merges). It supersedes D-039 points 1, 2 and 5; D-039
points 3 (nightly encrypted off-site dump) and 4 (one Docker image, no Railway-only feature) stay and are the base of
this spec.

## TLDR

Vereino leaves Railway for two virtual servers at cyber_Folks: a small one for staging (fictional data only) and a
bigger one for production. Each runs the whole stack with **Docker Compose** — the app and the worker from today's
`Dockerfile`, PostgreSQL 17 with pgvector, Redis with append-only persistence and `noeviction`, the Vault key store of
#740 and **Caddy** as the TLS proxy. Caddy obtains a certificate for each club host on its first visit, after asking a
new internal app endpoint whether the host is a known club or the instance's own host. **CI builds the image once**,
pushes it to GHCR, deploys `main` to staging automatically and the same image to production after the owner approves.
The host is hardened (SSH keys only, only 80 and 443 open, automatic security updates, log rotation, time sync), backs
itself up nightly off site with the existing `backup-dump.mjs` (now including uploaded files), is drilled by restoring
onto a fresh VPS, and alerts on disk and memory with the thresholds of D-047 point 7. Staging moves first; the Railway
project is deleted once the VPS serves KS Victoria. The database schema does not change.

## Problem Statement

- **Cost grows with memory and does not fall with fewer clubs.** Railway staging costs about $0.72 a day (85 % memory,
  about $10 per GB a month): app about 1.24 GB, worker about 0.47 GB, PostgreSQL and Redis about 0.12 GB (D-047).
  Staging plus production plus the Pro seat is about 170–190 zł a month before any club pays.
- **Railway is the only place the deploy is described.** The deploy order (pre-deploy migrations, health check, keep
  the previous release on failure), the Redis flags, the PostgreSQL image, the private network and the backup cron are
  Railway service settings, written down in `docs/ops/deploy.md` but not runnable anywhere else. Railway no longer reads
  `railway*.toml` (seen 2026-11-27).
- **Railway did the host's work.** TLS for `*.<club domain>`, restarts, disk, log retention (30 days), volume backups,
  deployment-failed and volume webhooks (`docs/ops/monitoring.md`) all come from Railway and go with it.
- **Uploaded files are not in the off-site backup.** The platform's attachments module stores files on the local disk
  (`ATTACHMENTS_STORAGE_ROOT`, default `packages/app/storage`); the nightly job dumps only PostgreSQL. On one host the
  files live on a volume Vereino must back up itself.
- **The boot check's production rules key on Railway.** `vereino-boot-env.mjs` refuses `RATE_LIMIT_STRATEGY` other than
  `redis`, `RATE_LIMIT_ENABLED=false`, `OM_INTEGRATION_TEST` and `OM_TEST_MODE` only when `RAILWAY_ENVIRONMENT_NAME` is
  set. On a VPS none of these guards would apply.

## Overview and Success Measures

- **Primary outcome:** staging and production run on cyber_Folks VPSes with the same guarantees as on Railway (deploy
  order, health-checked release, previous release kept, nightly encrypted off-site backup, alerts), and the Railway
  project is deleted. Host cost is fixed per month (two plans, about 140–150 zł at the listed prices, D-047).
- **Leading indicators:** `vps-smoke` green in CI; a `main` commit reaches the staging VPS without a human; a restore
  onto a fresh VPS completes within the RTO target; a week of host checks without a false alert.
- **Baseline:** Railway staging since 2026-11-28; production does not exist; no host of Vereino's own.
- **Market / product reference:** small SaaS teams on one VPS typically use Docker Compose plus Caddy (automatic HTTPS,
  on-demand TLS with an `ask` endpoint — the pattern of multi-tenant hosts such as Ghost(Pro)-like and Discourse-like
  self-hosters), Kamal (37signals) or Coolify/Dokku. **Adopted:** Compose + Caddy on-demand TLS with an `ask` gate,
  images built once in CI and deployed by digest, Kamal's idea of a short overlap of two app containers behind the
  proxy. **Rejected:** Kamal itself (Ruby tool, its own proxy instead of Caddy, a new dependency for two hosts),
  Coolify/Dokku (a control plane on the production host, more attack surface than two scripts), Kubernetes/k3s
  (operational weight far beyond two hosts).

## Goals

- **REQ-H01** — One Compose project runs app, worker, PostgreSQL 17 with pgvector, Redis, Vault and Caddy on one host,
  with a memory limit per container and every piece of state on a named volume.
- **REQ-H02** — Caddy serves HTTPS for the instance host (`APP_URL`), the bare club domain and `www.`, and every
  `<slug>.<club domain>` of an existing club, with certificates obtained on first visit only after the app confirms
  the host; any other host gets no certificate (HTTPS fails at the handshake; a plain-HTTP request is redirected to
  HTTPS by Caddy and fails the same way).
- **REQ-H03** — The app's production guards (rate-limit store, limits on, no test switches, proxy-depth warning) apply
  on the VPS exactly as on Railway; `RATE_LIMIT_TRUST_PROXY_DEPTH` is measured behind Caddy.
- **REQ-H04** — CI builds each release image once and pushes it to GHCR; hosts run images by digest only.
- **REQ-H05** — Staging deploys every green `main` commit automatically; production deploys a released image only
  after the owner approves; migrations run before the new version takes traffic; `/api/healthz` decides success; a
  failed deploy leaves the previous release serving.
- **REQ-H06** — A rollback to the previous image is one command (or one approved workflow run) and does not migrate.
- **REQ-H07** — Secrets exist only on the host (and in the password managers); never in the repository, an image, a CI
  variable other than the deploy credential (and, under Q-H02 (a), an ephemeral Tailscale auth key), or a log.
- **REQ-H08** — The host is hardened: SSH with keys only, no password and no root sign-in; only 80 and 443 open to the
  internet; PostgreSQL, Redis and Vault never published; automatic security updates; Docker log rotation; time sync.
- **REQ-H09** — The nightly job runs on the host, encrypts with `age` and uploads off site (P-4): the database dump, the
  Vault snapshot and the uploaded files; a restore onto a fresh VPS is drilled and its RTO recorded.
- **REQ-H10** — Uptime (P-5) checks `/api/healthz` of both hosts; the host alerts on disk above 70 % and memory above
  75 % for a week (D-047 point 7) and on out-of-memory kills; logs are kept on the host for at most 30 days.
- **REQ-H11** — Staging moves to its VPS with KS Victoria loaded again, its `*.staging.vereino.org` records point there,
  the club and operator hosts are checked, and the Railway project is deleted.
- **REQ-H12** — The runbooks describe the VPS, not Railway, and the compliance register names cyber_Folks.

## Non-goals

- High availability, a second host, a managed database or object storage (D-047 point 7: the database moves to its own
  server at stage 3 of D-034, chosen again then).
- An edge proxy or WAF (D-043 stays: it comes on its triggers).
- Point-in-time recovery from archived WAL (Q-H04 proposes; the owner decides; not built by default).
- Configuration-management tooling (Ansible, Terraform, cloud-init templates of cyber_Folks): one idempotent
  `host-setup.sh` covers two hosts.
- Club custom domains themselves (D-036 point 4): the TLS gate is ready for them, the domain mapping is not enabled
  (`customer_accounts` is not in `src/modules.ts`).
- Moving production data: production does not exist yet.

## Proposed Solution

### Design Decisions and Alternatives

| ID | Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|---|
| DD-H01 | **Docker Compose** project `vereino` with services `caddy`, `app-blue`, `app-green`, `worker`, `postgres`, `redis`, `vault`, and the one-shot `migrate` and `backup` (profile `jobs`) | D-047 point 4; Compose is already the local tool (`docker-compose.fullapp.yml`); one file reviewable in a PR | Kamal, Coolify, k3s | see *Market reference* |
| DD-H02 | The Compose file, the Caddyfile and the host scripts live in `deploy/vps/` and are **copied into the app image** (`/app/deploy/vps`); `vereino-deploy` extracts them from the image it deploys | The stack definition always matches the image; a deploy needs no second file transfer and no checkout on the host | `git pull` on the host | a repository checkout and a Git credential on production |
| DD-H03 | **Caddy 2** (official image pinned by digest) terminates TLS with **on-demand certificates** gated by `ask` | No DNS API needed for `*.vereino.org`; custom domains unlimited (D-047 point 4) | wildcard via DNS-01 | needs a DNS API at the registrar; kept as the fallback trigger of DD-H05 |
| DD-H04 | `ask` calls a new internal route **`GET /api/club_core/tls-ask?domain=<host>`**: 200 for the instance hosts and an existing club's `<slug>.<club domain>` (and, once D-036 point 4 lands, a mapped custom domain), 404 otherwise, 429 over its limit. It answers only a request whose header `X-Vereino-Tls-Ask` equals the new optional secret `VEREINO_TLS_ASK_SECRET` (constant-time compare; unset → every request 404, fail closed); only Caddy's internal `:8081` site sets that header (`header_up`), and the public site answers 404 for the path and strips the header from client requests | Reuses `requestHost` (`club_core/lib/club-host.ts`) and the approved slug lookup `lookupClubByPublicSlug` through `clubCorePublicSite`; a positive proof of origin, because Caddy's `reverse_proxy` always adds `X-Forwarded-For`, so the absence of that header proves nothing | a static list of slugs written to Caddy | stale on every new club; a deploy per club |
| DD-H05 | Issuance limit: the route approves at most **10 new hosts per hour and 40 per rolling 7 days** per instance (distinct hosts: a host approved once in the window is approved again without counting; Redis set with expiry, through the platform's Redis connection); over it, 429 and a `vereino.ops.tls.limited` log line the host check reports | Let's Encrypt allows 50 certificates per registered domain (`vereino.org`, staging included) per 7 days; 40 leaves room for staging and renewals of lost certificates; a retry for one host never spends the budget twice | Caddy's own `interval`/`burst` | removed from `on_demand_tls` in current Caddy releases; the gate is the documented control |
| DD-H06 | Data on **named volumes** (`vereino_postgres`, `vereino_redis`, `vereino_vault`, `vereino_caddy_data`, `vereino_attachments`) under Docker's data root `/var/lib/docker/volumes/` | One place to back up and to watch for disk; survives container replacement | bind mounts under `/srv` | file ownership per image (postgres 999, vault 100, app `omuser`) becomes the host's problem |
| DD-H07 | Start scripts renamed **`scripts/vereino-start.sh`, `vereino-worker.sh`, `vereino-predeploy.sh`**; `scripts/railway-*.sh` stay as one-line wrappers until the Railway project is deleted (phase 5), then go | `BACKWARD_COMPATIBILITY.md` §7: a script path Railway calls is protected; keep the old name as an alias | keep the Railway names | misleading on a VPS |
| DD-H08 | New optional variable **`VEREINO_ENVIRONMENT`** (`staging` or `production`), set by the Compose file; the boot check's Railway-only rules apply when it **or** `RAILWAY_ENVIRONMENT_NAME` is set | Additive (§ `.env.example`: making a variable required is breaking); the Compose file sets it with `${VEREINO_ENVIRONMENT:?}`, so a host without it does not start | detect Docker | a developer's Compose run would then refuse test switches |
| DD-H09 | **GHCR**, private packages `ghcr.io/wladku/vereino-app`, `vereino-backup`, `vereino-vault`; tag `sha-<commit>`, hosts deploy by `@sha256:` digest. The `image` job builds all three, signs each with a GitHub build-provenance attestation (`actions/attest-build-provenance`), and writes the backup and Vault digests into labels of the app image (`org.vereino.backup-image`, `org.vereino.vault-image`), so one app digest names the whole release | Already GitHub; the image may carry the private Enterprise overlay (DD-E12), so the package is private | Docker Hub, a registry on the host | another vendor; a registry to run |
| DD-H10 | Workflow `.github/workflows/deploy.yml`: `image` (after `CI` succeeds on `main`, `workflow_run`), `deploy-staging` (environment `staging`, `needs: image`), `deploy-production` (on a release tag `v*`, environment `production` with the owner as required reviewer; first waits until the tag's commit has an image and a successful staging deployment, then refuses if not) and `rollback` (manual, environment per target). `CI` on `main` is never cancelled and runs each commit in a group of its own, so every green commit gets its image (#967). Recovery of a release commit whose staging status was lost (its pending `deploy-staging` replaced, or refused as older than a newer commit already deployed): only the owner dispatches `deploy-production` on the tag with `allow_older: true`; `restage-staging` deploys that commit's own `sha-<commit>` digest to staging with `--allow-older` and records its status, then `deploy-production` runs unchanged. Production never runs a digest staging did not run on its own (option (b) of #967 rejected) | One build, one place to approve, GitHub deployment records as the audit trail | Railway's "Wait for CI" | gone with Railway |
| DD-H11 | CI reaches a host only as user **`deploy`**, whose `authorized_keys` entry is `restrict,command="sudo /usr/local/sbin/vereino-deploy --from-ci"` (no port, agent or X11 forwarding, no PTY); the script reads `$SSH_ORIGINAL_COMMAND` and accepts only `deploy <digest>`, `rollback` and `status`, and `deploy <digest> --allow-older` for the owner's restage of DD-H10 (#967), which a production host refuses; network path per Q-H02 | A leaked deploy key can only deploy an attested, newer digest of our own or roll back; no shell, no tunnel to PostgreSQL, Redis or Vault | a pull agent on the host polling GHCR | no deploy log in CI and a slower, unaudited path; kept as the fallback if the owner rejects every option of Q-H02 |
| DD-H12 | `vereino-deploy deploy <digest>`: **verify** the digest's build attestation (`gh attestation verify --owner wladku --signer-workflow wladku/Vereino/.github/workflows/deploy.yml --source-ref refs/heads/main --deny-self-hosted-runners`, #1058, also for the backup and Vault digests from its labels) and, from CI, refuse a digest built before `current` (downgrades only through `rollback`, a maintainer's `--allow-older` in a local `sudo` shell, or on staging the owner's restage of DD-H10) → pull → extract `deploy/vps` → `migrate` (boot check, `yarn db:migrate`, role-ACL sync) → start the idle app slot → wait for `/api/healthz` 200 (120 s) → warm `/login` and one `/p/<slug>` → mark the old slot draining (Caddy's health check sees it fail, wait 2 intervals) → `docker stop -t 30` the old slot → recreate `worker` (and `vault` / `backup` only when their digest changed; a recreated Vault starts sealed until the owner unseals it, DD-H19, and the app keeps its 15-minute key cache) → record `current`/`previous` → prune images beyond the last three. Strategy `overlap` (two slots, Caddy sends traffic to the healthy one, `lb_try_duration 10s` retries a request whose upstream just went away) or `restart` (one slot, stop then start), per host (Q-H03) | Same order and guarantees as Railway's pre-deploy + health check (ADR-013, S14.5); expand/contract (S5.4) already lets two releases share a schema; the attestation check means a registry push alone cannot run a root-level Compose file on the host | always restart | a minute of downtime and the cold start of `capacity.md` on every production deploy |
| DD-H13 | Rollback = `vereino-deploy rollback`: start `previous` without `migrate` and without the role-ACL sync | Same as a Railway redeploy of an older deployment (`deploy.md` → *Rollback*); an older release's ACL hash must not resync roles | run `migrate` of the old image | the sync would restore older role defaults |
| DD-H14 | Secrets in one file per consumer under `/etc/vereino/` (root, mode 0600), each read only by its services through `env_file`: `app.env` (app slots, worker, migrate), `vault.env` (Vault only; holds no unseal shares, DD-H19), `backup.env` (bucket key, snapshot token, heartbeat URL), `postgres.env`, `redis.env`, `caddy.env` (`VEREINO_TLS_ASK_SECRET`, also in `app.env`); the host's external credentials are a read-only GHCR token and the backup bucket key | REQ-H07; the same values as today's sealed Railway variables; the unseal shares are not on the host at all (DD-H19) | one `vereino.env` | every container would hold every secret |
| DD-H15 | Nightly backup as a **systemd timer** (`OnCalendar=*-*-* 02:30:00 UTC`, `Persistent=true`) running `docker compose run --rm backup` with the release's `vereino-backup` image; `backup-dump.mjs` gains the files archive `files/vereino-files-YYYY-MM-DD.tar.age` (30 daily copies) from the read-only attachments volume (Q-H06) and the Caddy archive `caddy/vereino-caddy-YYYY-MM-DD.tar.age` (7 daily copies) of `vereino_caddy_data` | Same job, same alerts (`docs/ops/backups.md`); the host is where the volumes are; restoring Caddy's certificates keeps a rebuild clear of the 50-per-week ACME limit | a GitHub schedule | a production database credential in GitHub |
| DD-H16 | Host checks: a systemd timer every 5 minutes runs `scripts/vps-host-check.mjs` inside the backup image with `/proc` and the Docker data root mounted read-only; it pings `VEREINO_OPS_HOST_HEARTBEAT_URL` (or `<url>/fail`) and logs one JSON line per run | The host has no Node; the backup image has; logic is a unit-tested `.mjs` (100 % coverage rule) | node_exporter + Prometheus | a monitoring stack to run |
| DD-H17 | Logs: Docker `local` log driver, 20 MB × 5 files per container; journald capped at 1 GB and 30 days; Caddy access log off, errors on | ≤ 30 days like Railway Pro; no client addresses kept beyond the app's own lines | a log vendor | a new processor (D-047 *Not decided here* keeps it out) |
| DD-H18 | OS: the Debian stable image cyber_Folks offers (Ubuntu 24.04 LTS if Debian is not offered); `unattended-upgrades` for security updates **without automatic reboot**; Docker Engine from Docker's apt repository (`docker-ce`, `docker-ce-cli`, `containerd.io`) held, updated by hand monthly in the release window and at once for a security advisory of Docker, containerd or runc | A Docker or kernel update restarts every container; the host check reports `reboot-required` in the digest | automatic reboot at night | an unannounced outage for every club |
| DD-H19 | Vault's unseal shares live **off the host**, held by the owner, and are **entered by hand at boot**: `vault.env` holds no shares, so Vault starts sealed after every host reboot, container restart or recreate (a new Vault digest in a deploy); the owner unseals it with two shares over the tailnet (`docs/ops/key-store.md` → *Unseal after a start*). The host check alerts while Vault is sealed (`vereino.ops.host.vault.sealed`, #1089) and `vereino-deploy deploy`/`rollback` report the seal on their JSON line | Owner decision 2026-12-02 (#1063, security report #1032, A02): shares in `vault.env` next to the Vault data protect nothing against a stolen disk image or a host compromise, and every maintainer is root there; reboots are rare and by hand (DD-H18), and the app's 15-minute key cache covers the minutes to unseal | shares in `vault.env` (auto-unseal); a cloud KMS auto-unseal | the seal adds nothing for an offline copy; a new sub-processor and a cloud credential on the host |

### Memory and plan sizing

Limits are hard (`mem_limit`); Node heaps are capped below them so the process collects garbage before the kernel
kills it. Measured values are Railway staging averages of 2026-11-28 (D-047), with no load.

| Container | Measured | Limit | Setting |
|---|---|---|---|
| app (each slot) | ≈ 1.24 GB | 1.75 GB | `NODE_OPTIONS=--max-old-space-size=1280` |
| worker | ≈ 0.47 GB | 0.75 GB | `--max-old-space-size=512` |
| postgres | ≈ 0.12 GB with Redis | 1 GB | `shared_buffers=256MB`, `effective_cache_size=768MB`, `max_connections=100` |
| redis | (above) | 256 MB | `--maxmemory 192mb --maxmemory-policy noeviction` |
| vault | — | 256 MB | — |
| caddy | — | 128 MB | — |
| migrate / backup (one-shot) | — | 1 GB / 512 MB | only during a deploy / at 02:30 |

Steady use ≈ 2.1 GB plus the OS ≈ 0.3 GB. An `overlap` deploy adds a second app for about two minutes (+1.24 GB).
Every host gets a 2 GB swap file as a cushion; the host check alerts when swap stays in use.

- **Staging:** vroot_RUN! (2 vCPU, 4 GB, 60 GB NVMe) at ≈ 60 % steady, strategy `restart` (a minute of downtime on
  fictional data is fine).
- **Production:** at least 8 GB so that `overlap`, the backup and growth stay under the 75 % trigger (≈ 30 % steady,
  ≈ 45 % during a deploy). vroot_JUMP! if cyber_Folks confirms ≥ 8 GB, otherwise vadmin_JUMP! (8 vCPU, 16 GB) (Q-H01).
- Phase 2 measures the real use under the limits on staging and corrects the table before production is bought.

### Services, volumes and where the data lives

| Service | Image | Command / settings | Volume (mount) | Network |
|---|---|---|---|---|
| `caddy` | `caddy:2` pinned by digest | `deploy/vps/Caddyfile`; `ports: 80, 443` (the only published ports) | `vereino_caddy_data` (`/data`: certificates, ACME account), `vereino_caddy_config` | `edge`, `internal` |
| `app-blue`, `app-green` | `vereino-app@<digest>` | `sh ./scripts/vereino-start.sh`; healthcheck `/api/healthz`; `restart: unless-stopped` | `vereino_attachments` (`/app/packages/app/storage`) | `internal` |
| `worker` | same digest | `sh ./scripts/vereino-worker.sh` | `vereino_attachments` | `internal` |
| `migrate` (profile `jobs`) | same digest | `sh ./scripts/vereino-predeploy.sh` | — | `internal` |
| `postgres` | `pgvector/pgvector:pg17-trixie` pinned by digest | `PGDATA=/var/lib/postgresql/data/pg17-data`; settings of the memory table | `vereino_postgres` (`/var/lib/postgresql/data`) | `internal` |
| `redis` | `redis:7-alpine` pinned by digest | `redis-server --requirepass $REDIS_PASSWORD --save 60 1 --appendonly yes --appendfsync everysec --maxmemory 192mb --maxmemory-policy noeviction --dir /data` (same flags as `deploy.md` → *Redis*) | `vereino_redis` (`/data`) | `internal` |
| `vault` | `vereino-vault@<digest>` (`docker/vault/Dockerfile`) | starts sealed; unsealed by hand by the owner (DD-H19); `VAULT_API_ADDR=http://vault:8200` | `vereino_vault` (`/vault/data`) | `internal` |
| `backup` (profile `jobs`) | `vereino-backup@<digest>` (`docker/backup/Dockerfile`) | `node scripts/backup-dump.mjs`; `BACKUP_VAULT_ADDR=http://vault:8200` | `vereino_attachments` read-only | `internal` |

`internal` is a Compose network with `internal: true` (no route out). Services that must reach the internet are also
on a second network, `egress`, without published ports: the app slots and the worker (e-mail, Stripe, sign-in
providers), `backup` (the P-4 bucket, the heartbeat) and `caddy` (ACME; it also publishes 80/443). PostgreSQL, Redis
and Vault are only on `internal`. Images are pulled by the host's Docker daemon, not by containers. All volumes are under `/var/lib/docker/volumes/vereino_*`; the disk alert watches that filesystem.
State of the deploy script lives in `/var/lib/vereino/`, secrets in `/etc/vereino/`, the extracted stack of each
release in `/opt/vereino/releases/<digest>/` (last three kept).

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Host | One cyber_Folks VPS running one environment (`staging` or `production`) | `VEREINO_ENVIRONMENT` in `/etc/vereino/app.env` | Compose refuses to start without it |
| Release | One app image digest `ghcr.io/wladku/vereino-app@sha256:…`, built once from one commit | GHCR; GitHub deployment record | a tag without digest is refused by `vereino-deploy` |
| Slot | `app-blue` or `app-green`; at most one serves outside a deploy | `/var/lib/vereino/state/slot` | — |
| `current` / `previous` | The digest serving now / the one before it, written only after a successful deploy | `/var/lib/vereino/state/` | rollback without `previous` refuses |
| Known host (BR-H1) | `APP_URL`'s host, the bare club domain, `www.<club domain>`, or `<slug>.<club domain>` where `requestHost` returns `club` and `lookupClubByPublicSlug` finds a live club | `club_core_club_settings.public_slug` | anything else: no certificate |
| Deploy succeeded (BR-H2) | `migrate` exited 0 **and** the new slot answered `/api/healthz` 200 within 120 s | `vereino-deploy` exit code | exit ≠ 0, old slot keeps serving, CI job red |
| Rollback never migrates (BR-H3) | `rollback` starts `previous` and the worker, nothing else | DD-H13 | — |
| Only Caddy publishes ports (BR-H4) | No other Compose service has `ports:`; Docker's own iptables rules bypass a host firewall, so this rule, not the firewall, keeps PostgreSQL, Redis and Vault private | `scripts/vps-compose-check.mjs` in `yarn verify` | the gate fails |
| Upgrade trigger (BR-H5) | Disk above 70 %, or the 7-day average of used memory above 75 % (D-047 point 7) | host check | alert: plan the next plan |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Owner | buys plans, approves production deploys and rollbacks, holds root on both hosts | GitHub environment `production` required reviewer | — (no app feature) |
| Maintainer | named SSH account with key, member of `sudo` (and therefore root-equivalent through Docker) | network path per Q-H02 | — |
| CI deploy job | `deploy <digest>`, `rollback`, `status` through the forced command only | user `deploy`, no shell, no `docker` group | — |
| Caddy | asks whether a host is known | internal `:8081` site only; the route requires the `X-Vereino-Tls-Ask` secret | none: sessionless, no scope |

The TLS gate is **not** tenant-scoped: it is a system-scope, read-only, index-backed lookup of the globally unique
public slug that returns a yes or no and never narrows to a tenant, because it reads nothing further. It reuses the
D-024/D-026 lookup of `clubCorePublicSite`; adding it as a caller is an extension of that approved exception and needs
the owner's approval and a line in `AGENTS.md` (Q-H05).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new | Integration seam | Why |
|---|---|---|---|---|
| Image | reuse | `Dockerfile` `runner` stage + `COPY deploy/vps` | — | D-039 point 4 |
| Start / migrate | reuse, rename | `scripts/railway-*.sh` → `vereino-*.sh` | Compose `command` | DD-H07 |
| Host of a request | reuse | `club_core/lib/club-host.ts` `requestHost` | pure function | one definition of a known host |
| Club lookup | extend (one caller) | `clubCorePublicSite` → `lookupClubByPublicSlug` | DI service | D-024 exception, Q-H05 |
| Rate limit | reuse | platform rate limiter (Redis) | `checkRateLimit` as the sessionless routes use it | #738 |
| Backup / restore | extend | `scripts/backup-dump.mjs`, `backup-restore.mjs`, `docker/backup` | files archive | DD-H15 |
| Key store | reuse | `docker/vault/` | Compose service, unsealed by hand at boot (DD-H19) | #740 unchanged |
| Alerts | reuse | heartbeat checks of `monitoring.md`, `vereino-ops-signal.mjs` | new `VEREINO_OPS_HOST_HEARTBEAT_URL` | DD-H16 |

## Architecture and Data Flow

```text
internet :80/:443 ──> caddy ──(healthy slot)──> app-blue | app-green :3000 ──> postgres :5432
     │                  │                                   │             └──> redis :6379
     │                  └─ on-demand TLS: ask ──> :8081 (Caddy internal site) ──> app /api/club_core/tls-ask
     │                                                       └──> vault :8200
     └─ SSH: per Q-H02 (never open to everyone)              worker ──> postgres, redis, vault

GitHub Actions: CI green on main ─> image (build once, push GHCR) ─> deploy-staging ─ssh deploy@staging─> vereino-deploy
                release tag v* ─> deploy-production (owner approves) ─ssh deploy@production─> vereino-deploy
host timers: 02:30 UTC backup (dump + Vault snapshot + files ─age─> P-4 bucket) · every 5 min host check ─> P-5
```

- **Module boundaries:** the only app change is the `club_core` route and the boot-check rule; everything else is
  operations (`deploy/vps/`, `scripts/`, `docker/backup`, workflows, docs).
- **Caddy routing:** one site block for `https://` with `tls { on_demand }`; `reverse_proxy app-blue:3000
  app-green:3000` with `lb_policy first`, active health check `health_uri /api/healthz`, `health_interval 2s`, and
  `fail_duration` so a stopped slot is skipped, plus `lb_try_duration 10s` so a request whose upstream just stopped is
  retried on the other slot. A second, internal-only site on `localhost:8081` (not published) proxies the ask path to
  the same slots and adds `header_up X-Vereino-Tls-Ask {env.VEREINO_TLS_ASK_SECRET}`, so `ask` works whichever slot
  serves. On the public site `@tlsask path /api/club_core/tls-ask*` → `respond 404`, and `request_header
  -X-Vereino-Tls-Ask` strips a client-sent header from every other request. Caddy sets `X-Forwarded-For` to the client address and ignores a client-sent one (no trusted
  proxies configured), so the expected depth is 1 — measured, not assumed (REQ-H03).
- **Compatibility:** `APP_URL`, `VEREINO_CLUB_DOMAIN`, club hosts, `/api/healthz`, every variable name and the backup
  object names stay as they are; `railway-*.sh` stay as aliases until phase 5.

## User Journeys

### Journey J-H01 — A guest opens a new club's address

1. A club is created (`club_core create-club`); a parent opens `https://nowy.vereino.org` for the first time.
2. Caddy has no certificate for the host and calls `http://localhost:8081/api/club_core/tls-ask?domain=nowy.vereino.org`.
3. The app answers 200 (live club `nowy`); Caddy obtains the certificate (HTTP-01 or TLS-ALPN-01) and serves the page.
4. Failure: a typo host `nowyy.vereino.org` gets 404 from the ask, no certificate, the browser shows a TLS error; the
   same host over plain HTTP is redirected to HTTPS and fails the same way. Over the limit of DD-H05 the ask answers
   429 and the guest retries later; the host check reports `vereino.ops.tls.limited`.

### Journey J-H02 — A commit reaches staging, a release reaches production

1. A PR merges; `CI` on `main` is green; `image` builds the `runner` stage once and pushes `sha-<commit>`.
2. `deploy-staging` runs `ssh deploy@staging deploy <digest>`; the log shows each step; the job is green when
   `vereino-deploy` exits 0, and records a GitHub deployment.
3. The owner tags `vX.Y.Z` on the merged release pull request (only the owner may create a `v*` tag, #1057); `deploy-production` waits for the owner's approval in the release window, checks that
   the tag's digest has a successful staging deployment, and runs the same command on production.
4. Failure: `migrate` fails → exit 1, no container is replaced; migrations of the batch that already committed stay, and
   the old release runs on the partly migrated schema, which expand/contract (S5.4) requires it to handle. The new
   slot is not healthy in 120 s → it is stopped, the old slot never stopped serving. A digest without a valid
   attestation, or older than `current`, is refused before anything is pulled. In each case the job is red and GitHub
   notifies the maintainers.

### Journey J-H03 — Rollback

1. The smoke check fails after a production deploy; the owner runs the `rollback` workflow (or a maintainer runs
   `sudo vereino-deploy rollback` on the host).
2. `previous` starts in the idle slot without `migrate`, becomes healthy, the bad slot stops, the worker is recreated;
   `current` and `previous` swap.
3. The release notes record it (`deploy.md` → *Rollback*, unchanged steps 2–4).

### Journey J-H04 — The host is lost

1. Uptime alerts; the VPS does not come back. The owner orders a new VPS (same plan), a maintainer runs
   `host-setup.sh`, puts the secrets from the password manager into `/etc/vereino/`.
2. The restore (`backup-restore.mjs`) loads the newest dump, the Vault snapshot of the same night and the files
   archive, and the Caddy archive is unpacked into `vereino_caddy_data`; `vereino-deploy deploy <current digest>`
   starts the release.
3. The A record of `app.` and `*.` (TTL 300 s) moves to the new address; Caddy serves the restored certificates and
   obtains only the missing ones, within DD-H05.
4. RTO measured by the drill (target ≤ 4 h); RPO up to 24 h (D-047 *Risks*).

## UI and Interaction Contracts

N/A — no page, widget or menu changes. The only new route is internal (`GET /api/club_core/tls-ask`) and renders
nothing.

## Data Models

N/A — no entity, column or migration. The TLS gate reads the existing partial unique index
`club_core_club_settings_public_slug_unique`.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/club_core/tls-ask` | no session; header `X-Vereino-Tls-Ask` must equal `VEREINO_TLS_ASK_SECRET` (else 404; unset secret → always 404); 404 at Caddy for public sites | query `domain`: a host name, ≤ 253 characters, lower-cased, no port | 200, empty body | 404 unknown/malformed host or missing/wrong secret; 429 over 10 new hosts per hour or 40 per 7 days (`Retry-After`); 503 when the database probe fails (Caddy treats it as no) | REQ-H02 |
| CLI | `vereino-deploy deploy <sha256 digest>` | root via the `deploy` forced command or `sudo` | digest of `ghcr.io/wladku/vereino-app` | exit 0, last line JSON `{"status":"deployed","digest":…,"previous":…,"seconds":…}` | exit 1 with `{"status":"failed","step":"pull|extract|migrate|health|switch","reason":…}`; a second deploy while one runs waits on a lock file (`flock`), at most 15 min | REQ-H05 |
| CLI | `vereino-deploy rollback` | as above | — | `{"status":"rolled_back","digest":…}` | `{"status":"failed","reason":"no-previous"}` | REQ-H06 |
| CLI | `vereino-deploy status` | as above | — | `{"current":…,"previous":…,"slot":…,"healthy":true}` | — | REQ-H05 |

The route uses a custom guarded handler (not `makeCrudRoute`) with per-method `metadata` (`requireAuth: false`) and
`openApi`; it is listed in the isolation inventory `club_core.json` as a sessionless route without club data (no
cross-club probe applies: it answers yes or no for a host, never a record). The three CLI outputs are new operator
surfaces (§7 of `BACKWARD_COMPATIBILITY.md`), documented in `docs/ops/vps.md`.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| 02:30 UTC daily | `vereino-backup.timer` | `backup` container | dump, Vault snapshot, files archive to P-4 | no retry; heartbeat `/fail` alerts; `Persistent=true` runs a missed night after boot; a second run the same day replaces that day's objects |
| every 5 min | `vereino-host-check.timer` | `vps-host-check.mjs` | heartbeat ping or `/fail`; one JSON line `vereino.ops.host.*` | stateless; weekly average from a 7-day state file in `/var/lib/vereino/host-check/` |
| deploy | `deploy.yml` | `vereino-deploy` | new release | `flock`; GitHub deployment status |

No app events, subscribers or notifications change.

## Security, Privacy, and Compliance

- **Authorization:** no app feature; host access is SSH keys of named maintainers; CI holds one deploy key per host
  (environment secret) and, under Q-H02 option (a), an ephemeral Tailscale auth key.
- **Tenant isolation:** unchanged; the TLS gate returns only a yes or no and reads only the public slug index.
- **Sensitive data:** the database, the Vault data and the files are on the VPS disk; whether cyber_Folks encrypts it
  at rest is unknown (D-047 *Risks*) — everything leaving the host is `age`-encrypted. Secrets files are 0600 root.
  Vault's unseal shares never touch the host (DD-H19, owner decision 2026-12-02 on #1063): the owner keeps them and
  enters two at boot, so a stolen disk image or a copy of `/etc/vereino` does not unseal Vault. A maintainer with
  `sudo` on a running host can still read an unsealed Vault's memory; the seal protects against offline copies and a
  host found powered off, not against a live root.
- **Abuse and failure modes:** host enumeration through the ask path is impossible from outside (blocked at Caddy,
  the route requires the secret header only Caddy's internal site sets); certificate exhaustion is bounded by DD-H05;
  a leaked deploy key (`restrict`: no tunnels) only deploys attested, newer digests of our own or rolls back; a push
  to GHCR alone cannot run on the host, because `vereino-deploy` verifies the build attestation of `deploy.yml`
  before it uses an image's Compose file as root; Docker port publishing bypasses the firewall, so BR-H4 is checked in the gate; a full disk stops PostgreSQL —
  the 70 % alert comes first.
- **Compliance:** before the first real club data the owner records the D-047 point 8 items and replaces P-1 in
  `docs/compliance/processors.md` with cyber_Folks; GHCR images hold no personal data (GitHub is not a new processor of
  club data); Tailscale, if chosen, is a recipient of maintainers' device metadata only and gets its own row.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-H01-tls-ask | integration (`yarn test:integration:vereino --filter TEST-H01`) | two clubs, `VEREINO_CLUB_DOMAIN=clubs.test`, `APP_URL` host, one deleted club | ask for each club host, the instance hosts, an unknown slug, a reserved label (`www2`, `api`), a foreign domain, a host with a port, the deleted club; each without the secret header and with a wrong one; 11 distinct new club hosts in an hour, then the first one again | 200 / 404 as BR-H1; 404 without or with a wrong secret; 429 on the 11th new host with `Retry-After`; the repeated host still 200 | REQ-H02 |
| unit `vereino-boot-env` | unit | — | `VEREINO_ENVIRONMENT` set without `RAILWAY_ENVIRONMENT_NAME` | each Railway-only refusal and the depth warning fire; neither variable set → none fire | REQ-H03 |
| unit `scripts/vps-compose-check.mjs` | unit, 100 % | fixtures of Compose files | ports on a non-Caddy service, missing `mem_limit`, an image without digest, Redis without the three flags, a missing log option, `VEREINO_ENVIRONMENT` not required | each is reported; `deploy/vps/compose.yml` passes (also a `yarn verify` step) | REQ-H01, REQ-H08 |
| `vps-smoke` (CI job, `scripts/vps-smoke.sh`, like `image-smoke`) | system | the PR's image built twice (tags `a`, `b`), the Compose file with Caddy's internal issuer; `/etc/vereino/deploy.conf` with `environment=ci`, the only value under which `vereino-deploy` skips the attestation check (`host-setup.sh` writes `staging` or `production`) | with `environment=staging` first: `deploy a` (unattested; then with a stub `gh` holding an attestation of another branch, of a tag, and of `main` from a self-hosted runner, #1058) and sending the header `X-Vereino-Tls-Ask` from outside; then with `environment=ci`: `vereino-deploy deploy a`; HTTPS to a club host and the instance host with `--resolve`; HTTPS to an unknown host; TCP to 5432/6379/8200 from the runner; deploy `b` with `overlap` while a loop requests `/api/healthz`; deploy `a` again from CI mode (older); deploy a digest whose `migrate` fails; `rollback` | unattested digest refused before any pull; the outside header is stripped (ask path 404); 200; TLS handshake fails; connection refused; zero failed requests during `overlap`; the older digest refused; old slot still serving after the failed migrate; `previous` serving after rollback, no migration logged | REQ-H01, REQ-H02, REQ-H05, REQ-H06 |
| unit `backup-dump` / `backup-restore` (files) + `yarn test:backup` | unit + drill | attachments directory with two files | dump with the files step; restore into an empty directory | `files/vereino-files-YYYY-MM-DD.tar.age` uploaded, 30 kept; restored files byte-identical; a missing volume is `backup.files.failed` and exit 1 | REQ-H09 |
| unit `scripts/vps-host-check.mjs` | unit, 100 % | fixtures of `/proc/meminfo`, `df`, state file, OOM count | thresholds 70 % / 85 % disk, 7-day memory average 75 %, swap in use, OOM, reboot-required | right signal and ping (`ok`, `/fail`); digest-only items never ping `/fail` | REQ-H10 |
| DRILL-H01 restore onto a fresh VPS | drill (runbook) | staging VPS backups | J-H04 on a second, temporary VPS | RTO recorded in `docs/ops/restore-drills.md`; `encryption-keys verify --all` decrypts; smoke check passes | REQ-H09 |
| DRILL-H02 proxy depth | drill | staging VPS | `deploy.md` → *Rate limits* steps 1–5 | depth recorded in a run log; 429 on one network, sign-in on another | REQ-H03 |
| DRILL-H03 staging cutover | drill | staging VPS, KS Victoria loaded | `scripts/smoke.mjs https://app.staging.vereino.org`, two club hosts, bare domain, unknown label | smoke passes; unknown label has no certificate | REQ-H11 |

## Implementation Phases

### Phase 1 — The TLS gate and the VPS boot rules

- **Depends on:** Q-H05 answered.
- **Outcome:** the app can tell Caddy which hosts are its own, and its production guards apply outside Railway.
- **Why this order / value delivered:** the only app code of the epic; independent of any purchase.
- **Deliverables:** `club_core/api/tls-ask/route.ts` with `metadata` and `openApi`; method `isKnownHost` on
  `clubCorePublicSite`; the optional secret `VEREINO_TLS_ASK_SECRET` (`.env.example`, `deploy.md`); isolation inventory row; the `AGENTS.md` exception line (Q-H05); boot check rule DD-H08,
  `.env.example` and `deploy.md` rows for `VEREINO_ENVIRONMENT`; `BACKWARD_COMPATIBILITY.md` §7/§env entries.
- **Independent slices / estimated commits:** route + test; boot rule + unit tests (2 commits).
- **Requirements closed:** REQ-H03 (code part)
- **Tests:** TEST-H01, boot-env unit tests
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-H01`
- **Exit gate:** TEST-H01 green locally and in CI.

### Phase 2 — The stack and the deploy script, proven in CI

- **Depends on:** Phase 1 exit gate.
- **Outcome:** the whole host stack and `vereino-deploy` run in CI end to end, with no VPS bought yet.
- **Why this order / value delivered:** every later phase only installs what this phase proves.
- **Deliverables:** `deploy/vps/compose.yml`, `Caddyfile`, `bin/vereino-deploy` (POSIX sh, `flock`, JSON last line),
  `systemd/` units, one `env/<consumer>.env.example` per secrets file of DD-H14; `COPY deploy/vps` in the `runner` stage;
  `scripts/vereino-{start,worker,predeploy}.sh` with the `railway-*.sh` wrappers; `scripts/vps-compose-check.mjs` +
  tests + `yarn verify` step; `scripts/vps-smoke.sh` and CI job `vps-smoke` (path filter like `image-smoke`).
- **Independent slices / estimated commits:** Compose + Caddyfile + check; deploy script; smoke job (3 commits).
- **Requirements closed:** REQ-H01 (repository part), REQ-H05 and REQ-H06 (script part)
- **Tests:** compose-check unit, `vps-smoke`
- **Validation:** `yarn verify`; `scripts/vps-smoke.sh` locally; `scripts/image-smoke.sh` still green
- **Exit gate:** `vps-smoke` green in CI, including zero failed requests during `overlap` and a rollback without
  migration.

### Phase 3 — Registry, deploy workflow and the staging host

- **Depends on:** Phase 2 exit gate; Q-H01 (staging plan), Q-H02, Q-H07 answered; **owner actions** O-1…O-4.
- **Outcome:** every green `main` commit runs on the staging VPS at a temporary host (`vps.staging.vereino.org`,
  plus `*.vps.staging.vereino.org` for clubs), while Railway still serves `*.staging.vereino.org`.
- **Why this order / value delivered:** the real host and the real pipeline, without touching what testers use.
- **Deliverables:** `.github/workflows/deploy.yml` (`image`, `deploy-staging`, `deploy-production`, `rollback`) with
  pinned actions; `deploy/vps/host-setup.sh` (idempotent: users and keys, sshd, firewall, unattended-upgrades,
  timesyncd, swap, Docker from its apt repository with `daemon.json` log options, GHCR login, systemd units,
  `/usr/local/sbin/vereino-deploy`, the `deploy` user's forced command); `docs/ops/vps.md` (host setup, secrets,
  deploy, rollback, rebuild, access); `docs/ops/github-settings.md` (environments, reviewers, secrets);
  `docs/ops/ci-runners.md` if the deploy job needs a runner on the tailnet or address list.
- **Independent slices / estimated commits:** workflow; host setup; docs (3 commits).
- **Requirements closed:** REQ-H04, REQ-H05, REQ-H07, REQ-H08
- **Tests:** `vps-smoke` (unchanged); `host-setup.sh` checked by `shellcheck` in CI; on the host: `sshd -T`
  (`passwordauthentication no`, `permitrootlogin no`), `nft list ruleset`, an external port scan showing only 80/443
  (and SSH per Q-H02), Vault set up per `key-store.md` (Compose instead of Railway)
- **Validation:** `yarn verify`; a merge to `main` reaches the staging VPS
- **Exit gate:** two consecutive `main` commits deployed to the staging VPS by CI; one deliberately failing deploy
  leaves the previous release serving; DRILL-H02 recorded.

### Phase 4 — Backups, monitoring and the restore drill on the host

- **Depends on:** Phase 3 exit gate; Q-H04 and Q-H06 answered; P-4 and P-5 chosen (owner actions O-5, O-6).
- **Outcome:** the staging host backs itself up, alerts, and has been rebuilt once from its backups.
- **Why this order / value delivered:** D-047 point 6: the restore is drilled before real data; staging proves it.
- **Deliverables:** files step in `backup-dump.mjs` / `backup-restore.mjs` (+ tests, `yarn test:backup`),
  `vereino-backup` timer, `scripts/vps-host-check.mjs` (+ tests) and its timer, new optional variable
  `VEREINO_OPS_HOST_HEARTBEAT_URL`; `backups.md`, `monitoring.md` (VPS signals replace Railway webhooks: deploy failures
  from the GitHub job, disk/memory/OOM from the host check), `incident.md` (host lost → J-H04).
- **Independent slices / estimated commits:** files backup; host check; docs (3 commits).
- **Requirements closed:** REQ-H09, REQ-H10
- **Tests:** backup unit tests and `yarn test:backup`; host-check unit tests; DRILL-H01
- **Validation:** `yarn verify`, `yarn test:backup`
- **Exit gate:** a night with `backup.dump.succeeded`, `backup.vault.succeeded`, `backup.files.succeeded`; a forced
  disk threshold raises an alert on both maintainers' phones; DRILL-H01 recorded with its RTO.

### Phase 5 — Staging moves; Railway is deleted

- **Depends on:** Phase 4 exit gate.
- **Outcome:** `*.staging.vereino.org` is served by the VPS with KS Victoria; the Railway project is gone.
- **Why this order / value delivered:** ends the Railway bill (D-047 point 3).
- **Deliverables:** runbook section *Loading the staging club* in `docs/ops/vps.md` (the seed steps used for Railway
  staging on 2026-11-28, A-H09); DNS switch (owner action O-7); DRILL-H03; Railway project deleted and plan cancelled
  (O-8); then in one PR: `railway.toml`, `railway.worker.toml`, `railway.backup.toml` and `scripts/railway-*.sh`
  removed, `deploy.md`, `backups.md`, `monitoring.md`, `edge-proxy.md`, `key-store.md`, `capacity.md` and
  `BACKWARD_COMPATIBILITY.md` without Railway, `onRailway` folded into the `VEREINO_ENVIRONMENT` rule.
- **Independent slices / estimated commits:** runbook + drill record; Railway removal (2 PRs: before and after O-8).
- **Requirements closed:** REQ-H11, REQ-H12 (operations docs)
- **Tests:** DRILL-H03; `yarn verify` (no reference to a removed file)
- **Validation:** `yarn verify`; `scripts/smoke.mjs` against staging
- **Exit gate:** testers sign in on `app.staging.vereino.org` served by the VPS for a week without a Railway service
  existing.

### Phase 6 — Production host

- **Depends on:** Phase 5 exit gate; Q-H01 (production plan), Q-H03, Q-H08 answered; owner actions O-9…O-12.
- **Outcome:** production runs on its VPS, deployed only by approved release tags, restore drilled, before the first
  real club data.
- **Why this order / value delivered:** D-047 points 1, 6 and 8.
- **Deliverables:** production host from `host-setup.sh`; Vault set up; first deploy through `deploy-production`;
  `deploy.md` *Lock down production* adapted; `docs/compliance/processors.md` P-1 → cyber_Folks row (P-1c), D-047 point
  8 records; DRILL-H01 on production backups into a scratch VPS.
- **Independent slices / estimated commits:** docs and compliance (1 PR); the rest are owner and maintainer actions
  recorded in a run log.
- **Requirements closed:** REQ-H12 (compliance), REQ-H05 (production)
- **Tests:** DRILL-H01, DRILL-H02 on production; the smoke check
- **Validation:** `yarn verify`
- **Exit gate:** a release deployed to production after approval; restore drill passed; processors register shows
  cyber_Folks with location, DPA and certifications recorded.

## Owner actions (nothing here is done by an agent)

| ID | Action | Before |
|---|---|---|
| O-1 | Check the plans and prices on cyberfolks.pl (VAT, vCPU/RAM/disk of vroot_JUMP!, data centre) | phase 3 |
| O-2 | Buy the staging VPS (Q-H01), choose the OS image (A-H06), add the maintainers' SSH public keys | phase 3 |
| O-3 | DNS at cyber_Folks: `vps.staging.vereino.org` and `*.vps.staging.vereino.org` A records → staging VPS, TTL 300 | phase 3 |
| O-4 | GitHub: environments `staging` and `production` (owner as required reviewer), deploy keys as environment secrets, GHCR package visibility private, a read-only GHCR token for each host; Tailscale account if Q-H02 (a) | phase 3 |
| O-5 | Choose the backup bucket provider (P-4) and create the bucket and key | phase 4 |
| O-6 | Choose the uptime monitor (P-5); create the checks and heartbeats | phase 4 |
| O-7 | Switch `app.staging.vereino.org`, `staging.vereino.org` and `*.staging.vereino.org` to the VPS (TTL 300 first) | phase 5 |
| O-8 | Delete the Railway project and cancel the plan | phase 5 |
| O-9 | D-047 point 8: confirm the data centre in Poland, conclude cyber_Folks' processing agreement, record certifications | phase 6 |
| O-10 | Buy the production VPS (Q-H01) | phase 6 |
| O-11 | DNS: `app.vereino.org`, `vereino.org`, `*.vereino.org` → production VPS | phase 6 |
| O-12 | Approve the first production deploy in the release window | phase 6 |

## Documentation changes

| File | What changes | Phase |
|---|---|---|
| `docs/ops/vps.md` (new) | host setup, secrets files, deploy, rollback, rebuild from backups, SSH access, loading the staging club | 3, 4, 5 |
| `docs/ops/deploy.md` | *Environments* and *Railway service settings* become the two hosts and the Compose services; *Deploy* and *Rollback* describe `deploy.yml` and `vereino-deploy`; *Variables* gains `VEREINO_ENVIRONMENT`, "sealed Railway variable" becomes "the secrets file of DD-H14"; *Rate limits* measured behind Caddy; *Club addresses* says the certificate comes from Caddy on demand instead of a Railway wildcard domain; *Lock down production* adapted | 1 (variable), 3, 5, 6 |
| `docs/ops/backups.md` | *Where it runs*: the host's systemd timer instead of a Railway cron service; the files archive; owner setup step 4 rewritten; drill on a fresh VPS | 4 |
| `docs/ops/monitoring.md` | *What Railway can and cannot alert on* replaced by the host check; deploy failures from the GitHub job; disk and memory thresholds of D-047 point 7; log retention on the host | 4 |
| `docs/ops/edge-proxy.md` | part A: blocking an address in nftables or Caddy instead of Railway's edge; part B step 5: origin reachable only from the proxy's addresses via nftables | 5 |
| `docs/ops/key-store.md` | *Setup*: a Compose service with its volume, no shares on the host and the manual unseal after every start (DD-H19) instead of a Railway service and sealed variables; `docker compose exec vault` instead of `railway ssh` | 3 |
| `docs/ops/incident.md` | *Host lost* playbook (J-H04); rollback through `vereino-deploy` | 4 |
| `docs/ops/capacity.md` | the plan table and the upgrade triggers of D-047 point 7 | 5 |
| `docs/ops/github-settings.md` | environments `staging` / `production`, required reviewer, deploy secrets | 3 |
| `docs/compliance/processors.md` | P-1 Railway replaced by the cyber_Folks row (P-1c: location, DPA, certifications); Tailscale row if Q-H02 (a); P-1a/P-1b closed as not applicable | 6 |
| `BACKWARD_COMPATIBILITY.md` | §7: `vereino-*.sh` and `vereino-deploy` outputs; Railway aliases and their removal; `VEREINO_ENVIRONMENT` | 1, 2, 5 |
| `railway.toml`, `railway.worker.toml`, `railway.backup.toml`, `scripts/railway-*.sh` | kept as reference and aliases while Railway staging runs; deleted after O-8 | 5 |

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-H01 | stack | `deploy/vps/compose.yml`, BR-H4 | 2, 3 | compose-check, `vps-smoke` | AC-H01 |
| REQ-H02 | J-H01 | `GET /api/club_core/tls-ask`, Caddyfile | 1, 2 | TEST-H01, `vps-smoke` | AC-H02 |
| REQ-H03 | — | `VEREINO_ENVIRONMENT`, depth | 1, 3 | boot-env unit, DRILL-H02 | AC-H03 |
| REQ-H04 | J-H02 | `deploy.yml` `image` | 3 | phase 3 exit gate | AC-H04 |
| REQ-H05 | J-H02 | `vereino-deploy deploy` | 2, 3, 6 | `vps-smoke`, phase 3 exit gate | AC-H04 |
| REQ-H06 | J-H03 | `vereino-deploy rollback` | 2 | `vps-smoke` | AC-H05 |
| REQ-H07 | — | DD-H14 | 3 | review of `deploy.yml` logs (no secret), `git grep` of env names in CI | AC-H06 |
| REQ-H08 | — | `host-setup.sh` | 3 | sshd/nft/port-scan checks | AC-H06 |
| REQ-H09 | J-H04 | backup files archive | 4 | backup unit, `test:backup`, DRILL-H01 | AC-H07 |
| REQ-H10 | — | host check, heartbeat | 4 | host-check unit, alert drill | AC-H08 |
| REQ-H11 | — | DNS, seed runbook | 5 | DRILL-H03 | AC-H09 |
| REQ-H12 | — | docs, processors | 5, 6 | `yarn verify` | AC-H10 |

## Rollout, Migration, and Rollback

- **Order:** phases 1–2 change only the repository; phase 3 adds a second staging next to Railway's; phase 5 switches
  DNS (reversible within the TTL by pointing the records back at Railway until O-8); phase 6 starts production with no
  data to migrate.
- **No schema migration.** The only new app surfaces are one internal route and one optional variable.
- **Rollback of the move:** until O-8, staging can go back to Railway by DNS. After O-8 there is no way back to Railway
  short of a new project; that is the accepted direction of D-047.
- **Rollback of a release:** DD-H13, J-H03.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Single host fails | every club down | J-H04 drilled, DNS TTL 300, uptime alert | RTO hours, RPO ≤ 24 h (accepted, D-047) |
| Let's Encrypt limit (50 certificates per `vereino.org` per week, staging included) | new clubs wait for HTTPS | DD-H05; with `email` set in Caddy's global options it can fall back to ZeroSSL (checked in phase 2); trigger: more than 40 new club hosts expected in a week → wildcard via DNS-01 (follow-up) | a burst of onboarding is throttled |
| `caddy_data` volume lost | every certificate re-issued at once, hits the limit | nightly `caddy/` archive restored in J-H04 (DD-H15); only certificates newer than the archive are issued again, within DD-H05 | slow HTTPS for clubs created on the day of the loss |
| Out of memory | the kernel kills a container | limits below the plan, heap caps, swap, OOM alert, restart policy `unless-stopped` | a restart of seconds |
| Docker bypasses the firewall | a published database port | BR-H4 in the gate; external port scan in phase 3 | none known |
| Disk fills (volumes, images, logs) | PostgreSQL stops | 70 % alert, image prune to 3, log caps | — |
| Deploy key leaks | someone deploys or rolls back our own images | `restrict` + forced command, attested digests only, no downgrade from CI, network path (Q-H02), GitHub audit | a forced rollback |
| GHCR write access leaks | a crafted image with a privileged Compose file | attestation of `deploy.yml` verified on the host before use (DD-H12) | compromise of the GitHub workflow itself |
| Both releases serve during `overlap` | a client sees new and old pages for ≤ 2 min | expand/contract (S5.4) already required | as on Railway |
| Unknown at-rest encryption and SLA at cyber_Folks | disk theft exposure; no compensation | O-9 records it; off-site copies are `age`-encrypted | accepted by D-047 |
| No edge tools during an attack | the app's limits and the host firewall only | `edge-proxy.md` part A rewritten for Caddy and nftables | accepted by D-047 |
| Vault sealed after a reboot, crash or Vault recreate (DD-H19) | key reads fail once the app's 15-minute cache expires: encrypted fields of every club unreadable, new encrypted writes refused (DD-K12) | host check alert while sealed (#1089); a production deploy and every planned reboot happen with the owner present; unseal procedure in `docs/ops/key-store.md` | an unplanned reboot at night waits for the owner |
| A maintainer with `sudo` is root and Docker-equivalent | full data access | named accounts only, keys only, Q-H02 network path, `auth.log` in journald | trust in two people |

## Acceptance Criteria

- [x] **AC-H01** — `deploy/vps/compose.yml` passes `vps-compose-check` and starts the full stack in `vps-smoke`; only
  Caddy listens on the host's public interface. — PR #949, `packages/app/scripts/__tests__/vps-compose-check.test.mjs`,
  CI job `vps-smoke` (`scripts/vps-smoke.sh`: PostgreSQL, Redis and Vault unreachable from the runner)
- [x] **AC-H02** — A known club host and the instance hosts get a valid certificate on first visit; an unknown host
  gets none; the ask path is unreachable from outside (TEST-H01, `vps-smoke`). — PR #948, PR #949,
  `club_core/TEST-H01-tls-ask.spec.ts`, CI job `vps-smoke` (Caddy's internal issuer)
- [ ] **AC-H03** — On a host with `VEREINO_ENVIRONMENT`, the app refuses `RATE_LIMIT_ENABLED=false` and test switches,
  and the measured proxy depth is set with the boot warning gone. — gap: #955 (refusals built: PR #948,
  `packages/app/scripts/__tests__/vereino-boot-env.test.mjs`; DRILL-H02 depth on the staging VPS not recorded)
- [ ] **AC-H04** — A green `main` commit reaches the staging VPS without a human; production receives the same digest
  only after the owner's approval and only if staging ran it. — gap: #955 (`deploy.yml` built: PR #958, PR #979; no
  staging VPS yet)
- [x] **AC-H05** — A failed migration or health check leaves the previous release serving; `rollback` restores the
  previous digest without migrating. — PR #949, CI job `vps-smoke` (failed migration leaves `b` serving; rollback
  serves `a` without a migration)
- [ ] **AC-H06** — No secret appears in the repository, an image layer or a CI log; SSH refuses passwords and root;
  an external scan finds only 80 and 443 (and SSH only per Q-H02). — gap: #955 (`host-setup.sh` built and
  shellchecked: PR #958; host checks need the staging VPS)
- [ ] **AC-H07** — The nightly run uploads the dump, the Vault snapshot and the files archive, encrypted; a restore
  onto a fresh VPS succeeds with the RTO recorded. — gap: #956 (files step built: PR #957,
  `packages/app/scripts/__tests__/backup-files.test.mjs`; PR #925 `backup-drill.e2e.mjs`; no night on the host and no
  DRILL-H01 yet)
- [ ] **AC-H08** — Disk above 70 %, a 7-day memory average above 75 % and an OOM kill each reach both maintainers. —
  gap: #956 (host check built: PR #957, PR #973, `packages/app/scripts/__tests__/vps-host-check.test.mjs`; alert to
  both phones not drilled)
- [ ] **AC-H09** — KS Victoria works on `*.staging.vereino.org` from the VPS and the Railway project no longer exists.
  — gap: #1037
- [ ] **AC-H10** — No runbook describes Railway as current; `processors.md` lists cyber_Folks with location, DPA and
  certifications. — gap: #1037, #1038
- [x] Every affected API path has self-contained integration coverage and the configured validation gate passes. —
  PR #948, `club_core/TEST-H01-tls-ask.spec.ts`, probes in `_fixtures/isolation/inventory/club_core.json`

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `BACKWARD_COMPATIBILITY.md` §7, `docs/ops/*`, key-store spec, D-047, `club-host.ts`, `queries.ts` |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | J-H01…J-H04 map to phases 1–4; phases 5–6 are moves, not catch-alls |
| Platform-native reuse and extension points were chosen before custom code | pass | reuse map: club-host, slug lookup, rate limiter, backup job, Vault, heartbeats |
| UI contracts identify references, canonical components, and theme/state coverage | pass | N/A — no UI |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | *Implementation Phases* |

Verdict: `Blocked — Q-H01…Q-H08 await the owner (Q-H05 extends an approved system-scope exception)`.

## Resolved assumptions (autonomous defaults)

| ID | Question | Applied default | Why | Confirm? |
|---|---|---|---|---|
| A-H01 | Proxy | Caddy 2 with on-demand TLS | named by D-047; ask gate built in | reversible |
| A-H02 | Registry | GHCR, private | the image may carry the private Enterprise overlay | reversible |
| A-H03 | Where the stack definition lives | `deploy/vps/`, shipped inside the image | stack matches the image; no checkout on the host | reversible |
| A-H04 | Memory limits | table in *Memory and plan sizing* | measured Railway averages plus headroom; re-measured in phase 2 | reversible |
| A-H05 | Issuance limit | 10 new hosts per hour, 40 per rolling 7 days, distinct hosts, fixed in code | stays under Let's Encrypt's 50 per registered domain per week with room for staging | reversible |
| A-H06 | OS and updates | Debian stable; security updates automatic, reboots and Docker updates by hand | an automatic reboot is an outage for every club | reversible |
| A-H07 | Logs | Docker `local` driver 5 × 20 MB per container, journald 30 days / 1 GB, no Caddy access log | ≤ 30 days as on Railway Pro; no new processor | reversible |
| A-H08 | How the boot check knows it runs on a deployed host | new optional `VEREINO_ENVIRONMENT` turns on the Railway-only rules; the Compose file requires it | additive, no environment breaks | reversible |
| A-H12 | How the ask route knows the request comes from Caddy | new optional secret `VEREINO_TLS_ASK_SECRET` in a header set only by Caddy's internal site; unset → the route always answers 404 | Caddy always adds `X-Forwarded-For`, so a header's absence proves nothing; fail closed | reversible |
| A-H09 | The KS Victoria seed | written as a runbook section of the steps used on 2026-11-28 (no seed script exists in the repository); a script only if it is repeated a third time (AGENTS.md *Automate repetition*) | smallest scope | reversible |
| A-H10 | `railway*.toml` and `railway-*.sh` | kept (toml as reference, sh as aliases) until O-8, removed in phase 5 | §7 alias rule; Railway staging runs until then | reversible |
| A-H11 | TLS gate as a new caller of the D-024 slug lookup | yes, internal-only, yes/no answer | the only way to know a club host without a DNS API | confirmed by the owner 2026-11-29 (Q-H05) |

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-H01 | Plans: staging vroot_RUN! (4 GB); production at least 8 GB — vroot_JUMP! if cyber_Folks confirms ≥ 8 GB, else vadmin_JUMP! (16 GB)? Recommended: yes | Władek Kuć | phases 3, 6 | answered 2026-11-29 (owner): **yes** — staging vroot_RUN! (4 GB); production ≥ 8 GB (vroot_JUMP! if confirmed, else vadmin_JUMP!), bought only after the phase 2 measurement and Q-H08 |
| Q-H02 | How maintainers and the deploy job reach SSH: (a) only through Tailscale, SSH closed to the internet, CI joins with an ephemeral key (recommended: least to run, no address list to keep); (b) WireGuard run on the host; (c) SSH open to chosen addresses, deploy from the self-hosted runner on cezar-ws | Władek Kuć | phase 3 | answered 2026-11-29 (owner): **(a) Tailscale only** — SSH closed to the internet; CI joins with an ephemeral, tagged auth key |
| Q-H03 | Production deploys with `overlap` (two app slots, no downtime, needs the ≥ 8 GB plan) — recommended — or `restart` (about a minute down plus cold start, inside the release window)? | Władek Kuć | phase 6 | answered 2026-11-29 (owner): **`overlap`** on production (needs the ≥ 8 GB plan); staging `restart` |
| Q-H04 | Archive the write-ahead log off site for point-in-time recovery (WAL-G, encrypted, to the P-4 bucket)? Recommended: not now; revisit before the fifth paying club or when an RPO under 24 h is promised to a club | Władek Kuć | no | default applied 2026-11-29 11:10 (Cezar) (owner may override): **not now**; revisit before the fifth paying club or an RPO under 24 h |
| Q-H05 | ⚠ Approve `GET /api/club_core/tls-ask` as a new caller of the D-024/D-026 public-slug lookup (internal only, yes/no answer, recorded in `AGENTS.md`)? Recommended: yes | Władek Kuć | phase 1 | answered 2026-11-29 (owner): **approved** — `GET /api/club_core/tls-ask` as an internal-only caller of the D-024/D-026 slug lookup; record it in `AGENTS.md` in phase 1 |
| Q-H06 | Add the uploaded files (attachments volume) to the nightly encrypted backup, 30 daily copies? Recommended: yes — today a lost host loses every file | Władek Kuć | phase 4 | default applied 2026-11-29 11:10 (Cezar) (owner may override): **yes**, 30 daily copies |
| Q-H07 | Production deploy trigger: a release tag `v*` plus the owner's approval in the GitHub environment (recommended), or a manual run on any `main` commit with approval? | Władek Kuć | phase 3 | answered 2026-11-29 (owner): **release tag `v*` plus the owner's approval** in the GitHub `production` environment |
| Q-H08 | D-047 point 8 recorded (data centre in Poland, processing agreement, certifications) — confirm it gates the production purchase rather than the first real data only? Recommended: gate the purchase, so a refusal costs nothing | Władek Kuć | phase 6 | answered 2026-11-29 (owner): **gates the production purchase** — cyber_Folks confirms the Polish data centre, the processing agreement and certifications first |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-11-29-vereino-own-vps/` (`YYYY-MM-DD-<slug>.md`, one
`| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-11-29-vereino-own-vps/*.md`
lists them in date order. Never add rows to this section.
