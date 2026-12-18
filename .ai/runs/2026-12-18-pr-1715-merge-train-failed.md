# Run: PR #1715 after `merge-train-failed` (issue #1706)

- **Trigger:** cezar `vereino-pr` run; the merge train set `merge-train/verdict = failure` ("broke a batch on its own") on head `9b791004` and labelled the PR `merge-train-failed`.
- **Branch:** `feat/issue-1706-start-card-unsettled-lists`, worked on a detached HEAD, pushed with `git push origin HEAD:feat/issue-1706-start-card-unsettled-lists` (no force, no rewrite).

## Steps

1. Duplicate guard: no other queued or running run for #1715/#1706.
2. Train batch commit `185454e2` (base `aeb278a1`): only `integration (shard 7/10)` failed, one test, `TEST-PL08` (`club_core/TEST-PL08-pilot-seed-lifts.spec.ts:178`): the second `pilot-refresh` on the same day answered `refreshed` (Attendance `created: 2`) instead of `unchanged`, on both attempts.
3. Cause: not this PR. The pilot refresh picked the next session for the declared absences before the plan added a session, so a second refresh declared two more absences. `main` fixed it after the train's base in `86b83585` (#1724, PR #1726). This PR touches no `club_core` or pilot seed code.
4. `git merge origin/main` (up to `8e3b13ac`): no conflicts. The merge commit is signed off.

## Checks

- `yarn install --immutable`, `yarn generate`, `yarn typecheck`: pass.
- `yarn lint`, `route-isolation:check`, `qa-texts:check`, `contracts:check`, `spec-changelogs:check`, `lessons:check`, `di-commands:check`: pass.
- `yarn test:integration:vereino --filter TEST-PL08`: `1 passed`.
- `yarn test:integration:vereino --filter` TEST-ST06, TEST-ST10 (this PR's tests): each `1 passed`.

## Open problems / next steps

None. The new head goes back to the merge train; `needs-qa` stays as it was.
