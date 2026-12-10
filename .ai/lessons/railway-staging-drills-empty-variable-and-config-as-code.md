---
title: "On Railway an empty variable is ignored and the root railway.toml builds every repo service; drill with an image source"
modules: ["platform"]
areas: ["debugging"]
topics: ["railway", "staging", "restore-drill", "eng-test-13"]
---

# On Railway an empty variable is ignored and the root railway.toml builds every repo service; drill with an image source

**Context**: Phase E4 exit gate on the Railway staging (#855, 2026-12-06). ENG-TEST-13 set the app's `DATABASE_URL`
to `""` through the GraphQL `variableUpsert`; the call answered `true`, but the variable kept its
`${{Postgres.DATABASE_URL}}` reference and the deploy succeeded normally. The restore drill then created a temporary
service from the repository with `dockerfilePath: docker/backup/Dockerfile` (and later `RAILWAY_DOCKERFILE_PATH`):
both builds used the root `Dockerfile`, because the root `railway.toml` (config as code, still read until
2027-01-01) sets `dockerfilePath = "Dockerfile"` for every service built from the repository.

**Problem**: Both failures look like success at the API: `variableUpsert` returns `true`, the deployment ends
`SUCCESS`. A test that trusts them proves nothing (the ENG-TEST-13 deploy would have been recorded as "passed" with a
healthy URL), and a drill service silently runs the app image without `pg_dump` or `age`.

**Rule**: After changing a Railway variable for a test, read it back with `variables(…, unrendered: true)` before
deploying. For "an empty database URL" remove the variable (`variableDelete`); the boot check treats missing and
blank the same. A temporary job on Railway built from this repository gets the app's `Dockerfile` whatever the
service settings say; give it an image source pinned by digest (`node:24-alpine@sha256:…`), install the tools with
`apk`, and fetch the real scripts from `raw.githubusercontent.com` at a pinned commit. The staging project token
cannot open `railway ssh`, and the API has no TCP-proxy create, so a dump runs inside staging (see
`docs/ops/restore-drills.md`, drill 2026-12-06).

**Second occurrence** (#1326, 2026-12-08): the staging `vault` service, Dockerfile path `docker/vault/Dockerfile`
(also with a leading `/`, also as `RAILWAY_DOCKERFILE_PATH`), built the root `Dockerfile` on four deploys and
restarted forever on the app's boot check. A long-lived service whose image is not the root `Dockerfile` gets a
**Root Directory** holding a self-contained `Dockerfile` (its `COPY` sources inside that directory, built locally
the same way: `docker build docker/vault`): Railway uploads only that directory, so neither the root `Dockerfile`
nor the root `railway.toml` is in reach. An image that needs files from elsewhere (`docker/backup/Dockerfile`) cannot
use it (#1328). Whatever the settings, read the build log: the expected base image must appear.

**Applies to**: `docs/ops/backups.md` restore drill, `docs/ops/restore-drills.md`, ENG-TEST-08…13 on any Railway
environment, `railway.toml`, `railway.backup.toml`, `docker/vault/Dockerfile`, `docs/ops/deploy.md`
(*Railway service settings*), `docs/ops/key-store.md` (*Setup*).
