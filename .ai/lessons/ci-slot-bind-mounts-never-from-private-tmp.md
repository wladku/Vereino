---
title: "On the self-hosted CI slots, bind-mount from RUNNER_TEMP, never from /tmp, and retry a taken host port"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["self-hosted-runners", "rootless-docker", "private-tmp", "bind-mount", "port-publishing"]
---

# On the self-hosted CI slots, bind-mount from RUNNER_TEMP, never from /tmp, and retry a taken host port

**Context**: When the `vereino-ci` slots first ran full CI (#1351, 2026-12-08), `image-smoke` failed every sign-in with `POST /api/auth/login 503`, and integration shards and `perf` failed at random with `failed to set up container networking: driver failed programming external connectivity … RootlessKit PortManager.AddPort(): listen tcp4 0.0.0.0:<port>: bind: address already in use`. Both passed on `ubuntu-latest`.

**Problem**: Each slot runs with `PrivateTmp=yes`, while the rootless Docker daemon of the runner user runs outside the slot's mount namespace. `docker run -v "$(mktemp -d):/x"` hands the daemon a path that does not exist for it; Docker silently creates an empty directory owned by the rootless root, and the container user cannot write into it (here: the second-factor e-mail capture, so sign-in answered 503). Separately, the rootless daemon picks published host ports inside RootlessKit's network namespace, from the same ephemeral range the host uses for its own connections, which it cannot see; RootlessKit's listen on the host then fails. Neither shows on a hosted runner, which has one job, a shared `/tmp` and a rootful daemon.

**Rule**: In any CI job that may run on a self-hosted slot, a directory mounted into a container comes from `RUNNER_TEMP` (or the checkout), never `/tmp`, `mktemp` without `-p` or `os.tmpdir()`; copying files in (`withCopyFilesToContainer`, `docker cp`) is fine. A container that publishes a host port is started through `startWithPortRetry` (`packages/app/scripts/vereino-container-start.mjs`), or in shell retried on the same error only, as `scripts/image-smoke.sh` does.

**Applies to**: `scripts/image-smoke.sh`, `packages/app/scripts/vereino-ephemeral*.mjs`, any new Testcontainers or `docker run` in `.github/workflows/ci.yml` jobs that use the self-hosted `runs-on` expression; runbook `docs/ops/ci-runners.md` → *Shared rootless Docker*.
