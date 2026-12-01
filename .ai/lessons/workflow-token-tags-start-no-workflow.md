---
title: "A tag or push made with GITHUB_TOKEN starts no workflow: dispatch the follow-up with --ref"
modules: ["platform"]
areas: ["architecture", "debugging"]
topics: ["github-actions", "release-please", "workflow-dispatch", "deploy"]
---

# A tag or push made with GITHUB_TOKEN starts no workflow: dispatch the follow-up with --ref

**Context**: #955 (VPS spec phase 3) needed the production deploy to start on a release tag `vX.Y.Z`. The tags are
created by release-please in `.github/workflows/release.yml` with the workflow's own `GITHUB_TOKEN`; the same reason
already leaves the release pull request without a CI run (`docs/ops/github-settings.md` section 7).

**Problem**: GitHub starts no workflow for an event caused by `GITHUB_TOKEN` (push, tag, pull request, release), so a
deploy workflow on `push: tags: ['v*']` or `release: published` never runs for a release-please tag, and nothing
fails visibly. `workflow_run` does not help either: a job with an `environment` in a `workflow_run` run records its
deployment against the default branch's tip, not the commit that was built.

**Rule**: Let the workflow that made the tag start the follow-up with `gh workflow run <file> --ref <tag> -f …`
(`workflow_dispatch` is the one event `GITHUB_TOKEN` may start; the job needs `actions: write`). `--ref <tag>` makes
`github.ref` the tag, so an environment can restrict deployments to tags. Keep `push: tags` as well for tags a person
pushes. When a later job needs to know what a `workflow_run` run built and deployed, record it yourself on the right
commit (a commit status with the digest, `vereino/deploy-staging`) instead of reading GitHub's deployment records.

**Applies to**: `.github/workflows/release.yml`, `.github/workflows/deploy.yml`, any workflow chained after one that
pushes, tags or opens pull requests with `GITHUB_TOKEN`.
