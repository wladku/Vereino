---
title: "A secret reaches a Docker build only through RUN --mount=type=secret, and a fetched ref is a commit SHA"
modules: ["platform"]
areas: ["architecture", "debugging"]
topics: ["docker", "secrets", "supply-chain"]
---

# A secret reaches a Docker build only through RUN --mount=type=secret, and a fetched ref is a commit SHA

**Context**: #713 passed the private Enterprise repository token to the `Dockerfile` as the build argument
`ENTERPRISE_TOKEN` and cloned the overlay by tag. The security report #1032 flagged both (A05); #1056 moved the token to
the BuildKit secret `enterprise_token` and the ref to a full commit SHA.

**Problem**: Keeping a secret in a stage that no later stage copies from does not hide it: a build argument used in a
`RUN` stays in that stage's history, the build cache key and the provenance record (`mode=max` lists build arguments).
A tag can be moved after review, so a build by tag can ship code nobody looked at.

**Rule**: Pass a build-time secret only with `RUN --mount=type=secret,id=<id>` (left optional when the public build
does not need it) and read it from `/run/secrets/<id>` inside that one `RUN`; `yarn dockerfiles:check` fails on an `ARG`
named like a secret. Pin anything fetched during a build to a full commit SHA, fetch it by SHA (`git fetch --depth 1
<url> <sha>`) and compare `git rev-parse HEAD` to the SHA. Verify with `docker history --no-trunc` and `docker image
inspect` that the token value is absent. Railway's support for Dockerfile secret mounts is unverified: check it on a
throwaway service before relying on it.

**Applies to**: `Dockerfile`, `docker/**/Dockerfile`, `scripts/check-dockerfiles.mjs`, `.github/workflows/deploy.yml`,
`docs/ops/deploy.md`.
