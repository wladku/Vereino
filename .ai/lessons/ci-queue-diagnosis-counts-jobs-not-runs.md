---
title: "Diagnose a CI queue by counting jobs, not runs, and read startup_failure annotations on the run page"
modules: ["platform"]
areas: ["debugging"]
topics: ["ci", "github-actions", "merge-train", "runners"]
---

# Diagnose a CI queue by counting jobs, not runs, and read startup_failure annotations on the run page

**Context**: On 2026-12-08 the owner saw 26 `CI` runs marked `queued`. `gh run list --status in_progress` showed one run with 3 running jobs, so it looked as if GitHub ran almost nothing. Counting the jobs of every unfinished run showed exactly 20 `in_progress` jobs, which is the GitHub Free limit, and 182 `queued` jobs. A run stays `queued` while one of its jobs waits, even when its other jobs are running. Several "queued" `main` runs had every job done except the final `integration` aggregator, which was still waiting for a slot. In the same session the `Merge train` showed one `startup_failure` per label event. Neither the API nor `gh run view` gives the reason ("likely failed because of a workflow file issue"). The public run page's annotation does: "GitHub restricts `pull_request_target` on public repositories by default."

**Problem**: A run's status hides how many of its jobs are running, so you misjudge whether runners are missing (wrong labels, no self-hosted runner) or just saturated. A `startup_failure` with no check runs looks like broken YAML, but it can also be a GitHub policy that has nothing to do with the file.

**Rule**: To diagnose a stalled queue, list the jobs of every `queued` and `in_progress` run (`gh api repos/<repo>/actions/runs/<id>/jobs`) and count them by status. 20 running jobs means the hosted cap is full, and the fix is fewer jobs or the self-hosted switch (`docs/ops/ci-runners.md`), not a runner label. For a `startup_failure`, read the annotation on `https://github.com/<repo>/actions/runs/<id>` before you change the workflow. Never add a `pull_request_target` trigger (S14.2): GitHub refuses it on this public repository.

**Applies to**: `.github/workflows/*.yml`, `scripts/merge-train.mjs`, CI stall reports, `docs/ops/ci-runners.md`.
