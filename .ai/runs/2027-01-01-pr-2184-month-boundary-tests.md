# Run: PR #2184 — two declaration-share tests survive the first hours of a month

- **Trigger:** cezar `vereino-pr` task (om-auto-fix-pr), required checks `integration (shard 1/12)` and `(shard 2/12)` of run 53061024904 failed on head `7e0ed1d74`.
- **Issue / PR / branch:** #2163 / #2184 / `feat/issue-2163-guardian-screens-new-app-style` (worked on a detached HEAD, pushed with `HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for #2184. Claimed the PR (`in-progress` + comment).
2. `origin/main` had no commits beyond the PR head, so no base merge was needed.
3. Read the failed jobs' annotations:
   - shard 2: `E27-S01-declaration-share-report.spec.ts:213` — the monthly report's academy headline was `0 of 0` instead of `18 of 26`.
   - shard 1: `E27-S02-declaration-share-on-the-phone.spec.ts:250` — the month view showed "No completed sessions" instead of `2 of 3 (67%)`.
4. Cause: both tests seed `done` sessions in SQL with `start_at = now() - interval '3 hours'` and then read this month's report (`calendarDate().slice(0, 7)`, or the page's default month). The run was at about 01:00 club time on 1 January 2027, so 3 hours ago was 31 December 2026 and the January report left the sessions out. The declaration-share service filters only by `status = 'done'` and `startAt`. The PR's change was not involved.
5. Fix (test-only, assertions unchanged): both seeds start at `greatest(now() - interval '3 hours', <today's club-zone midnight>)` and end an hour later (`PAST_START_TODAY` in each spec), the SQL twin of `startNow(…, { sameDay: true })`.
6. Lesson `integration-tests-must-not-depend-on-the-clock`: added the eighth shape and the SQL rule.

## Decisions

- The review and QA stages of om-auto-fix-pr were not rerun: the PR was already in the merge train, which tested this head; this run was asked to fix the failing required checks only.
- Other `now() - interval` seeds in the QA tests (E06-S13 72 h, ISSUE-1948 26 h with a matching `occurrence_date`, web push, duties) do not read a month or day report of the seeded row and were left alone.

## Commands and results

- `yarn test:integration:vereino --filter E27-S01` at 02:04–02:06 club time on 2027-01-01 (inside the failing window): `1 passed (2.4m)`.
- `yarn test:integration:vereino --filter E27-S02` at 02:07–02:10 club time: `1 passed (2.5m)`.
- A parallel E27-S02 run started at 02:02 failed in `yarn build` because it shared the first run's build directory; it never reached the test (not a test result).
- `yarn lessons:check`: valid.

## Files changed

- `packages/app/.ai/qa/tests/activities/E27-S01-declaration-share-report.spec.ts`
- `packages/app/.ai/qa/tests/activities/E27-S02-declaration-share-on-the-phone.spec.ts`
- `.ai/lessons/integration-tests-must-not-depend-on-the-clock.md`

## Open problems / next steps

- Shards 9/12 and 11/12 of run 53061024904 were still running when this was pushed; the new push starts a fresh CI run.
