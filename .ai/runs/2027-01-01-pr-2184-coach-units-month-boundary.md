# Run: PR #2184 — E06-S14 survives the first hours of a month

- **Trigger:** cezar `vereino-pr` task (om-auto-fix-pr), required checks `integration (shard 11/12)` and `integration` of run 53067248861 failed on head `dcf241b51` (merge-train-failed).
- **Issue / PR / branch:** #2163 / #2184 / `feat/issue-2163-guardian-screens-new-app-style` (worked on a detached HEAD, pushed with `HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for #2184. Claimed the PR (`in-progress` + comment).
2. `origin/main` had no commits beyond the PR head ("Already up to date"), so no base merge was needed.
3. Failed job log: `E06-S14-coach-contracts-units-report.spec.ts:255` — Marek's row of this month's coach-units report did not match (`planned: 2, handedOver: 1, …`), on both attempts, at 02:19 club time on 1 January 2027. `integration` is the aggregate job and failed only because of the shard.
4. Cause: the test started four sessions with `startNow` before closing any. Three share Marek as coach (two also the pitch), so only the first got the window starting 30 minutes ago; the others fell back to the windows 3 and 6 hours earlier, which at 02:19 on the 1st are 31 December. The January report left them out. Only `planned` sessions count as conflicts (`findConflicts`, `activities/services/schedule.ts`). The PR's change was not involved.
5. Fix (test-only, assertions unchanged): each session is started with `{ sameDay: true }` and closed before the next one starts, so every start gets the first window, cut to today's club-zone date. `sameDay` alone would not do: in the first hour of a day only the first window survives the cut.
6. Lesson `integration-tests-must-not-depend-on-the-clock`: ninth shape and the rule extended.

## Decisions

- Review and QA stages were not rerun: the PR was already in the merge train; this run fixes the failing required check only (same as the two earlier runs on this PR).
- Other specs that call `startNow` several times without `sameDay` were not changed: they did not fail, and most do not read a month or day report.

## Commands and results

- `yarn test:integration:vereino --filter E06-S14`, started 03:04 club time on 2027-01-01 (inside the failing window; the old code would have moved the match session to 21:04 on 31 December): `1 passed (2.3m)`.
- `yarn lessons:check`: valid.

## Files changed

- `packages/app/.ai/qa/tests/activities/E06-S14-coach-contracts-units-report.spec.ts`
- `.ai/lessons/integration-tests-must-not-depend-on-the-clock.md`
- `.ai/runs/2027-01-01-pr-2184-coach-units-month-boundary.md`

## Open problems / next steps

- The push starts a fresh CI run; the merge train picks the PR up again.
