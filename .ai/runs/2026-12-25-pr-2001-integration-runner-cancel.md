# Run: PR #2001 — merge-train-failed, required check `integration` failed

- **Trigger:** cezar `vereino-pr` run (label `merge-train-failed` on #2001), skill `om-auto-fix-pr`.
- **Issue / PR:** #1982 / #2001. **Branch:** `fix/issue-1982-accept-handover-off-screen-375px` (worked on a detached HEAD).

## Steps

1. Duplicate guard: no other queued or running run for #2001 or #1982 created earlier than this one.
2. PR checks: head repository is this repository (no fork); state open, mergeable.
3. Base: `origin/main` (`7eee7848f`) is already an ancestor of the PR head `92ebc73aa`, so no merge of `main` was needed.
4. Failure analysis (run 51784430269, attempt 1): both `integration (shard 1/2)` and `(shard 2/2)` ran on the
   self-hosted pool and stayed queued from 12:23 to 12:55 UTC without one executed step, then were cancelled; the
   aggregating `integration` job failed on `SHARDS_RESULT=cancelled`. Every self-hosted runner was busy with other
   runs at the time. Classification: infra (no runner), not a code or test failure. The owner re-ran the run (attempt 2,
   13:05 UTC).
5. Local proof: `yarn test:integration:vereino --filter TEST-046` on `92ebc73aa` → `2 passed (3.7m)`.

## Decisions

- No code change: the failing check never executed a test, and the test the PR changes passes locally.
- Only this run log is committed, which gives the train a new head with a fresh CI run.

## Files changed

- `.ai/runs/2026-12-25-pr-2001-integration-runner-cancel.md` (this log).

## Open problems / next steps

- The merge train picks the PR up again once `integration` is green on the new head.
- Out of scope, owner's QA nit: at 320 px the state in the handover history is still cut off.
