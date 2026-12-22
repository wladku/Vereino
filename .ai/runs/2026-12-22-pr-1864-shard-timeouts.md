# Run: PR #1864 — integration shards 4/10 and 5/10 stopped at the 50-minute cap

- **Trigger:** cezar `vereino-pr` run `a650548d-f01f-43ff-8a14-33b8d7628de9` (`om-auto-fix-pr 1864`), 2026-12-22.
- **Issue / PR / branch:** #1844 / #1864 / `feat/issue-1844-club-start-people-steps` (worked on a detached HEAD, pushed with `HEAD:<branch>`).

## Goal

Make the required checks `integration (shard 4/10)` and `integration (shard 5/10)` of CI run 50951697454 green.

## Findings

- No test failed. Playwright stopped both shards at its global timeout (`PW_GLOBAL_TIMEOUT_MINUTES` = 50):
  - shard 4/10 (job 157296921944): `86 passed (50.0m)`, `1 did not run`; interrupted `ISSUE-1124-web-push-05`.
  - shard 5/10 (job 157296921979): `81 passed (50.0m)`, `2 did not run`; interrupted `TEST-O05`.
- `main` fails the same way without this PR: run 50943854889 shard 5/10 (`81 passed (50.0m)`, `3 did not run`) and run 50925152602 shard 7/10 (`80 passed (50.0m)`, `1 did not run`). The shards outgrew the duration plan again after #1705 / #1713 (ten shards).
- The PR's own specs pass: `ISSUE-1843-start-checklist-widget` passed in shard 5 (1.1 min).

## Steps

1. Duplicate guard: no other queued/running run for #1864.
2. Read the job logs of both shards and of the two failing `main` shards.
3. Merged `origin/main` (ca05cf6b3, no conflicts) into the PR head; `yarn install --immutable`.
4. Ran locally (Testcontainers, production build):
   - `yarn test:integration:vereino --filter ISSUE-1124-web-push-categories` → `2 passed (2.1m)` (incl. `ISSUE-1124-web-push-05`).
   - `yarn test:integration:vereino --filter TEST-O05-outline-on-the-phone --no-build` → `1 passed (2.1m)`.
   - `yarn test:integration:vereino --filter ISSUE-1844-start-checklist-people --no-build` → `1 passed (1.7m)`.
5. Pushed the merge; CI reruns on the new head.

## Decisions

- No code change on the PR: the cause is the shard budget, shared with `main`. Raising the timeout or weakening tests is forbidden (#1705); rebalancing the shards is repository-wide CI work outside this PR, filed as a follow-up.

## Files changed

- `.ai/runs/2026-12-22-pr-1864-shard-timeouts.md` (this log); merge of `main`.

## Open problems / next steps

- Shards near the 50-minute cap on `main` as well: refresh `.ai/qa/shard-durations.json` and reconsider the shard count (follow-up issue).
- If a rerun of #1864 hits the cap again, it is the same infrastructure cause, not this PR.
