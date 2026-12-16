# Run — PR #1431 manual QA fix: the absence notices daily job never ran (#1421)

- **Trigger:** cezar task `023ed591-94b0-4499-9744-2db29c2e3e7f` (workflow `vereino-pr`), skill `om-auto-fix-pr`; the
  owner's comment "## Manual QA: fail" on PR #1431 (2026-12-11T06:58Z, head `4ad63d7`).
- **Spec:** `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md` (phase 2; REQ-AN10, REQ-AN12).
- **Issue / PR / branch:** #1421 · #1431 · `feat/issue-1421-absence-notices-phase-2` (worked on a detached HEAD).

## Goal

Fix every blocking finding of the manual QA: the daily club job `activities:absence-notices-daily` had no job-state row
and no per-club schedule in any club, so the 08:00 return checks, retention and re-apply safety net never ran.

## Steps

1. Duplicate guard: no other queued/running run for PR 1431.
2. Root cause: `lib/club-jobs.ts` declares the job and `workers/absence-notices-daily.ts` runs it, but
   `services/club-setup.ts` `setUpClubActivities` never called `setUpClubJob` for it (the phase 2 run log, step 5,
   decided so on purpose). `retire-club-schedules` only moves clubs that already have a per-club schedule, so nothing
   created the rows.
3. Fix: `registerAbsenceNoticesDailySchedule` in `setUpClubActivities` (new key `absenceNoticesDaily` in the
   `schedules` output). A new club gets it from `seedDefaults` (`club_core create-club`); an existing club gets it from
   the idempotent `yarn mercato activities set-up-club --tenant --org` (the deploy checklist's per-club setup step,
   `docs/ops/deploy.md`, now naming it). The per-club cron runs in the club's zone, so
   `subscribers/reregister-schedule.ts` re-registers it on a time-zone change too (the foundation's
   `reschedule-club-jobs` moves only the job-state row).
4. Tests: new `ISSUE-1421-absence-notices-daily-set-up` (a club without the job gets one row and one `0 8 * * *`
   schedule from `set-up-club`, twice → once; `club-jobs status` counts it; another club untouched; a time zone change
   moves the schedule); `ISSUE-629-retire-club-schedules` `CLUB_JOBS` gains the key; `TEST-M01` expects the key in
   `create-club`'s `schedules`.
5. Lesson `new-module-schedule-updates-set-up-club-tests` extended: a declared job no setup calls never runs.

## Non-blocking notes of the QA

1. Note stored in plain text → already tracked by #1433 (encryption maps added after a club was created never reach it).
2. Two notifications to the guardian for a 17-year-old's own notice, 3. disabled "back from today" without a hint →
   follow-up issue #1438.

## Files changed

- `packages/app/src/modules/activities/services/club-setup.ts`, `subscribers/reregister-schedule.ts`, `cli.ts` (doc)
- `packages/app/.ai/qa/tests/activities/ISSUE-1421-absence-notices-daily-set-up.spec.ts` (new)
- `packages/app/.ai/qa/tests/foundation/ISSUE-629-retire-club-schedules.spec.ts`,
  `packages/app/.ai/qa/tests/club_core/TEST-M01-create-club.spec.ts`
- `docs/ops/deploy.md`, `.ai/lessons/new-module-schedule-updates-set-up-club-tests.md`, this log

## Commands and results

- `yarn typecheck` (after `yarn generate`): pass; `npx eslint` on the changed files: pass.
- `yarn test:integration:vereino --filter ISSUE-1421`: first run failed on my own assertion —
  `Expected: "08:00" Received: "08:10"` (the job row is due at 08:00 plus the club's stable 0–20 min spread,
  `DAILY_SPREAD_MS`); the assertion now accepts 08:00–08:20. Rerun: `1 passed (1.9m)`.
- `--filter TEST-M01`: `2 passed (2.1m)` (create-club and the messaging audience test sharing the id prefix).
- `--filter ISSUE-629-retire-club-schedules`: `1 passed (2.4m)`.
- `yarn guard`: no blocking findings. `yarn verify`: all 27 steps passed.

## Open problems / next steps

- After the release: run `yarn mercato activities set-up-club --tenant <id> --org <id>` for every existing club
  (`absenceNoticesDaily: true`).
- Manual QA re-test by the owner (`qa-failed` stays with the owner).
