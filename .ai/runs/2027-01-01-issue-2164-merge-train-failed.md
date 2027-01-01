# Run: PR #2185 merge-train-failed (issue #2164)

- **Date**: 2027-01-01
- **Trigger**: Cezar `vereino-pr` run (om-auto-fix-pr): the merge train set `merge-train/verdict` = failure on head
  `22cdb84a5` of PR #2185 ("broke a batch on its own") and labelled it `merge-train-failed`.
- **Issue / PR / branch**: #2164 / #2185 / `feat/issue-2164-coach-screens-new-app-style`

## Steps

1. Duplicate guard: no earlier queued or running run for #2185.
2. Read the train comment and the statuses of the head: the verdict points at batch commit `764d139` (batch of one,
   base `8be6c3a` = current `main`). CI run 53099186268: only `integration (shard 3/12)` failed, plus the aggregating
   `integration` job.
3. Shard 3 log: `##[error]Timed out waiting 3000s for the test suite to run`, `79 passed (50.0m)`, `4 did not run`.
   Its `results.json`: 0 unexpected, 0 flaky. No test failed: the shard hit the 50-minute Playwright global timeout
   (`PW_GLOBAL_TIMEOUT_MINUTES`).
4. `git diff 764d139 origin/feat/issue-2164-coach-screens-new-app-style` is empty: the batch tested exactly the PR
   head, whose own CI run 53093484103 passed every shard (shard 3 job 36 min, 88 tests).
5. Per-test comparison of shard 3, PR run against batch run, over the 66 tests both ran: 20.9 min against 40.0 min of
   test time, every test about 2x slower (for example TEST-VD13 36 s → 78 s, TEST-031 31 s → 72 s, TEST-K03
   31 s → 72 s, none of them touched by this PR). The batch runner of shard 3 compiled in 97 s, shard 4 of the same
   run in 67 s, both shards of the PR run in 44 s. On `main` push runs shard 3 takes 35-39 min as a job.
6. Conclusion: a slow hosted runner, not a defect in the PR (lesson
   `shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit`, second occurrence added there).
7. `main` is already an ancestor of the PR head; nothing to merge.

## Decisions

- No code or test change: the PR's tests pass on its own head and the failing shard named no test. Changing the PR
  would not address the cause. This commit (run log + lesson evidence) is the new commit the train needs to pick the
  PR up again.
- No integration test run locally: this push adds or edits no test and no code, and the failed shard named no failing
  test.

## Files changed

- `.ai/runs/2027-01-01-issue-2164-merge-train-failed.md` (this log)
- `.ai/lessons/shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit.md` (second occurrence, the Playwright
  global-timeout variant)

## Commands and results

- `gh run view 53099186268 --job 164428116898 --log` → `Timed out waiting 3000s for the test suite to run`,
  `79 passed (50.0m)`, `4 did not run`
- `results.json` of artifact `playwright-report-shard-3` → stats `expected 79, skipped 4, unexpected 0, flaky 0`
- `git diff --stat 764d139 origin/feat/issue-2164-coach-screens-new-app-style` → empty
- `yarn lessons:check` → `Lessons catalog is valid`; `yarn guard` → `No blocking findings.`

## Open problems / next steps

- The train will rebuild a batch with the new head. If shard 3 times out again with no failing test, the shard plan
  needs another shard (`ci.yml`, comment above `integration-shard`); that is CI capacity work outside this PR.
