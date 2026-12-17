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
If the table is stale, refresh it from the latest green full `main` push run. Download all nine
`playwright-report-shard-*` artifacts and run
`node scripts/vereino-shard-plan.mjs update <each shard's results.json>` from `packages/app`, then check
`show 9`. Use the reports of one run only: `update` sums the times of every report it gets, so two runs double every
file. Then run the files that did not run locally. A planned load above about 40 min per shard needs another shard
(the `ci.yml` comment above `integration-shard`).

**Applies to**: `packages/app/.ai/qa/shard-durations.json`, `packages/app/scripts/vereino-shard-plan.mjs`,
`.github/workflows/ci.yml` (`integration-shard`), the CI stabilization step of `om-auto-fix-pr`, every agent clearing
a `merge-train-failed` label. Related: lesson `shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit`.
