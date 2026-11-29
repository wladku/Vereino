# Run: issue #945, the VPS stack and the deploy script, proven in CI (VPS spec phase 2)

- **Date**: 2026-11-29
- **Trigger**: cezar task (vereino-issue workflow, `om-auto-fix-issue`) on the label event of #945.
- **Issue / spec / branch**: #945 (E33-S03, epic #934) / `.ai/specs/2026-11-29-vereino-own-vps.md` phase 2 /
  `feat/issue-945-vps-stack-deploy-ci`.

## Goal

Ship `deploy/vps/` (Compose file, Caddyfile, `bin/vereino-deploy`, systemd units, one env example per secrets file of
DD-H14), copy it into the runner image, rename the start scripts to `vereino-*.sh` with the Railway aliases, add the
Compose rule check to `yarn verify`, and prove the whole stack and the deploy script end to end in a new CI job
`vps-smoke`.

## Steps

1. Duplicate guard: no other queued or running run for #945. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the spec (phase 2, DD-H01…DD-H18, memory table, `vps-smoke` row), `image-smoke.sh`, the Railway scripts, the
   phase 1 route `club_core/api/tls-ask`, `club-host.ts`, the runner stage, `verify.mjs`, BC §7/§8.
3. Pinned the base images by index digest (`caddy:2-alpine` v2.11.9, `redis:7-alpine`, `pgvector:pg17-trixie`,
   `registry:2` for the smoke). Checked that `docker buildx imagetools inspect` reads an image's labels from a
   registry on `localhost` without pulling (it does; `127.0.0.1` does not work for plain HTTP, `localhost` does).
4. Wrote `deploy/vps/compose.yml`, the `Caddyfile` (checked with `caddy adapt` in both issuer modes),
   `env/*.env.example`, `env/deploy.conf.example`, `systemd/vereino-backup.{service,timer}`, `bin/vereino-deploy`.
5. Wrote `scripts/vps-compose-check.mjs` (YAML subset parser, fails closed) with fixtures and tests (100 % lines,
   branches and functions), `yarn vps-compose:check`, a `verify` step.
6. Wrote `scripts/vps-smoke.sh` and the CI job `vps-smoke`; ran it locally until green (iterations below).
7. Ran `scripts/image-smoke.sh` on the same image and `yarn verify`.

## Decisions and reasons

- **Slot switch by a graceful `caddy reload`.** The app has no drain switch, so Caddy's health check cannot see a slot
  "draining". `vereino-deploy` writes the serving slot to `<state>/caddy/upstreams.caddy` (imported by the
  Caddyfile) and reloads Caddy, which finishes in-flight requests on the old upstream; then it waits 5 s and stops the
  old slot with `-t 30`. Active health checks and `lb_try_duration 10s` stay as the safety net. Measured: 197–203
  requests during the overlap deploy, 0 failed.
- **Caddy reads its Caddyfile from the state directory, not the release directory**, so a deploy never recreates the
  Caddy container (a recreate drops connections); the release's Caddyfile is copied in at the switch.
- **Downgrade check on the label `org.opencontainers.image.created`**, not the image's creation time: a cached build
  keeps an older creation time (seen with a label-only build). Phase 3's `image` job must set the label (the
  metadata action does); a CI deploy of an image without it is refused.
- **Image digests as `<registry>/<name>@${…_DIGEST:?}`** in the Compose file, so the check can prove every image is
  pinned; the Vault and backup digests come from the app image's labels (DD-H09).
- **`environment=ci`** in `deploy.conf` (smoke only) skips the attestation and runs the app as `staging`, because the
  boot check accepts only `staging` and `production`.
- **Host-check units left to phase 4** with `scripts/vps-host-check.mjs`; shipping a unit that calls a missing script
  would be half-done. The backup units ship (the job exists today).
- **YAML subset parser instead of a dependency**: adding `yaml` is an Ask First item; the repository's other workflow
  checks also parse line-based.
- **`vps-smoke` on `ubuntu-latest`**: it asserts that 5432, 6379 and 8200 are closed on the runner, which a shared
  self-hosted runner cannot promise; it still never needs sudo or a fixed port.
