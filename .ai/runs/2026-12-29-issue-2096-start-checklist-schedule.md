# Run: "Start of the club" asks for the training schedule before the families are invited (#2096)

- **Trigger:** cezar `vereino-issue` run on #2096 (label `cezar`), gap analysis round 4, P43 (PR #2091, not merged yet:
  the section was read from its branch); owner decision of 2026-12-28. Ask First approved on the issue: one additive
  key in `GET /api/club_core/start-checklist`, no migration.
- **Branch:** `feat/issue-2096-start-of-the-club-training-schedule`.
- **Spec:** `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md` (reused; step 4a added, changelog file
  `2026-12-29-issue-2096-schedule.md`).
- **Goal:** a `schedule` step owned by `activities`, placed before `families_invited`, done when each active group has
  a planned series and linking the page where one is added; a club without `activities` still gets the other steps;
  runbook §5 and the administrator guide follow, in both languages.

## Steps

1. Duplicate guard: only this run for #2096. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Re-checked the P43 file references on `main`: `packages/core/src/club-start-steps.ts` (modules without
   `activities`, no schedule step), runbook §5, administrator and coordinator guides (the coordinator plans the
   schedule on day 3, before the invitations on day 4).
3. `@vereino/core`: `activities` joins `CLUB_START_MODULES` (after `groups`), `schedule` joins `ClubStartStepKey`, and
   the catalogue gets `step('schedule', 'activities', 4.5, true, '/backend/activities/activities/create',
   ['/backend/activities/activities'])`.
4. `activities`: pure rule `lib/start-steps.ts` (`activitiesStartAnswer`), contributor
   `services/start-steps-contributor.ts` (active groups through `groups.directory.listGroups`, the club's today through
   `clubClock`, the series from `activities_activities`: recurrence rule set, active, not deleted, `ends_on` null or
   on/after today), registered as `clubStartSteps.activities` in `di.ts`; en/pl texts (title, hint, extra link).
5. Tests: TEST-CS01 (core fold: catalogue, position, required, the negative criterion without `activities`), the
   club_core service unit test (twelve / ten lines, 9 required), the new unit test of the rule, the integration tests
   TEST-CS02, TEST-CS04 (people and payments parts) and TEST-CS05 (key lists, 9 required, the schedule link and hint,
   a weekly series in the fold's set-up), and the new `ISSUE-2096-start-checklist-schedule`.
6. Docs: runbook §5 step **4a. Training schedule**; the administrator guide gets **6. The training schedule** /
   **6. Plan treningów** (later sections renumbered; the runbook's anchor to "Invite the families" now `#8-…`);
   `BACKWARD_COMPATIBILITY.md` records the additive line.

## Decisions

- **Required, not optional.** The issue says the checklist "asks for" the schedule, and an empty calendar is the
  first-week failure of A01 (`product-brief.md`). Consequence: `requiredTotal` 8 → 9, and a club whose widget had
  folded sees the list again until each active group has a series. The owner can make it optional by flipping one
  flag in the catalogue.
- **Position 4.5 (after groups, before families), step "4a".** Both 4.5 and 5.25 are "before `families_invited`"; 4.5
  keeps the runbook's existing "5a" reference stable, matches "a series needs a group", and puts it ahead of the
  invitation as the issue asks.
- **"Planned series"** = a live, active recurring activity of the group whose `ends_on` is open or not before the
  club's today; a one-off event never counts. With no active group the step stays open (not vacuously done).
- **Href** = the new activity form (`/backend/activities/activities/create`, "where one is added"), with the
  activities list as the extra link.
- The coordinator guide already plans the schedule before the invitations; not changed.

## Files

- `packages/core/src/club-start-steps.ts`, `packages/core/src/__tests__/club-start-steps.test.mjs`
- `packages/app/src/modules/activities/{di.ts,lib/start-steps.ts,lib/__tests__/start-steps.test.ts,services/start-steps-contributor.ts,i18n/en.json,i18n/pl.json}`
- `packages/app/src/modules/club_core/services/__tests__/start-checklist.test.ts`
- `packages/app/.ai/qa/tests/club_core/ISSUE-1843-start-checklist.spec.ts`, `ISSUE-1843-start-checklist-widget.spec.ts`,
  `ISSUE-1844-start-checklist-people.spec.ts`, `ISSUE-1845-start-checklist-payments.spec.ts`,
  `ISSUE-2096-start-checklist-schedule.spec.ts` (new)
- `docs/ops/clubs.md`, `docs/help/{en,pl}/administrator-first-evening.md`, `BACKWARD_COMPATIBILITY.md`
- `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`, its changelog file, this log

## Commands and results

- `node --test packages/core/src/__tests__/club-start-steps.test.mjs`: 10 passed.
- `jest` club_core start checklist service + lib tests and the activities rule test: all passed.
- `yarn verify`: all 28 steps passed.
- `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter ISSUE-2096`: 1 passed (4.5 min).
- `--filter ISSUE-1843`: 3 passed (TEST-CS05 widget with the fold after a weekly series, TEST-CS02, TEST-CS03; 8.9 min).
- `--filter ISSUE-1844`: 1 passed (6.5 min).
- `--filter ISSUE-1845`: first run failed —
  `expect(first.items.filter((line) => line.required)).toHaveLength(8)` / `Received length: 9` (a hard-coded required
  count the first edit missed); fixed to 9, rerun: 1 passed (5.0 min). A grep for other `8` counts in the start
  checklist tests found none.

## Open problems / next steps

- PR #2086 (help guides, P40) edits the same administrator guide; whichever merges second resolves the renumbering.
