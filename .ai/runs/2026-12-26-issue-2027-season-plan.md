# Season plan per group with outline coverage (E60-S02, phase 2)

- **Date:** 2026-12-26
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue through a Cezar run
- **Trigger:** label `cezar` on issue #2027 (owner-authored)
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md` phase 2; #2027 (epic #2025, after #2026); branch `feat/issue-2027-season-plan-per-group`
- **Status:** completed

## Goal

Build phase 2 of the spec: the season plan of a team group (one row per week), who writes it per the club setting
`trainingPlanAuthor`, coverage per week, "New outline for this week", the coordinator overview, and tests TEST-SP04…SP08
and SP14. The Ask First items AF-1 (`training_plan_weeks`, `training_plan_author`), AF-2 and AF-3 are approved on the
issue and on #2021. Migrations were generated offline and never applied to any real or dev database.

## Steps

1. Duplicate guard (only this run for #2027), claim.
2. `club_core`: setting `trainingPlanAuthor` (`coach` default, `coordinator`) in `lib/settings.ts`, entity, service,
   command (with undo snapshot), route schema, settings form (staff group), i18n; migration
   `Migration20261226193719_club_core` (add column with default).
3. `training`: entity `PlanWeek` (`training_plan_weeks`, partial unique index per org, group and Monday), migration
   `Migration20261226193719_training`, `club-tables.ts`, data-export and departure entries, error codes, features
   `training.plan.view|write` (seeded on coach and coordinator in `@vereino/core`).
4. Pure `lib/plan.ts` (validators, window, Mondays, writer kinds, coverage per week, overview filter), 100 % unit-tested.
5. `groups.groupDirectory.seasonsOf` (additive) for the default window; `services/plan.ts` reads plan and overview;
   `commands/plan.ts` create/update/delete (undoable, lock token, writer rule mapped to `plan_forbidden_by_setting`).
6. Routes `/api/training/plan`, `/plan/overview`, `/plan/weeks`, `/plan/weeks/{id}` with openApi; isolation inventory
   probes and seed (`refs.planWeek`).
7. Phone pages `/club/training/plan` and `/club/training/plan/overview`; outline form prefill from the query string.
8. Integration tests TEST-SP04, SP05, SP06, SP07, SP08, SP14 and the fixture `_fixtures/plan.ts`.

## Decisions

- `weekStart` accepts any day and is stored as its Monday.
- A group that is not a team answers 404 `group_not_in_scope` (plans exist only for teams), like a group out of reach.
- A deleted linked outline reads as no outline at read time; the delete command of `training.outlines` is not changed.
- The plan page offers no outline picker (the outline list has no group filter); the API accepts `outlineId`, and the
  week card's "New outline for this week" is the UI path that creates one for the group.
- The overview lists the caller's coordinator and administrator team groups; a coach-only caller gets an empty list;
  a section the caller does not coordinate answers 404.
- The plan window is capped at 60 weeks (400 for a longer or backwards window).
- A person's data export and the departure `hasHistory` include the plan weeks they created.

## Commands and results

- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint` (0 errors), `yarn test` (375 suites, 4310 tests, coverage
  threshold met), full `yarn verify` (28 steps) passed after the last fix, `route-isolation:check`, `qa-texts:check`, `i18n:check-hardcoded --strict`, `format:check`: pass.
- First `yarn lint`: 3 errors (unneeded assertion in `_fixtures/plan.ts`, unused import in SP06, a type parameter
  used once in `commands/plan.ts`); fixed.
- First `yarn test`: `club-tables.test.ts` expected the old list; added `training_plan_weeks`.
- `yarn db:generate` (offline, unreachable `DATABASE_URL`) rewrote the training snapshot's array style; restored the
  original style so the snapshot diff is additive only.
- Integration (local, one id per run): TEST-SP04, SP05, SP06, SP07, SP08, SP14 passed. First ISSUE-628 run failed:
  `GET /api/training/plan/overview #2 (foreign-ref) as admin (...?sectionId=<club B section>): club B's record answered
  200 {"weeks":[...],"groups":[]}` — an administrator's `sectionId` was used as a filter without checking the section
  exists in the club. Fixed: `sectionExists` (club_core directory) and 404 `group_not_in_scope`; ISSUE-628 (5.0 min, 1 passed) and SP07 (1 passed) rerun green. `yarn guard`: no blocking findings.

## Open problems / next steps

- The owner runs the migrations on a copy of the sandbox data (exit gate item for the owner).
- Phase 3 (outline review) is a separate issue.
