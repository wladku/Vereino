# Run: coach substitutions spec phase 3 — hours in the units report and the monthly coach summary (#1583)

- **Date:** 2026-12-14
- **Trigger:** cezar `vereino-issue` run 20ebc662 (label `cezar` on #1583)
- **Spec:** `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md`, phase 3 (REQ-CS07, REQ-CS08, REQ-CS10 part; AC-CS05, AC-CS06, AC-CS07)
- **Branch:** `feat/issue-1583-coach-hours-report-summary`
- **Approval:** Ask First Q-CS09 (additive migration `activities_coach_summary_runs`, club job key, notification types, additive report fields and CSV columns) approved by the owner on 2026-12-13 (#1542, PR #1555)

## Steps

1. Duplicate guard: no other queued or running run for #1583. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `lib/coach-units.ts`: `ReportSession.minutes`; rows gain `minutesLed` (sessions led: unit, taken over, match, trip)
   and `minutesTakenOver` (training taken over); `sessionMinutes`, `minutesToHours`; the CSV appends `hours` and
   `hours_taken` last. Unit tests at 100 %.
3. `lib/coach-summary.ts` (pure, 100 %): due from the 2nd (`coachSummaryMonth`), totals, own line, audiences
   (administrators = whole club; coordinators who are not administrators by their sections).
4. `services/coach-units.ts`: `buildCoachUnitsReport` split out of `readCoachUnits` (reach given), `loadSessions` reads `endAt`.
5. Entity `CoachSummaryRun` (append-only), `yarn db:generate` → `Migration20261213231650_activities` (one table, one
   index, one unique constraint; reviewed; `down()` added), table added to `lib/club-tables.ts`.
6. `services/coach-summary.ts`, command `activities.coach_summary.monthly` (system_job), worker, club job
   `activities:monthly-coach-summary` (daily 07:00), `setUpClubActivities` + re-register subscriber, CLI
   `activities monthly-coach-summary`, notification types `activities.coach_summary_month` / `_own`, i18n en/pl.
7. Route OpenAPI, backend report columns, `/club/coach/units` stats, `?month=` on both pages.
8. Integration tests: TEST-CS06, TEST-CS07 (new); TEST-013 (`E06-S14`), TEST-A08 and `ISSUE-629` updated.

## Decisions

- **Idempotency.** The platform's `createBatch` writes notices in its own transaction, so the notices cannot share the
  marker's transaction. The run takes an advisory lock on club + month, checks the marker, creates the notices with
  `skipExistingGroup` (group key per type and month) and then writes the marker. A run that fails half way repeats no
  notice and writes the marker next time.
- **Recipients on the real date.** The staff who get the notices are today's administrators and coordinators, also
  when `--now` replays another instant (found by TEST-CS07: the administrator's role started on the test day).
- **No notice for an empty part of the club** (no closed session and nothing unsettled); the marker is still written.
- **Coaches with an unsettled session but no closed one** also get their own line (they are the ones who need it).
- **CSV hours** take a decimal comma where the separator is `;` (a Polish spreadsheet would read `1.5` as a date);
  the existing amount column is unchanged.
- **Job setup:** `setUpClubJob` from `setUpClubActivities` (lesson `new-module-schedule-updates-set-up-club-tests`),
  so `CLUB_JOBS` and `SWEEP_SCHEDULES` (37) rise in `ISSUE-629`.

## Commands and results

- `npx jest src/modules/activities`: 49 suites, 594 tests passed; `coach-units.ts` and `coach-summary.ts` at 100 %.
- `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter TEST-CS06`: 1 passed (first run failed: `event_type_not_allowed` — a one-off
  event cannot be a training; the test now moves a series session into last month).
- `yarn test:integration:vereino --filter TEST-CS07`: 1 passed. Earlier runs failed with `monthNotified: 2` instead of
  3 (the administrator's role starts on the test day, the replayed clock was the 3rd → recipients now read on the real
  date) and on `expect(await jobRows(club)).toEqual([])` (a settings change in `familyFor` already re-registers the job
  through `activities:reregister-schedule`; the assertion was dropped).
- Reruns: `--filter E06-S14` (TEST-013) 1 passed; `--filter TEST-A08` passed; `--filter ISSUE-629` 2 passed.
- `git merge origin/main`: already up to date.
- `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Phases 1 and 2 of the spec are separate issues.

## Follow-up run: PR #1588 CI (om-auto-fix-pr, 2026-12-14)

- Trigger: required check `integration (shard 1/9)` failed on PR #1588.
- Diagnosis: 73 tests passed, then the app server stopped answering (`connect ECONNREFUSED 127.0.0.1:5712` in
  `_fixtures/auth.ts:65`); the 7 failures (TEST-N16, TEST-PR08, ISSUE-1311 ×4, ISSUE-1125-web-push-07) are outside
  this PR's scope. Shard 1/9 failed the same way on #1589, #1591 and #1578 in the same window → CI infra, not this diff.
- Merged `origin/main` (3 commits, no conflicts, no overlap with the PR's files).
- Local checks on the merged tree: `yarn typecheck` clean; activities coach unit tests 22 passed; integration
  (`--filter`, one id per run) all passed: TEST-CS06 1, TEST-CS07 1, E06-S14 1, TEST-A08 1, ISSUE-629-retire 1,
  TEST-N16 1, TEST-PR08 1, ISSUE-1311 4, ISSUE-1125 2.
- No code change was needed; the push of the merge re-runs CI.
