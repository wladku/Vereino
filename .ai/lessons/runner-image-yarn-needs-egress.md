---
title: "A one-off container of the runner image needs egress to run yarn"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["docker", "corepack", "vps", "smoke-test"]
---

# A one-off container of the runner image needs egress to run yarn

**Context**: In `scripts/vps-smoke.sh` (#945) a `yarn initialize` container on the Compose network `internal` alone
(no route out) failed with `getaddrinfo EAI_AGAIN repo.yarnpkg.com`. The runner stage runs `corepack enable` and its
build-time `yarn` as root, so Corepack's cache is root's; the image runs as `omuser`, whose first `yarn` downloads
Yarn again. Every start of the app, the worker and the pre-deploy step therefore needs `repo.yarnpkg.com`.

**Problem**: On Railway and in `deploy/vps/compose.yml` the app services also sit on an outbound network, so it works
and stays invisible, until a container without egress (or a registry outage) fails at start for a reason that has
nothing to do with the app.

**Rule**: Any container of the runner image that runs `yarn` (one-off jobs, smoke steps, new Compose services) gets an
outbound network as well as the internal one, until the image prepares Yarn for `omuser` at build time (shared
`COREPACK_HOME`); remove this rule when that lands.

**Applies to**: `Dockerfile` (runner stage), `deploy/vps/compose.yml`, `scripts/vps-smoke.sh`, `scripts/image-smoke.sh`.
