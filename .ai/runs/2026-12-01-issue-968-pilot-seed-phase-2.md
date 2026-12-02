# Issue #968 — pilot club seed, phase 2 (training calendar and history)

- **Date:** 2026-12-01
- **Agent / tool:** Claude Code (Opus 5.5), `om-auto-fix-issue` → `om-auto-implement-spec`, cezar task `c9c9e312-f2b6-494a-8a5d-7fc8721cb9f0`
- **Trigger:** cezar queue (`cezar` label on #968), after phase 1 (PR #991) merged
- **Spec / issue / branch:** `.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md`, #968, `feat/issue-968-pilot-seed-calendar`
- **Status:** completed (phase 2; PR opened)

## Goal

Build phase 2 of the pilot club seed spec: the training calendar of a seeded pilot club (PL-REQ-07, 08, 09, the calendar
fields of PL-REQ-12) through contributors in `activities` and `training`, with TEST-PL04 and TEST-PL01 extended.

## Steps

1. Duplicate guard (no other run of #968), claim (`in-progress`, `🤖` comment), branch renamed.
2. Read the spec, the phase 1 run log and code (`foundation/lib/pilot-seed.ts`, `club_core/services/pilot-seed.ts`,
   the phase 1 contributors), then the activities write paths (`commands/jobs.ts` generator, `check-off.ts`,
   `one-off-event.ts`, entities) and the training outline commands (`sync_sessions`, `copyIntoSessions`).
3. Plan types in `foundation/lib/pilot-seed.ts` (`PilotPlanCalendar` and parts); pure calendar builder
   `club_core/lib/pilot-seed/calendar.ts`, wired into `buildPilotPlan`, `pilotPlanKeys`, `pilotPlanCounts`; summary
   fields. Unit tests at 100 %.
4. Contributors `activities/services/pilot-seed-contributor.ts` and `training/services/pilot-seed-contributor.ts`,
   registered from each module's `di.ts`.
5. TEST-PL04 (new), TEST-PL07 extended (lost ledger rows of generated sessions), `SEEDED_TABLES` extended (TEST-PL01's
   second-run equality now covers the calendar tables).
6. Docs (`docs/ops/clubs.md`), spec text (step order, transactions, unsettled rule), changelog file.

## Decisions

- **Four steps, not two.** A job command (the session generator, `training.outlines.sync_sessions`) runs its own
  transaction and sees only committed rows, so the series are written in `activities.calendar` and the generator runs
  at the start of `activities.sessions`; the series outline is written in `training.outlines` and copied in
  `training.outline_copies`. Each step is still one transaction, so everything else in a step is atomic with its
  ledger rows.
- **The generator runs with `today = anchor`** and only while a key it feeds (`session:next:*`, `cancellation:1`) is
  missing, so a re-run on a later day neither calls it nor extends anything; sessions it committed are adopted by slot
  (series + date) when the ledger misses them; `cancellation:1` adopts a slot already cancelled.
- **Unsettled session** = group 1's latest series session two days or more before the anchor day: it ended ≥ 24 h before
  any run on the anchor day, so the plan stays pure (no clock) and always has one (spec rule updated).
- **Next session** = each group's first series session strictly after the anchor day, so the declarations are always
  before the start; the **cancelled session** = group 1's first session from anchor + 8 days, never the next one.
- **Matches** on a day no group trains (else one the group does not train), 10:00 + 2 h per group, 90 minutes; the past
  match on group 1's latest free day up to anchor − 3, 3:1, one child absent with a declaration.
- **Series** are open-ended (`ends_on` null) from the first day of the history, so a pilot started late in August still
  has next sessions; type `training`, the main place, the test coach as default coach.
- **Past attendance** rows are written like check-off (`source` `staff`, marked by the test coach as `coach`), a declared
  absence like a declaration link (`declared` `no`, `source` `link`, by the guardian, 18 h before the start).
- **The calendar draws from its own random stream** (`pilot:<slug>:calendar`), so phase 1's names are unchanged.
- **Outline age category** is the group's name (free text in the outline; the dictionary value such as `zak` reads
  badly in print).

## Files changed

`foundation` (lib/pilot-seed types and steps, index exports), `club_core` (lib/pilot-seed/calendar, plan, summary,
tests), `activities` (services/pilot-seed-contributor, di), `training` (services/pilot-seed-contributor, di), tests
(TEST-PL04 new, TEST-PL07, fixture), `docs/ops/clubs.md`, spec, changelog file, this log.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — exit 0.
- `npx jest …/pilot-seed` (club_core + foundation) — 38 passed, 100 % statements/branches/functions/lines on
  `club_core/lib/pilot-seed/**` and `foundation/lib/pilot-seed.ts` (first run: one uncovered statement, the loop that
  moves the past match off a training day; test added).
- `npx eslint` on the changed files — clean after removing unnecessary assertions.
- `yarn test:integration:vereino --filter TEST-PL04` — run 1 failed: `Error: {"error":"Forbidden","requiredFeatures":["activities.view"]}`
  (the coach role holds `activities.coach`, not `activities.view`); reads moved to `GET /api/activities/calendar?as=coach`.
  Run 2 failed at the outline-copy check (`Expected: true Received: false`): group 1's upcoming match was counted as
  a series session; check narrowed to series sessions. Run 3: 1 passed (1.3m). The seed itself was `seeded` in all runs.
- `--filter TEST-PL01` — 1 passed; `--filter TEST-PL07` (with lost ledger rows of `session:next:1/2`, `cancellation:1`)
  — 1 passed; `--filter TEST-PL02` — 1 passed.
- `yarn verify` (full) — all 25 steps passed.
- `yarn guard` — no blocking findings.
- Lesson `job-command-in-a-transaction-sees-only-committed-rows` added; `yarn lessons:check` — valid.

## Open problems

- None known. The seeded upcoming matches and next sessions reach the test accounts' reminders once those accounts are
  active (spec *Risks*, as in phase 1).

## Next steps

- Phase 3 (fees and messages) on its own PR once this merges.
