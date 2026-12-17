# Run: PR #1702 carries `merge-train-failed` — find the cause and fix it

- **Trigger:** cezar task `vereino-pr` (om-auto-fix-pr), 2026-12-17: "1702 (issue #1700; carries merge-train-failed …)".
- **Issue / PR:** #1700 / #1702, branch `feat/issue-1700-generic-seams-e50` (worked on a detached HEAD, pushed with `git push origin HEAD:feat/issue-1700-generic-seams-e50`).

## Cause

The train's batch of this PR alone (`merge-train: batch #1702`, commit `d9e933cae`, CI run 50030743558) failed in
`integration (shard 6/9)` only, and not on any test: Playwright stopped the shard at its 50-minute global timeout
(`Timed out waiting 3000s for the test suite to run`; `83 passed (50.0m)`, `1 skipped`, `2 did not run`). The last test
(`ISSUE-1123-web-push-07`) passed 9 s before the cap. Every other shard passed.

Why the shard ran out of time:

- The 83 tests of shard 6 took 48.2 min; `.ai/qa/shard-durations.json` (refreshed 2026-12-04, #1157) plans 30.2 min
  for the same files, and `vereino-shard-plan.mjs show 9` plans 24.8 min for every shard. The table is two weeks and
  many tests old, so every shard now runs close to the 50-minute cap (the previous green batch, run 50012233383, had
  shards of 49, 50 and 53 job minutes).
- Runner speed varies: the same 744 tests took 341.0 min in this batch, 320.4 min in the previous green batch
  (50012233383) and 306.5 min in an unrelated PR run (50017867127); shard 6's own tests took 48.2 min here against
  40.3 min in the previous batch.
- The PR's own change adds one cached read per session (`GET /api/people/member-destinations`, store shared by the
  member frames), not one per page, so it does not explain a suite-wide slowdown.

So the failure is CI capacity (a flaky timeout), not a defect of the PR. No test was weakened and no limit raised.

## Steps

1. Duplicate guard: no other queued or running run for #1702 / #1700.
2. Read the batch run's failed jobs, annotations and the full shard-6 log; compared per-test times across three runs.
3. Merged `origin/main` (clean, no conflicts) as a signed-off merge commit; this new head also lifts the train's
   "skip until a new commit" verdict.
4. `yarn generate`, `yarn verify`, and `yarn test:integration:vereino --filter ISSUE-1700` locally (results below).
5. Filed #1705 for the stale shard duration table (outside this PR's scope).

## Commands and results

- `git merge origin/main`: clean, no conflicts.
- `yarn generate`: ok.
- `yarn verify`: `[verify] all 27 step(s) passed`.
- `yarn test:integration:vereino --filter ISSUE-1700`: `1 passed (1.8m)`.
- Follow-up issue: #1705 (stale shard duration plan).

## Open problems / next steps

- The shard duration table needs a refresh (and perhaps a tenth shard) so a slow runner does not push a shard over the
  50-minute cap; tracked in #1705.
- The PR keeps `needs-qa`; the merge stays with the train.
