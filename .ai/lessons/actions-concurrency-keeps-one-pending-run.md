---
title: "A GitHub Actions concurrency group keeps one pending run: cancel-in-progress false still drops runs"
modules: ["platform"]
areas: ["architecture", "debugging"]
topics: ["github-actions", "concurrency", "ci", "deploy", "workflows"]
---

# A GitHub Actions concurrency group keeps one pending run: cancel-in-progress false still drops runs

**Context**: The VPS deploy (`.github/workflows/deploy.yml`, #955) builds a release image and the staging status
`vereino/deploy-staging` of a commit only after `CI` on `main` succeeded for it; production deploys a tag only when its
commit has that status. The review of #958 found three ways a release commit loses it (#967): `CI` on `main` ran with
`cancel-in-progress: true`, the staging job's group (`cancel-in-progress: false`) replaced a waiting job with a newer
one, and an image finishing out of order made the host refuse the older commit.

**Problem**: `cancel-in-progress: false` only protects the run in progress. GitHub keeps at most one pending run or job
per concurrency group, so a third arrival cancels the second while it waits. Setting `cancel-in-progress` to false is
therefore not enough when every run of the group must finish.

**Rule**: When each run matters (a per-commit artifact, status or deploy), give each run a group of its own
(for example `format('ci-main-{0}', github.sha)` on `main`) and keep the shared group only where dropping a waiting
run is acceptable. Then give the step that can still be dropped an explicit, owner-only recovery path instead of
relying on a rerun (a rerun of a refused or replaced deploy fails the same way).

**Applies to**: `.github/workflows/ci.yml` concurrency, `.github/workflows/deploy.yml` (`deploy-staging`,
`restage-staging`, `deploy-production`), any workflow whose later job reads a per-commit status.
