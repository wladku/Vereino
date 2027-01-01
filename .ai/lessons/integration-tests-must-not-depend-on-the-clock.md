---
title: "Integration tests that move sessions to now must survive any weekday and hour, including the fixture's own series"
modules: ["activities", "payments", "foundation", "web_push"]
areas: ["testing"]
topics: ["integration-tests", "time", "fixtures", "conflicts", "flaky"]
---

# Integration tests that move sessions to now must survive any weekday and hour, including the fixture's own series

**Context**: TEST-009 failed in the whole-suite run of #103 on Tuesday 2026-11-03 at about 17:07 club time, after the member-calendar tests had failed only on Sundays (#67).

**Problem**: The attendance fixture's series runs on Tuesdays 17:00–18:30 on the pitch, and `startNow` moved another session of that series to "30 minutes ago … in an hour". On a Tuesday afternoon that window overlaps today's session of the same series, and the move answered 409 (place conflict). A test that reads the clock passes for days and fails only at certain hours, so a coordinator sees a red suite on an unrelated PR.

A second shape (#248, E06-S12 on Saturday 2026-11-14 at 23:10): "30 minutes ago … in an hour" crossed midnight, so the coordinator calendar drew the session in its all-day row, the week had no timed session, and the axe scan of the grid failed. Near midnight on a Saturday the same window can also land in another week.

A third shape (TEST-L03, merge train of #387 on Wednesday 2026-11-18 at 17:22 club time): the test declared on "a session between today and the last day" of a Wednesday 17:00 series, and `>= today` picked today's session, which had already started, so the declaration answered 409 `declaration_closed`. A test that picks a session for a declaration, a move or any change that closes at the start must pick from tomorrow (`> today`), never today.

A fourth shape (TEST-C14, PR #975 on 2026-11-30 at 23:13 UTC, 00:13 club time on 1 December): the test assumed the month migration B was applied in is the wall clock's month. The shard migrated at 23:46 club time in November and reached the step after midnight, so December was already the first automatic month and the job generated. A test that compares "now" with a boundary recorded at setup (a migration's `executed_at`, a creation time) runs the step at that boundary (`--now <executed_at>`), never at the clock.

A fifth shape (#989, merge-train batch run of #969 that started 2026-11-30 at 23:32 club time): ISSUE-628 read club A's lists before seeding club B and again after it; across midnight `/api/facilities/today`, `/api/payments/cash` and others answered differently because "today" changed, not because of club B.

A sixth shape (TEST-WP08, PR #1166 shard 8/9 on 2026-12-04 at 21:54 club time): the test waited for a non-urgent web push (the pilot reminder) for a user whose push preferences still had the default quiet hours (21:00–07:00 club time). In the evening the delivery was written with `not_before` 07:00, nothing was sent and the 90 s poll saw no push; the same test had passed at 17:54. Every web push test that expects a non-urgent push turns quiet hours off first (`setPreferences(request, token, { quietEnabled: false })`), unless quiet hours are what it tests.

A seventh shape (PR #2184, integration shards 1, 2, 6 and 11 on 2026-12-31 between 23:00 and 23:20 UTC, just after midnight on 1 January in club time): TEST-A08, TEST-CS05 and TEST-L24 read this month's coach-units report (`month = calendarDate().slice(0, 7)`) after `startNow` without `sameDay`. The session started 30 minutes earlier, on 31 December, so the January report left it out. TEST-PD06 took the expected birth year from `new Date().getFullYear()`, which is the runner's UTC year (still 2026), while `birthDateTurning` builds the birth date from the club-zone date (already 2027).

An eighth shape (PR #2184 again, integration shards 1 and 2 on 2027-01-01 at about 01:00 club time): E27-S01 and E27-S02 seeded `done` sessions in SQL with `start_at = now() - interval '3 hours'` and then read this month's declaration share. Before 03:00 on the 1st, 3 hours ago is the previous month and year, so the January report read 0 of 0 and the phone page "No completed sessions". A session seeded straight into the database for a day, week or month read starts at `greatest(now() - interval 'N hours', <today's club-zone midnight>)`, the SQL twin of `sameDay`.

**Rule**: A fixture that places sessions relative to "now" must handle a conflict with the test's own data: retry with another window that keeps the test's meaning (`startNow` tries earlier, already-started windows; the check-off opens at the start and has no end). A test that reads the session back by day, week or month (calendar grids, "today" lists, monthly reports) passes `startNow(…, { sameDay: true })`, which cuts every window to today's club-zone date. A year, month or day a test expects comes from `calendarDate()` (the club-zone date), never from `new Date().getFullYear()`, `getMonth()` or `getDate()` on the runner. Prove such a fix by forcing the collision or the bad hour once (a temporary first attempt in the colliding slot, or a fixed `now` passed to `startNowWindows`), not by waiting for the bad hour. Report a time-of-day failure with its window and rerun outside it before calling it unrelated. A test that relates two moments never reads the clock twice: run the step at a boundary the server also uses (TEST-C14 runs the job with `--now` at migration B's `executed_at`), or pass one fixed `now`; a before/after comparison of answers that may depend on "today" records the club-zone day of each read and compares only reads of the same day (`sameClubDay` in `_fixtures/isolation/probe.ts`).

**Applies to**: `packages/app/.ai/qa/tests/_fixtures/attendance.ts` (`startNow`, `START_NOW_WINDOWS`) and any fixture that schedules relative to the current time.
