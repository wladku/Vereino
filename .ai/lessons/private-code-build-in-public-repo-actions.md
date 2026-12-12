---
title: "A build of closed code in this public repository's Actions keeps it out of logs, build records, caches and attestations"
modules: ["platform"]
areas: ["architecture"]
topics: ["github-actions", "docker", "enterprise", "ghcr", "supply-chain"]
---

# A build of closed code in this public repository's Actions keeps it out of logs, build records, caches and attestations

**Context**: #1520 builds the Enterprise overlay image (private `wladku/vereino-enterprise` sources) in
`.github/workflows/enterprise-staging-image.yml` of the public `wladku/Vereino`. Keeping the token out of the build
(lesson `docker-build-secrets-use-secret-mounts`) is not enough: the closed code itself can leave through the run.

**Problem**: Everything a run of a public repository produces is public. `docker/build-push-action` with its defaults
prints every `RUN` step's output in plain progress (`next build` lists every route, `yarn generate` names modules),
uploads a build record artifact (`.dockerbuild`, full logs and build inputs) and a job summary. A GitHub Actions cache
written on `main` can be restored by a pull request's workflow, also from a fork. `actions/attest-build-provenance`
writes to the public repository's attestations and the public transparency log, and a GHCR package created by the
workflow is only as private as its visibility setting.

**Rule**: A workflow here that handles closed code: runs the build with `BUILDKIT_PROGRESS=quiet` (the pinned
build-push-action passes no `--progress`; checked 2026-12-12 that a failing step then prints only the Dockerfile line
and the error, no step output), sets `DOCKER_BUILD_SUMMARY`, `DOCKER_BUILD_RECORD_UPLOAD` and
`DOCKER_BUILD_CHECKS_ANNOTATIONS` to `false`, `provenance: false` and `sbom: false`, writes no Actions cache (`cache-to`
none; reading the public image's scope is fine), attests nothing, checks out the sources under a folder `.dockerignore`
excludes and deletes it after the build, runs only on `workflow_dispatch` or `workflow_run` of `main` (never
`pull_request`), keeps its token in an environment limited to `main`, and reads the package's visibility through the
API before the build and before a mutable tag moves, failing unless it is `private`.

**Applies to**: `.github/workflows/enterprise-staging-image.yml`, any later workflow that builds or tests
`@vereino/enterprise` in this repository; `docs/ops/deploy.md` → *Enterprise image for Railway staging*.
