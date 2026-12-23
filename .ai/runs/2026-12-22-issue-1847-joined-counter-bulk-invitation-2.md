# Run: repair the merge-train failure of PR #1865 (E53-S03 #1847)

- **Trigger:** cezar run `bdbbad82` (`/om-auto-fix-pr 1865`, workflow `vereino-pr`): the PR carried
  `merge-train-failed`, required checks `integration` and `integration (shard 6/10)` failed.
- **Spec:** `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md`, phase 2 (status line unchanged).
- **Branch:** `feat/issue-1847-joined-counter-bulk-invitation`, worked on a detached HEAD at its origin tip and pushed
  with `git push origin HEAD:feat/issue-1847-joined-counter-bulk-invitation`.

## Goal

Make the failed required integration check pass by fixing the real cause, with `main` merged in.

## Steps

1. Duplicate guard: only this run was queued or running for #1865/#1847.
2. Read the failed job (run 50990453364, job 157420635088): one failure, retried once, same result:
   `TEST-N04 API: the count reads of the four menu items and the dashboard layout of each role`
   (`club_core/TEST-N04-dashboard-menu-counts.spec.ts:240`):

   ```
   Error: expect(received).toEqual(expected) // deep equality
       "people.dashboard.departureRequests",
   +   "people.dashboard.familiesJoined",
       "people.dashboard.peopleNeedingAttention",
   ```

3. Classified as a test bug caused by this PR (real drift, not a flake): the PR adds the dashboard widget
   `people.dashboard.familiesJoined`, offered with `people.accounts.manage` to the administrator only (the widget's
   own header and the spec's UI contract), but TEST-N04 pins the administrator's full widget list and was not updated
   (AGENTS.md rule on changed UI contracts). Coordinators and the attendant keep their lists (no
   `people.accounts.manage`), which the same test asserts.
4. `origin/main` was already contained in the PR head (`ba84b4ec7`), so no merge commit was needed.
5. Added `people.dashboard.familiesJoined` to `ADMIN_WIDGETS` in TEST-N04 and the widget to the comment above the
   assertion. No other test pins the administrator's widget list (grep of `packages/app/.ai/qa/tests`).

## Files changed

- `packages/app/.ai/qa/tests/club_core/TEST-N04-dashboard-menu-counts.spec.ts`
- `.ai/runs/2026-12-22-issue-1847-joined-counter-bulk-invitation-2.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-N04`: `2 passed (1.9m)` (API test 9.4 s, UI test 26.0 s).
- `yarn guard`: no blocking findings; `qa-texts:check`: 0 problems.

## Open problems / next steps

- The PR has no review yet (`review` label); this run fixed only the failed required check.
- The merge train picks the PR up again on the new commit.
