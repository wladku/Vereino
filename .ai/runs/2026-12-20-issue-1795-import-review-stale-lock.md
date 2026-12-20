# Run: #1795 — people import review, quick second decision hits a 409

- **Trigger**: cezar run `66f7bdaa-7da4-4457-975f-34b45c1b6e1e` (workflow `vereino-issue`), skill `om-auto-fix-issue`, 2026-12-20.
- **Issue**: #1795 (bug, priority-high, risk-low; filed by the owner from the pilot test on staging, 2026-11-30 – 2026-12-05).
- **Branch**: `fix/issue-1795-import-review-stale-lock`.
- **Spec**: none; this is a bug fix (`direct`).

## Goal

In `/backend/people/imports/[id]` an administrator decides review rows one by one. A second decision in quick succession answered 409 `optimistic_lock_conflict` ("record changed"), and a review of about 190 rows could not be finished.

## Root cause

`ImportRecord.tsx` `decide()` called `setBusy(false)` and then `await refresh()`. Between the two, the buttons were enabled again while the table still held the decided row with its old `updatedAt`. A click on that row (a changed decision on the same row, or with the "Needs decision" filter the row still in the place where the next one would appear) sent the spent lock token, so the server's row lock (`foundation/services/authorize-scoped.ts`, `people.imports.decide_row`) refused it with 409. The server side is correct: each row has its own lock and a decision on row A does not touch row B.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1795. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Fix in `packages/app/src/modules/people/components/imports/ImportRecord.tsx`:
   - `decide()` keeps `busy` until the refresh has finished (`try { await refresh() } finally { setBusy(false) }`).
   - A ref (`deciding`) refuses a second decision that starts before React re-renders `busy`.
   - The answer of the `PUT` (`decision`, `decisionPersonId`, `updatedAt`) goes into every cached rows page of the import at once (`queryClient.setQueriesData`), so the row never holds a spent token, even if the refresh fails.
   - The record actions (commit, cancel, create memberships) release their buttons after the refresh too, for the same reason (they send the import's `updatedAt`).
   - The issue's second point ("a conflict on one row must not block the rest") is handled by the existing flow: a 409 still shows the shared conflict banner, and the `finally` refresh loads fresh tokens, so the next decision works.
3. Regression test `packages/app/.ai/qa/tests/people/ISSUE-1795-import-review-quick-decisions.spec.ts`: an import of 20 review rows. Under "All", each of 10 rows is created and at once changed to skipped. Under "Needs decision", 10 rows are created one after another. No `PUT` may answer 409, no conflict text may show, and the server holds every decision.
4. Lesson `.ai/lessons/release-row-buttons-after-the-refresh-not-before.md`. The same `setBusy(false)` before `await refresh()` order exists in other panels (`SessionLifts`, `GuardianshipsPanel`, `RolesPanel`, `ClubSessionPage`). Left out of scope of this issue and named in the PR as a follow-up.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — exit 0.
- `yarn test:integration:vereino --filter ISSUE-1795` with the fix — `1 passed (3.3m)` (test 25.0 s).
- The same test against the original `ImportRecord.tsx` (regression oracle) — `1 failed`: `expect(conflicts).toEqual([])` received 10 conflicting `PUT`s (4 on the retry).
- `yarn verify`: the first run passed `generate` through `typecheck:qa` and failed at `lint`. The errors were only in the Playwright HTML report under the gitignored `packages/app/.ai/qa/test-results/html/trace/assets/*.js` (`react-hooks/rules-of-hooks` on minified code), which the local integration run had left there. The report was deleted.
- `yarn verify --from lint`: `lint` passed, then `qa-texts:check` failed: `ISSUE-1795-import-review-quick-decisions.spec.ts:15: 1 hardcoded UI text(s), the baseline allows 0`. The conflict regex was replaced with `uiText('ui.forms.flash.recordModified')`.
- `yarn verify --from format:check`: `all 21 step(s) passed`.
- `yarn test:integration:vereino --filter ISSUE-1795` after the test change: `1 passed (3.4m)`.
- `yarn guard`: `No blocking findings.`

## Files changed

- `packages/app/src/modules/people/components/imports/ImportRecord.tsx`
- `packages/app/.ai/qa/tests/people/ISSUE-1795-import-review-quick-decisions.spec.ts`
- `.ai/lessons/release-row-buttons-after-the-refresh-not-before.md`
- `.ai/runs/2026-12-20-issue-1795-import-review-stale-lock.md`

## Open problems / next steps

- Follow-up: apply the same order to the other panels named above.
