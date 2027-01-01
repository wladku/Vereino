# Run: PR #2184 merge train failure, four tests that broke at club-zone New Year (#2163)

- **Trigger:** cezar `vereino-pr` run (task `b81df886`): PR #2184 labelled `merge-train-failed`, required checks red on
  integration shards 1, 2, 6 and 11 of 12 (run 53050750613).
- **Issue:** https://github.com/wladku/Vereino/issues/2163 (new app style phase 2, guardian screens).
- **PR:** https://github.com/wladku/Vereino/pull/2184, head `feat/issue-2163-guardian-screens-new-app-style`,
  worked on a detached HEAD at the origin head and pushed with `git push origin HEAD:<branch>`.
- **Spec:** none changed (test-only fix; Ask First: none).

## Goal

Read the failing integration logs and fix the cause on the PR branch, without weakening any test.

## Steps

1. Duplicate guard: no other queued or running run for #2184 or #2163.
2. Read the failed logs of the four shards. Each had one test failing twice (with retry):
   - shard 1, TEST-A08: the units CSV of `month` had no row of the closed session;
   - shard 2, TEST-L24: `coachUnits(month)` had no row of the coach (`coachName` undefined);
   - shard 6, TEST-CS05: the coach-units report of `month` had no rows for Piotr and Marek;
   - shard 11, TEST-PD06: expected birth year `[2016, 2015]`, received `2017`.
3. All four ran between 2026-12-31 23:00 and 23:20 UTC, i.e. just after midnight on 1 January in club time
   (Europe/Warsaw). The PR's diff is member UI only (no activities, reports or club documents change) and the branch was
   level with `main` (0 behind).
4. Root cause, tests only:
   - A08, CS05, L24 call `startNow` without `sameDay`; its first window starts 30 minutes ago, which at 00:10 on the 1st
     is the previous month, so the report of the current month (`calendarDate().slice(0, 7)`) leaves the session out.
   - PD06 computes the expected year from `new Date().getFullYear()` (runner UTC, 2026) while `birthDateTurning` builds
     the birth date from the club-zone date (2027).
5. Fix: `startNow(…, { sameDay: true })` at the four calls (A08 ×1, CS05 ×2, L24 ×1), and PD06 takes the year from
   `calendarDate()`. Assertions unchanged.
6. Proved the bad hour with a fixed `now`: `startNowWindows(Date.parse('2026-12-31T23:10:00Z'), …)` gives windows on
   31 December without `sameDay` and the single window 2027-01-01 00:00–01:10 with it.
7. Updated lesson `integration-tests-must-not-depend-on-the-clock` with this seventh shape and the rule that an expected
   year/month/day comes from `calendarDate()`.
8. Ran each of the four tests locally (`yarn test:integration:vereino --filter <ID>`, one id per run).

## Decisions

- Fixed the tests on the PR branch rather than only rerunning: the failures recur on the 1st of every month (A08, CS05,
  L24) and at every New Year (PD06), and would mark whichever PR the train carries at that hour as the culprit.
- No product change: the report counting a session by its club-zone start date is correct behaviour.

## Files changed

- `packages/app/.ai/qa/tests/activities/TEST-A08-units-csv-locale-and-policies.spec.ts`
- `packages/app/.ai/qa/tests/activities/TEST-CS05-closed-by-and-coach-correction.spec.ts`
- `packages/app/.ai/qa/tests/people/TEST-L24-former-member-history-screens.spec.ts`
- `packages/app/.ai/qa/tests/club_documents/TEST-PD06-print.spec.ts`
- `.ai/lessons/integration-tests-must-not-depend-on-the-clock.md`
- `.ai/runs/2027-01-01-pr-2184-new-year-boundary-tests.md`

## Commands and results

- `gh run view --job <id> --log-failed` for jobs 164272343297, 164272343286, 164272343304, 164272343371 (failures above).
- `tsx` probe of `startNowWindows` at 2026-12-31T23:10Z: see step 6.
- `yarn test:integration:vereino --filter TEST-PD06` → 1 passed; `--filter TEST-A08` → 1 passed;
  `--filter TEST-CS05` → 1 passed; `--filter TEST-L24` → 1 passed (2027-01-01, local, outside the bad hour).
- `yarn typecheck:qa` → exit 0; `yarn format:check` → 0 unformatted; `yarn lessons:check` → valid;
  `yarn qa-texts:check` → 0 problems.

## Open problems / next steps

- The merge train takes the PR again once its checks are green; no merge from this run.
