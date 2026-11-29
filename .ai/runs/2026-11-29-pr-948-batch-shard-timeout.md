# Run: PR #948, a merge-train failure verdict from a cancelled batch

- **Date**: 2026-11-29
- **Trigger**: cezar task (vereino-pr workflow, om-auto-fix-pr): `merge-train/verdict` is failure on the head of PR
  #948, but the only `merge-train/batch` CI run (46291897688) shows as cancelled, not failed.
- **Issue / PR**: #944 / #948, branch `feat/issue-944-tls-gate-vps-boot-rules` (worked on a detached HEAD at its tip).

## Goal

Find out why the batch was cancelled and why the train set the failure verdict; merge `origin/main`, run `yarn verify`,
fix what fails and push a new commit so the train tries the PR again.

## Steps and findings

1. Duplicate guard: no other queued or running run of the same workflow for #948.
2. Run 46291897688 (push to `merge-train/batch`, head `a3a8103a`, 17:51 UTC): every job passed except
   `integration (shard 4/8)`, cancelled at 18:36:37 after 45:15 (`##[error]The operation was canceled.`), which is
   the job's `timeout-minutes: 45`; the aggregating `integration` job then reported failure.
3. Shard 4 log: 58 of 61 tests passed and none failed. Test 58 was `ISSUE-628-cross-club-isolation` (5.3 min), test
   59 finished at about 18:36 and test 60 was still running when the timeout struck.
4. Same shard on the `main` push run of 16:11 UTC: the same 61 tests (TEST-023 rental status through ISSUE-728), 25.5
   min of test time in total, against 35.5 min for the first 58 tests in the batch. Every test was about 1.4x slower
   (ISSUE-628 3.4 -> 5.3 min, ISSUE-525 1.0 -> 1.7 min, TEST-S01 34 -> 50 s).
5. The build before the tests was just as much slower: `Compiled successfully in 52s` in the batch shard 4 against
   37.3s in the `main` shard 4. In the PR's own runs, shard 4's runner compiled in 53s (46282568518) and 51s
   (46287677983) while shard 5 compiled the same commit in 30.1s and 41s: the runner was slow, not the code.
6. Shard 4 on `main` takes 31-41 min (41 min in three batch runs today), so a runner about 1.4x slower takes it past
   45 min. The PR's own run 46287677983 also had shard 4 cancelled at 45 min, and 46282568518 passed it in 44 min.
7. The PR's runtime changes cannot slow every request: `isKnownHost` runs only in the new `tls-ask` route, and the
   boot-env rules apply only when `RAILWAY_ENVIRONMENT_NAME` or `VEREINO_ENVIRONMENT` is set (neither in the runner).
8. Train logic: `checksState` (`scripts/merge-train-plan.mjs`) counts `cancelled` and `timed_out` as failed, and
   `judgeBatch` marks a red batch of one as culprit with no rerun, so the timeout became
   `merge-train/verdict` = failure on #948's head.
9. `git merge origin/main`: already up to date (the head already contains `aa92d0c7`).
10. `yarn verify` on the head: all 24 steps passed.

## Decisions

- No code change to the PR: nothing in it is wrong; the verdict came from a slow runner meeting a shard near its
  timeout. The new commit carries this log and a lesson, which clears the head-scoped verdict.
- The CI/train weakness is reported on the PR as a comment with the evidence above (the task asks for that), and not
  fixed here: changing `ci.yml` or the train would make #948 batch alone (BT-D05) and is out of its scope.

## Files changed

- `.ai/runs/2026-11-29-pr-948-batch-shard-timeout.md` (this log)
- `.ai/lessons/shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit.md`

## Commands and results

- `gh run view 46291897688 --json jobs`: shard 4 `cancelled` (17:51:22 -> 18:36:37), `integration` `failure`, all else
  `success`.
- `yarn verify` on the PR head (`b9194f25`, run log and lesson added): `[verify] all 24 step(s) passed`, exit 0.

## Open problems / next steps

- Shard 4 runs 31-41 min on a normal hosted runner, too close to its 45 min limit; a ninth shard or a
  rebalancing of shard 4 would remove the margin problem.
- The train could rerun a cancelled or timed-out shard once before marking a batch of one as culprit.
