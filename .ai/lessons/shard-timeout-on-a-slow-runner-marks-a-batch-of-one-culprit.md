---
title: "An integration shard that times out on a slow runner makes the train mark a batch of one as culprit"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["ci", "merge-train", "integration-tests", "shard", "timeout", "runner"]
---

# An integration shard that times out on a slow runner makes the train mark a batch of one as culprit

**Context**: PR #948 (2026-11-29) got `merge-train/verdict` = failure ("broke a batch on its own") from the
`merge-train/batch` CI run 46291897688, which GitHub shows as cancelled. No test failed: `integration (shard 4/8)`
passed 58 of its 61 tests and hit `timeout-minutes: 45` (`##[error]The operation was canceled.`, 45:15 after start),
and the aggregating `integration` job reported failure. Shard 4 ran the same 61 tests as on `main`, where it takes
31-41 min, but every test ran about 1.4x slower, and so did the build before the tests (`Compiled successfully in 52s`
against 37.3s on `main`). In the PR's own CI runs 46282568518 and 46287677983, shard 4's runner compiled in 51-53s
while shard 5's compiled the same commit in 30-41s: the runner was slow, not the code.

Second occurrence, PR #2185 (2027-01-01): batch-of-one run 53099186268 tested exactly the PR head (empty tree diff),
and `integration (shard 3/12)` stopped at the Playwright global timeout, not the job timeout:
`Timed out waiting 3000s for the test suite to run`, `79 passed (50.0m)`, `4 did not run`, `results.json` with
0 unexpected. The 66 tests it shared with the PR's own green run took 40.0 min against 20.9 min (every test about 2x),
and that runner compiled in 97s against 44s on the PR's runs.

Third occurrence, PR #2191 (2027-01-01, docs only): batch-of-one run 53149934514, `integration (shard 4/12)` stopped
at `Timed out waiting 3000s for the test suite to run` with `77 passed (50.0m)`, `3 did not run`. This time every
shard of the batch ran 39-57 min, and the latest green `main` push run 53140693699 already took 48-50 min on shards
7, 9, 10 and 12: the suite itself is close to the cap, so the margin a slow runner needs is gone.

**Problem**: `checksState` in `scripts/merge-train-plan.mjs` counts `cancelled` and `timed_out` as failed, and
`judgeBatch` marks a red batch of one as culprit at once, with no rerun. A shard close to its timeout therefore turns
a slow hosted runner into a failure verdict on an innocent PR, and the train skips it until someone pushes a new commit.
The run looks cancelled, not failed, which hides the cause.

**Rule**: When a batch run is cancelled or red with no failing test, open the cancelled shard's log before you blame the
PR: find `The operation was canceled.` (job timeout) or `Timed out waiting 3000s for the test suite to run` (Playwright
global timeout) and the job's duration against `timeout-minutes`, compare the shard's test
list and per-test times with the same shard on a `main` push run, and compare the `Compiled successfully in` time of
that runner with the other shards of the same run. Uniformly slower tests plus a slower compile mean a slow runner:
report it on the PR as a train/CI capacity problem and push a new commit to clear the verdict, rather than changing the PR.
A shard that passes in more than about 40 min on `main` needs another shard (the `ci.yml` comment above
`integration-shard`).

**Applies to**: `.github/workflows/ci.yml` (`integration-shard`, `timeout-minutes`), `scripts/merge-train-plan.mjs`
(`checksState`, `judgeBatch`), the CI stabilization step of `om-auto-fix-pr`, every agent clearing a
`merge-train-failed` label.
