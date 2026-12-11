---
title: "A new per-club schedule changes set-up-club output: update the older tests that assert it exactly"
modules: ["activities", "payments", "facilities", "people"]
areas: ["module-data", "testing"]
topics: ["scheduled-jobs", "integration-tests", "set-up-club"]
---

# A new per-club schedule changes set-up-club output: update the older tests that assert it exactly

**Context**: #525 added a daily purge schedule to `activities`, `payments` and `facilities`. Each module's
`setUpClub…` returns a `schedules` object that the operator command `<module> set-up-club` prints, and older
integration tests compare it (and the club's `scheduled_jobs` names) with `toEqual`: `ISSUE-221` (facilities, with a
`JOB_NAMES` list) and `TEST-C14` (payments, "four schedules"). `ISSUE-192` and `TEST-A20` use `toMatchObject` and need
no change.

**Problem**: The new key and the new `scheduled_jobs` row break the exact assertions only in the integration suite,
which the gate does not run; the typecheck and unit tests stay green.

**Rule**: When a module registers a new schedule in its club setup, grep `packages/app/.ai/qa/tests` for
`'<module>', 'set-up-club'` and for `<module>:` job-name lists, update every exact assertion (and its "N schedules"
wording), and run those tests locally in the same PR. Since #629 a per-club job is declared in the module's
`lib/club-jobs.ts` (`dailyAt` local `HH:MM` or `everyMinutes`), set up through the foundation's `setUpClubJob` and
wrapped in `clubJobWorker`; the foundation moves daily jobs on a time-zone change, so no module subscriber is needed.
A new job type also adds a sweep schedule: update the counts in `foundation/ISSUE-629-retire-club-schedules.spec.ts` (`SWEEP_SCHEDULES`, `CLUB_JOBS`).
This holds for a job set up from a module's `setup.ts` `seedDefaults` too, outside any `set-up-club` (missed in #1146:
`account_links:cleanup` failed `integration (shard 5/9)` with `SWEEP_SCHEDULES` 28 instead of 29); grep the new job key
in that spec before the first push.
This recurred in #1123 (PR #1134): `web_push` declared `web_push:sweep` and `web_push:cleanup`, CI shard 5/9 failed
with `Expected: 28, Received: 30`. Grep `lib/club-jobs.ts` diffs for a new job key before opening the PR.
It recurred a third time in #1128 (PR #1165): `duties:tick` failed shard 8/9 with `Expected: 34, Received: 35`, so the
rule is now in `AGENTS.md` (Always).

Declaring a job in `lib/club-jobs.ts` and writing its worker is not enough: until a club setup calls `setUpClubJob` for
the key, no club has a `foundation_club_jobs` row or a per-club schedule, and the job never runs anywhere (`foundation
club-jobs status --job <key>` prints `perClubSchedules: 0, clubs: 0`; `retire-club-schedules` only moves clubs that
already have a per-club schedule). #1421 (PR #1431) shipped `activities:absence-notices-daily` this way, with the run
log deciding "the job is not set up by `set-up-club`"; its tests called the CLI twin directly and stayed green, and the
owner's manual QA found it. Call `setUpClubJob` from the module's `setUpClub…` (so `seedDefaults` and `set-up-club`,
the backfill for existing clubs, both give it), add the key to `CLUB_JOBS` in the `ISSUE-629` spec, and check
`club-jobs status` for the key in an integration test. A `dailyAt` job's per-club cron also needs the module's
`club_core.settings.updated` re-register subscriber: the foundation's `reschedule-club-jobs` moves only the job-state
row.

**Applies to**: `packages/app/src/modules/*/services/club-setup.ts`, `*/cli.ts` `set-up-club`, the integration tests
under `packages/app/.ai/qa/tests/{activities,payments,facilities,people}`.
