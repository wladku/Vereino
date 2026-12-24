# Run: PR #1935 after its merge-train batch failed (#1934)

- **Trigger:** cezar `vereino-pr` run; PR #1935 carries `merge-train-failed` (`merge-train/verdict` = failure on `03a7588a9`, "broke a batch on its own").
- **Issue / PR / branch:** #1934 / #1935 / `feat/issue-1934-bulk-sheet-club-office-reason` (worked on a detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for #1935/#1934.
2. Read the batch: verdict status points at batch commit `acfb7ecd0` (`merge-train: batch #1935`, base `69069e739`), CI run 51442322147. Failed jobs: `integration (shard 11/12)` and the aggregate `integration` (fails because a shard failed). Shards 1–10 and 12 passed.
3. Cause: shard 11 ran 28 of its 73 tests, all 28 passed (activities, club_core, club_documents, communication), then at 22:37:03 the job logged `##[error]The runner has received a shutdown signal. This can happen when the runner service is stopped, or a manually started runner is canceled.` and `##[error]The operation was canceled.` No test failed; the runner was lost (infrastructure). The PR touches only `people` (bulk sheet reason, TEST-FI08), which does not run in shard 11.
4. Merged `origin/main` (`6995eda4f`) into the PR head without conflicts; the PR's own diff against main is unchanged (8 files).
5. Local checks (results below), then pushed the merge so the train sees a new head and retries.

## Decisions

- No code change: the failure is not caused by the PR, and a new commit is what the train needs to try the PR again. Never re-run or set the train's statuses by hand.

## Commands and results

- `yarn test:integration:vereino --filter TEST-FI08` on the merged head: `1 passed (2.4m)`.
- `yarn verify` on the merged head: `[verify] all 28 step(s) passed`.
- `yarn guard` (compared with `6995eda4f`): no blocking findings.

## Open problems / next steps

- The merge train picks the PR up again on the new head; nothing else is owed by this run.