- **The smoke derives `a`, `b`, `c` from one runner build** (labels, and for `c` a pre-deploy step that exits 1),
  which gives distinct digests and creation times without building the app three times.
- **Postgres extensions** (`vector`, `pgcrypto`) are created idempotently by `vereino-deploy` before `migrate`, as
  `image-smoke.sh` does on Railway's behalf.

## Files changed

`deploy/vps/**` (new), `Dockerfile` (runner: `COPY deploy/vps`, `mkdir packages/app/storage`), `scripts/vereino-
{start,worker,predeploy}.sh` (renamed from `railway-*.sh`, headers updated), `scripts/railway-*.sh` (aliases),
`scripts/vps-compose-check.mjs`, `scripts/vps-smoke.sh`, `scripts/verify.mjs`, `package.json`,
`packages/app/scripts/__tests__/vps-compose-check.test.mjs` + `fixtures/vps-compose/*.yml`,
`.github/workflows/ci.yml`, `BACKWARD_COMPATIBILITY.md` §7, spec changelog file, this log.

## Commands and results

- `node --test … vps-compose-check.test.mjs`: 20/20 pass, coverage 100 % (entry guard ignored like the other checks).
- `yarn ci-runners:check`, `yarn dockerfiles:check`, `yarn vps-compose:check`: pass.
- `scripts/vps-smoke.sh` iterations:
  1. image build failed in `yarn workspaces focus` with Yarn's `The onCancel handler was attached after the promise
     settled` (transient fetch crash; rerun built fine);
  2. `yarn initialize` in a one-off container on the `internal` network only: `getaddrinfo EAI_AGAIN repo.yarnpkg.com`
     — the runner image's Corepack downloads Yarn at run time for `omuser` (see open problems); fixed in the smoke by
     attaching the one-off container to `egress` too;
  3. `HTTPS to the club host answered 307`: `/` and `/login` on a club host redirect (a new club has no published page;
     `/login` adds `?tenant=<club tenant>`). The smoke now asserts that redirect (proof the club was recognised) and
     the 200 of its target;
  4. `the migrate job of release c left no create event`: wrong template field (`.ID`), then a `--until` at whole-second
     resolution cut the event off; fixed;
  5. **PASS** end to end: staging refusal before any pull, forced-command refusal, deploy a, club/instance host 200,
     unknown host fails TLS, TLS gate 404 from outside with the right secret, closed ports, overlap 197 requests / 0
     failed, downgrade refused, failed migrate leaves b serving (healthy), rollback serves a with no migrate container.
- `IMAGE=<same runner image> SKIP_BUILD=1 scripts/image-smoke.sh`: PASS (it still calls the `railway-*.sh` aliases).
- `yarn verify`: first run failed at `format:check` (the new test file; `yarn format`), then at `test:scripts`: the
  boot-env test read `railway-*.sh` for the boot check (now aliases; the test now checks the `vereino-*.sh` scripts and
  that each alias delegates), and one uncovered branch of `vps-compose-check.mjs` (string Redis command; test added).
  Final full run: all 25 steps passed.
- `yarn guard`: blocked once on `scripts/vps-smoke.sh` `[secret:secret-assignment]` for the line that generates the
  random admin password; a false positive (the value is random per run). Written
  like the existing `image-smoke.sh` line instead; no allow-list entry. Rerun: no blocking findings (warnings for
  `ci.yml` and `verify.mjs`, expected).

- CI `gate` (first PR run): `secrets:check` failed on this run log, which quoted the flagged line verbatim (the log
  was committed after the local guard run). Reworded; `yarn secrets:check` and `yarn guard` clean again.

## Open problems / follow-ups

- The runner image fetches Yarn through Corepack at container start for `omuser` (the build-time cache is root's), so
  every start of the app, worker and migrate job needs `repo.yarnpkg.com`. On Railway and on the VPS the services have
  egress, so it works, but it is an avoidable start-up dependency. Follow-up: set `COREPACK_HOME` to a shared
  directory and prepare Yarn at build time.

## Next steps

Spec phase 3: GHCR images with attestation and the `org.opencontainers.image.created`, `org.vereino.vault-image`,
`org.vereino.backup-image` labels, `deploy.yml`, `host-setup.sh`, `docs/ops/vps.md`.
