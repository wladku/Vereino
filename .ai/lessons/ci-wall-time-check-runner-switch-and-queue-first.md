---
title: "Before reading a CI wall time, check where the jobs ran and how long they queued"
modules: ["platform"]
areas: ["testing", "architecture"]
topics: ["ci-runners", "merge-throughput", "measurement"]
---

# Before reading a CI wall time, check where the jobs ran and how long they queued

**Context**: #1039 reported a CI p50 of 62 min "after self-hosted runners (#834)" and nine shards (#1010), and asked which capacity lever to choose next. On 2026-12-02 the measurement found that `CI_SELF_HOSTED` was unset, no runner was registered, and the `vereino-ci` user did not exist. Every job had run on `ubuntu-latest`. Over 20 PR runs, jobs waited 7,057 min for a runner and ran for 5,228 min. A run's wall time from `updatedAt − startedAt` showed neither fact.

**Problem**: A run's wall time mixes three things: waiting for a runner, the job's own work, and how many other PR runs overlap it. A merged PR that adds a lever, such as runners, a variable or a setup script, says nothing about whether the lever is switched on. Reading the wall time alone credits or blames a lever that never ran. GitHub Free caps a public repository at 20 concurrent hosted jobs, and one full Vereino PR run has 19–20 jobs, so any overlap between PR runs turns into queue time.

**Rule**:
- Before judging a CI-capacity lever, check that it is live: `gh variable list`, `gh api repos/<repo>/actions/runners`, and the job's `runner_name` or `labels` in the jobs API.
- Then measure per job, never only per run: wait = `started_at − created_at`, run = `completed_at − started_at`.
- Compute run wall time as the last job's `completed_at` minus the run's `created_at`. `updated_at` moves after the run ends.
- When the waits outweigh the run times, the lever is runner capacity, not test speed.

**Applies to**: MT-AC-01 of `.ai/specs/implemented/2026-11-18-merge-throughput.md`, `docs/ops/ci-runners.md`, `.github/workflows/ci.yml`, and any CI-time measurement or close-out.
