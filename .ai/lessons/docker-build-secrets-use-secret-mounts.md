---
title: "No secret enters a Docker build; private sources come in as a named build context, and a fetched ref is a commit SHA"
modules: ["platform"]
areas: ["architecture", "debugging"]
topics: ["docker", "secrets", "supply-chain", "railway"]
---

# No secret enters a Docker build; private sources come in as a named build context, and a fetched ref is a commit SHA

**Context**: #713 passed the private Enterprise repository token to the `Dockerfile` as the build argument
`ENTERPRISE_TOKEN` and cloned the overlay by tag. The security report #1032 flagged both (A05); #1056 moved the token to
the BuildKit secret `enterprise_token` and the ref to a full commit SHA. On 2026-12-03 Railway refused the whole
Dockerfile: `flag '--mount=type=secret,id=enterprise_token' is missing a type=cache argument (other mount types are not
supported)`, so staging stopped deploying.

**Problem**: A build argument used in a `RUN` stays in the stage history, the build cache key and the provenance record.
A secret mount keeps it out of those, but Railway rejects every mount type except `cache` at validation time, before
anything builds. A tag can be moved after review, so a build by tag can ship code nobody looked at.

**Rule**: Keep secrets out of the Docker build entirely. Fetch private sources outside Docker, on the machine or CI job
that builds, at a full commit SHA (`git fetch --depth 1 <url> <sha>`, compare `git rev-parse HEAD`, drop `.git`), and
pass the folder as a named build context that replaces an empty stage of the same name (`--build-context
<stage>=<dir>`). `yarn dockerfiles:check` fails on an `ARG` named like a secret and on any `RUN --mount` but
`type=cache`. Check a Dockerfile change against Railway's builder before merging while staging deploys from Railway.
The fetch outside Docker hands the token to git through its environment (`GIT_CONFIG_COUNT=1`,
`GIT_CONFIG_KEY_0=http.extraHeader`, `GIT_CONFIG_VALUE_0=…`), never as `git -c …` or a URL: any user of a shared build
machine reads a command line with `ps` (#1264). Every image `deploy.yml` builds is listed in `DOCKERFILES` of
`scripts/check-dockerfiles.mjs`; the key store missed it until #1264.

**Applies to**: `Dockerfile`, `docker/**/Dockerfile`, `scripts/check-dockerfiles.mjs`, `.github/workflows/deploy.yml`,
`docs/ops/deploy.md`.
