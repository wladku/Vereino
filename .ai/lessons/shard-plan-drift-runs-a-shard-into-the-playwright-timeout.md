---
title: "A stale shard duration table runs one integration shard into the Playwright global timeout"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["ci", "merge-train", "integration-tests", "shard", "timeout", "shard-durations"]
---

# A stale shard duration table runs one integration shard into the Playwright global timeout

**Context**: PR #1685 (2026-12-17) got `merge-train-failed` from CI run 49987532833: `integration (shard 6/9)` printed
`Timed out waiting 3000s for the test suite to run`, `84 passed (50.0m)` and `9 did not run`; no test failed. The same
shard took 37 min in total on the `main` push run 49980967234 before it. `packages/app/.ai/qa/shard-durations.json` was
last refreshed on 2026-12-04 (#1157): 20 of the 65 files that ran in shard 6 were missing from it and were weighed
at the mean of the known files (about 30 s) while they took 38-60 s each. Shard 6 held about 35 min of tests against
24 planned. The PR's three new spec files changed the longest-first plan, so the files moved between shards. The
PR's code slowed nothing down.

**Problem**: `planShards` in `packages/app/scripts/vereino-shard-plan.mjs` weighs every file the table does not know at
the mean. As features land, the unknown files pile up and the plan drifts. Any PR that adds or removes a spec file
reshuffles the plan, so whichever shard collects the underweighted files runs into the 50 min Playwright global
timeout (`PW_GLOBAL_TIMEOUT_MINUTES`). This happens before the job's 90 min `timeout-minutes`, and the train blames
the innocent PR.

**Rule**: When a shard ends with `Timed out waiting 3000s for the test suite to run` and `N did not run` with no failing
test, compare the per-file times of its tests with `shard-durations.json` (missing files, files far over their entry).
If the table is stale, refresh it from the latest green full runs (`main` pushes and `merge-train/batch` pushes).
Download every `playwright-report-shard-*` artifact of at least three such runs and run
`node scripts/vereino-shard-plan.mjs update <every results.json of those runs>` from `packages/app`, then check
`show <shard count>` (`MAX_SHARDS` in `scripts/ci-scope.mjs`). Since #1705 `update` averages each file over the
reports that hold it, so several runs give its mean. Then run the files that did not run locally. A planned load
above about 32 min per shard needs another shard (the `ci.yml` comment above `integration-shard`).

**Recurrence (#1705, 2026-12-17)**: the same day, right after the refresh above, shard 6 of train batch run
50030743558 hit the cap again (`83 passed (50.0m)`, `2 did not run`). A table from one run is noisy: a file's time
varies a lot between runs and runners, so the green `main` run that used the fresh table (50030690311) planned 31.4
min per shard and measured 25.5-45.9. Over six full runs (283-329 min of tests each), a plan from one run's table put
up to 47.2 min on its worst shard in another run; a plan from the mean of the other runs put at most 37.7 min there
with nine shards and 34.7 with ten. So the table now averages several runs, and the suite runs on ten shards (31 min
planned each), leaving room for a slower runner (the issue saw up to 341 min for the same 744 tests).

**Recurrence (PR #1856, 2026-12-21)**: four days after #1705, shard 7/10 of run 50851544581 hit the cap
(`90 passed (50.0m)`, `2 did not run`): its files took 48.2 min against 30.3 planned. Seven of them were missing from
the table, and they took 22-81 s each. Refreshed from the 60 shard reports of six green full runs of 2026-12-21: 678
files, 358.8 min, 35.9 min planned per shard on ten. Leave-one-out over those six runs put at most 39.3 min on the
worst of ten shards (36.1 on eleven), so ten stayed. The suite grows about 12 min of tests a day. Expect the table to
need a refresh about weekly, and the shard count to need raising once the planned load passes about 40 min.
Raising `MAX_SHARDS` renames the required checks `integration (shard i/n)`, so the owner must change the branch
protection settings in the same change.

**Applies to**: `packages/app/.ai/qa/shard-durations.json`, `packages/app/scripts/vereino-shard-plan.mjs`,
`.github/workflows/ci.yml` (`integration-shard`), the CI stabilization step of `om-auto-fix-pr`, every agent clearing
a `merge-train-failed` label. Related: lesson `shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit`.
