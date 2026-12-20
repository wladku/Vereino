# Run: E05-CS2 — who closed the session and late coach corrections (#1582)

- **Trigger:** cezar run `5565df86-1add-464e-8651-36c265f5fffd` (`om-auto-fix-issue`, issue labelled `cezar`).
- **Issue / spec:** #1582; `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md`, phase 2 (REQ-CS05, REQ-CS06, phase 2 part of REQ-CS10; AC-CS04, AC-CS07). Ask First Q-CS09 (additive migration, `coach_corrected`, route) approved by the owner on #1542 (2026-12-13).
- **Branch:** `feat/issue-1582-session-close-coach-corrections` from `origin/main` (`aea3bf4ec`).

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run of #1582. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run, worktree and branch).
2. Classified as a feature with a covering spec in `Ready for implementation`; implemented phase 2 directly in this worktree.
3. Data: `activities_occurrences.completed_by_person_id`, `completed_at` (entity + `yarn db:generate`, migration `Migration20261213231223_activities`, additive). The first generation landed on `activities_activities` because the inserted properties matched the `Activity` class's last field first; reverted the snapshot, moved the properties into `Occurrence`, regenerated and checked the SQL.
4. Commands: `activities.attendance.mark` with `complete: true` records the closer and the instant; `activities.occurrences.reopen` clears them and its undo restores them from the snapshot (`OccurrenceSnapshot` gains both, optional). New `activities.occurrences.correct_coach` in `commands/substitutions.ts` (PLAN_KINDS; done session; current or previous club month; candidate on the date; busy check widened to done sessions; `coach_corrected` entry with the encrypted reason; `coach_changed` event — the substitute notice already skips a non-planned session).
5. Pure rules in `lib/substitutions.ts`: `coach_corrected` kind, `CORRECTION_REASON_MIN`, `correctionWindowOpen`, `correctionProblem` (unit tests in `lib/__tests__/substitutions.test.ts`).
6. Route `GET, POST /api/activities/occurrences/{id}/coach-correction` (metadata + openApi); error codes `correction_not_done`, `correction_window_closed`, `coach_not_candidate`; reads gain `closedBy` and `mayCorrectCoach` (session detail, staff calendar item) and `closedBy` (attendance list); isolation probes in `inventory/activities.json`.
7. UI: `ClosedByLine` on the phone session block, the attendance list (with the existing "substitute for") and the panel record; "Correct coach" on the phone (bottom sheet) and the panel (dialog) through `useAssignCoach` with a `correct` mode — required coach and reason with `RequiredMark`, `RequiredNote`, `ErrorSummary`, field errors and `focusFirstProblem` (#1331). History lines for `coach_corrected`. i18n en/pl.
8. Integration test `TEST-CS05-closed-by-and-coach-correction.spec.ts` (J-CS03, AC-CS04, the units report crediting the corrected coach, refusals, axe on the sheet at 375 px).
9. Spec API row aligned with what was built (GET options, lock header, `correction_not_done`) and a changelog entry; additive entry in `BACKWARD_COMPATIBILITY.md`.

## Decisions

- The version travels in the platform optimistic-lock header like the sibling `POST …/coach`, not as `updatedAt` in the body (spec row updated).
- `correction_not_done` instead of the spec's bare `not_done`: error codes are module-specific and `occurrence_not_done` (409) already means "only a done session can be reopened".
- The correction emits `coach_changed`, as the spec says; the existing `activities.substitution_assigned` notice is not sent because the session is done.

## Commands and results

- `yarn typecheck`: passed.
- `npx jest src/modules/activities/lib/__tests__/substitutions.test.ts`: 23 passed.
- `yarn test:integration:vereino --filter TEST-CS05`: first run failed (the test read the panel detail as the coach, who lacks `activities.view`: `{"error":"Forbidden","requiredFeatures":["activities.view"]}`); fixed the test to use the coach's calendar read; second run 1 passed (2.5m).
- `yarn test:integration:vereino --filter ISSUE-628`: 1 passed (8.0m), including the new route's probes.
- `yarn test:integration:vereino --filter E06-S13` (club spec TEST-010): 1 passed (2.6m).
- `yarn verify`: failed at `typecheck:qa` (`substituteForPersonId` missing on the fixture's occurrence type; cast in the test), then at `lint` (`restrict-template-expressions` in `previousMonth`; numbers wrapped in `String`); resumed runs passed every step; the final full run passed all 27 steps on the commit, and `yarn guard` reported no blocking findings.

## Open problems / next steps

- Phase 1 (cover requests) and phase 3 (hours, monthly summary) remain, each on its own issue.
