# Run: PR #2191 merge-train-failed (issue #2189)

- **Date**: 2027-01-01
- **Trigger**: Cezar `vereino-pr` run (om-auto-fix-pr): the merge train set `merge-train/verdict` = failure on head
  `a62841f9e` of PR #2191 ("broke a batch on its own") and labelled it `merge-train-failed`.
- **Issue / PR / branch**: #2189 / #2191 / `docs/issue-2189-quick-poll-in-thread` (worked on a detached HEAD, pushed
  with `git push origin HEAD:docs/issue-2189-quick-poll-in-thread`)

## Steps

1. Duplicate guard: no other queued or running run for #2191 or #2189.
2. Train log (run 53156533808): `batch af639b7 on main 494405d: #2191@a62841f`, then
   `dropped batch af639b7: #2191 is red alone`. The batch held only this PR, whose base is the current `main`.
3. Batch CI run 53149934514: only `integration (shard 4/12)` failed, plus the aggregating `integration` job. Shard 4
   log: `##[error]Timed out waiting 3000s for the test suite to run`, `77 passed (50.0m)`, `3 did not run`. No test
   failed: the shard hit the 50-minute Playwright global timeout (`PW_GLOBAL_TIMEOUT_MINUTES`).
4. The PR is docs only (a spec, its changelog file, three HTML/PNG mockups, a run log): it cannot change any
   integration test's run time.
5. Shard job durations in the batch run: 39-57 min on all twelve shards. On the latest green `main` push run
   53140693699: 35-38 min for eight shards, but 48-50 min for shards 7, 9, 10 and 12. The suite is close to the
   50-minute cap on ordinary runners, so a somewhat slow runner tips one shard over it.
6. `git merge origin/main` → `Already up to date` (`main` is an ancestor of the PR head).

## Decisions

- No change to the spec: nothing in it caused the failure. This commit (run log + lesson occurrence) is the new commit
  the train needs to pick the PR up again.
- No local integration test run: the push adds or edits no test and no code, and the failed shard named no failing
  test.
- The shard capacity (several shards near 50 min on `main`) is CI work outside this PR; reported on the PR as a
  follow-up instead of changing `ci.yml` here.

## Files changed

- `.ai/runs/2027-01-01-pr-2191-merge-train-failed.md` (this log)
- `.ai/lessons/shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit.md` (third occurrence)

## Commands and results

- `gh run view 53156533808 --log` → `dropped batch af639b7: #2191 is red alone`
- `gh run view 53149934514 --log-failed` → `Timed out waiting 3000s for the test suite to run`, `77 passed (50.0m)`,
  `3 did not run`
- `git merge --no-edit origin/main` → `Already up to date.`

## Open problems / next steps

- The train rebuilds a batch with the new head. Shards 7, 9, 10 and 12 already run 48-50 min on `main`; the suite
  needs more shards or a rebalance (`ci.yml`, comment above `integration-shard`) before this recurs.
