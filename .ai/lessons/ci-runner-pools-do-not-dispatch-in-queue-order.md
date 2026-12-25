---
title: "CI runner pools do not start queued jobs in queue order: replay a week of jobs before moving work between pools"
modules: ["platform"]
areas: ["debugging"]
topics: ["ci", "github-actions", "merge-train", "runners"]
---

# CI runner pools do not start queued jobs in queue order: replay a week of jobs before moving work between pools

**Context**: On 2026-12-25 the shard 4/12 of a merge-train batch (run 51764509281) waited three hours for a `vereino-ci` slot while shards of newer PR runs started (#2008). Over the week 2026-12-18 to 12-25, 63 % of the GitHub-hosted jobs that queued and 42 % of the server jobs that queued were overtaken by a job queued later.

**Problem**: Moving a run's jobs to the other pool looks like it frees it from the queue, but both pools are shared and neither gives a waiting job its turn. In a replay of that week, moving only the batch shards to GitHub-hosted runners made batches wait longer: 21.5 % of batches had a shard wait over 60 minutes, against 11.8 % before. GitHub's 20-job pool was already full most of the day.

**Rule**: Before you move CI jobs between the GitHub-hosted pool and the server, fetch a week of `actions/runs/{id}/jobs` and replay the change. Put every job back at its real `created_at` with its real run time (a shard runs 0.73× as long on the server), use each pool's real capacity and pick at random from the queue, not in order. First check that the replay of today's rule matches the measured waits. Then compare the wait of each run's slowest shard (median, p90, share over 60 minutes) for every run class. Starting fewer shards per run at once (`max-parallel`) does not give another run priority: the other jobs still fill the pool.

**Applies to**: `.github/workflows/ci.yml` (`integration-shard` `runs-on`), `scripts/check-ci-runners.mjs`, the repository variable `CI_SELF_HOSTED_SHARDS`, `docs/ops/ci-runners.md`.
