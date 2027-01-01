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

**Recurrence (#1868, 2026-12-22)**: with that fresh table, shards still hit the cap on `main` (runs 50943854889 shard
5, 50925152602 shard 7) and on PR #1864 (run 50951697454, shards 4 and 5), every test green. The table was not stale;
the planned load was too close to the cap. Over the 80 shard reports of eight green full `main` runs (2026-12-21/22),
a shard's measured test time ran 0.75-1.31 times its planned time; the GitHub-hosted shards (3 and up, with
`CI_SELF_HOSTED_SHARDS=2`) reached 44-46 min for 35-37 planned, while the self-hosted shards 1-2 stayed at 21-35 min.
So 36 min planned leaves no room: 1.3 times is 47 min, plus the suite's daily growth. The table was refreshed from
those eight runs (682 files, 350.5 min) and the full suite moved to twelve shards (29.2 min planned each, about 38 min
at 1.3 times). Rule of thumb: keep the planned load per shard at or below 50 / 1.3 - a few days of growth, about 33
min; raise `MAX_SHARDS` before `show <MAX_SHARDS>` passes it. Raising `MAX_SHARDS` renames only the per-shard checks
`integration (shard i/n)`; the `main` ruleset requires the aggregate `integration` check (with `gate`,
`browser-smoke` and `merge-train/verified`), so no ruleset change is needed. The earlier note here that the owner
must change the branch protection was wrong.

**Applies to**: `packages/app/.ai/qa/shard-durations.json`, `packages/app/scripts/vereino-shard-plan.mjs`,
`.github/workflows/ci.yml` (`integration-shard`), the CI stabilization step of `om-auto-fix-pr`, every agent clearing
a `merge-train-failed` label. Related: lesson `shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit`.

**Recurrence (#2194, 2027-01-01)**: ten days after #1868 the suite held 788 files and 386 min of tests (about 3.5 min
more a day), so twelve shards planned 32 min each; the GitHub-hosted shards of green `main` runs took 48-55 min per job
(47 min of Playwright time), and batch-of-one runs of PRs #2185 and #2191 hit the 50 min cap with every test green.
Over the 96 shard reports of eight green full `main` runs (2026-12-31 to 2027-01-01) the Playwright time of a shard ran
0.87-1.03 times its planned time on the server (shards 1-5, `CI_SELF_HOSTED_SHARDS=5`) and 0.82-1.39 times on
GitHub-hosted runners. Use the hosted maximum, not 1.3: a merge-train batch runs every shard on GitHub. The table was
refreshed from those runs and the full suite moved to sixteen shards (24.1 min planned, about 34 min at 1.39 times).
Refreshing from that many reports needs `node --max-old-space-size=12288` (4.2 GB of `results.json`, the default heap
runs out). Rule of thumb now: planned load per shard at or below 40 / 1.4, about 28 min; past that, refresh the table
and raise `MAX_SHARDS`.
