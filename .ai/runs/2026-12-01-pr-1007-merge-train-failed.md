# Run: PR #1007 back onto the merge train (merge-train-failed)

- **Date:** 2026-12-01
- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1007 (issue #1006), which carried `merge-train-failed`.
- **Branch:** `fix/reschedule-notice-heading` (worked on a detached HEAD at `origin/fix/reschedule-notice-heading`, pushed with `git push origin HEAD:fix/reschedule-notice-heading`).

## Goal

Find why the merge train marked #1007 `merge-train/verdict = failure` ("broke a batch on its own"), fix the cause on the PR branch, bring the branch up to date with `main` and leave it merge-ready. Never merge.

## Steps

1. Duplicate guard: no other queued/running run for PR 1007 created before this one.
2. Read the verdict status: target was train build commit `4bb2860b` (batch #1007, suspects #1007 and #1008).
3. Check runs on `4bb2860b`: every job green except `integration (shard 4/8)` = cancelled, which failed the `integration` aggregate.
4. Shard 4 log: Playwright finished with `1 skipped, 64 passed (40.0m)` at 21:17:09, the ephemeral stack stopped at 21:17:11, then `##[error]The operation was canceled.` The job started at 20:32:03, so it hit the 45-minute `timeout-minutes` of the integration job in `.github/workflows/ci.yml` during teardown. No test failed.
5. Classification: infra / time budget (shard 4 is near its 45-minute limit), not a defect of this PR. The PR touches only the communication thread heading (no shard-4 test reads it); `grep` of `packages/app/.ai/qa/tests` finds no test asserting `communication.message.system` or the thread system-message testids. Open issue #1009 ("ci: integration shard 4 runs at its 45 min timeout") already tracks the shard budget, so no new follow-up was filed.
6. Reviewed the PR diff (heading key chosen by `systemMessageHeadingKey`, pl/en catalog entries, unit test): correct and in scope; no findings.
7. Merged `origin/main` (clean, no conflicts) as a signed-off merge commit; the new head clears the train's skip.
8. Ran `yarn verify` on the merged tree.

## Decisions

- No code change: the failure is the shard-4 time budget, tracked by #1009; changing shard balancing or job timeouts is outside this PR's scope.
- A new commit (the `main` merge) is what the train needs to retry the PR.

## Files changed

- `.ai/runs/2026-12-01-pr-1007-merge-train-failed.md` (this log)
- merge of `main` (no conflict resolution)

## Commands and results

- `gh api repos/wladku/Vereino/commits/4bb2860b…/check-runs` — only `integration (shard 4/8)` cancelled.
- `gh run view 46738729200 --job 142969781592 --log` — `64 passed (40.0m)`, then `The operation was canceled.`
- `yarn verify` on the merged tree — `[verify] all 25 step(s) passed`.

## Open problems / next steps

- #1009: shard 4 needs rebalancing or a higher budget, or later trains may cancel it again.
- The merge train retries #1007 on its new head.
