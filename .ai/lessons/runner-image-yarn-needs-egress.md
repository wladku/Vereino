---
title: "A one-off container of the runner image needed egress to run yarn (fixed in #961)"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["docker", "corepack", "vps", "smoke-test"]
---

# A one-off container of the runner image needed egress to run yarn (fixed in #961)

**Context**: In `scripts/vps-smoke.sh` (#945) a `yarn initialize` container on the Compose network `internal` alone
(no route out) failed with `getaddrinfo EAI_AGAIN repo.yarnpkg.com`. The runner stage ran `corepack enable` and its
build-time `yarn` as root, so Corepack's cache was root's (`~/.cache/node/corepack`); the image runs as `omuser`, whose
first `yarn` downloaded Yarn again. Every start of the app, the worker and the pre-deploy step therefore needed
`repo.yarnpkg.com`.

**Problem**: On Railway and in `deploy/vps/compose.yml` the app services also sit on an outbound network, so it worked
and stayed invisible, until a container without egress (or a registry outage) failed at start for a reason that had
nothing to do with the app.

**Fixed** (#961): the runner stage sets `COREPACK_HOME=/usr/local/share/corepack`, runs `corepack install` there at
build time and makes it world-readable, then sets `COREPACK_ENABLE_NETWORK=0`, so a Yarn missing from that home fails at
once instead of reaching the registry. `scripts/image-smoke.sh` runs the pre-deploy, first setup, worker and one app
start on an `--internal` network, and `scripts/vps-smoke.sh` runs its one-off containers on `internal` alone.

**Rule**: A Docker stage that runs a tool as a non-root user prepares that tool's caches at build time in a location
that user reads (a shared `COREPACK_HOME`, not root's home), and a start that may not download anything says so in the
environment (`COREPACK_ENABLE_NETWORK=0`). Prove "starts without egress" with an `--internal` network: an internal
network cannot publish a port, so check the service from inside its container (`docker exec … node -e "fetch(…)"`).

**Applies to**: `Dockerfile` (runner stage), `deploy/vps/compose.yml`, `scripts/vps-smoke.sh`, `scripts/image-smoke.sh`.
