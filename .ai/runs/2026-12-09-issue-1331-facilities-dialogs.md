# Run: highlight required fields — step 2, the other facilities dialogs (#1331)

- **Trigger:** cezar `vereino-issue` run `75041e50-7b06-4c92-af1a-dc58512539f5` on issue #1331 (open after step 1, PR #1334, merged 2026-12-09).
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Branch:** `feat/issue-1331-facilities-dialogs-required-fields`
- **Spec:** none; the issue carries the rule and plans it "module by module". No new module, dependency, migration or contract.

## Goal

Apply the required-field rule of step 1 (`RentalSeriesForm`, the reference) to the remaining `facilities` forms the issue lists: `RentalActionDialogs` (move), `MaintenanceTaskDialog`, `MaintenanceCompleteDialog`, `slot/RentalBody`, `slot/ClubBodies` (and the `SlotDialog` that hosts the two bodies and owns the place, date and times).

## Steps and decisions

1. Duplicate guard: the only other runs for #1331 had finished (`b517ea25…` done). Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run and its scope).
2. **One small shared helper instead of a copy per form:** `withServerProblem(own, server, fieldIds)` in `@vereino/ui` (`member/error-summary-model.ts`) merges a form's own problems with the field a refused save named, in field order; the reference form now uses it too (same behaviour as its inline version).
3. `MaintenanceCompleteDialog`: the date is required; an empty date or a wrong cost is listed at the top, marked and focused; the marks follow the typing. The one-sentence "Check the highlighted fields." is gone.
4. `MaintenanceTaskDialog`: the place (when chosen in the dialog), the kind, the window start and end, the due date, the interval and the hours threshold carry `*` and `aria-required`; specific messages (`facilities.maintenance.required.*`). A coded refusal with a field the dialog shows (409 `maintenance_scheduled`, 422 window/schedule/threshold) goes to that field and the summary and takes the focus once the request ends (inputs are disabled while it runs, the lesson of step 1); a refusal naming a hidden field stays in the line under the form.
5. Move dialog: the place, the date and the start time are required; an empty date or time is marked and focused; the quote's issues keep their own place at the fields.
6. Slot dialog: the dialog owns the place, the date, the start and (for the club kinds) the end, the bodies own their fields. The dialog passes the problems of its own fields to the body (`slotProblems`); a body that fails its save adds its own, focuses the first and reports the list (`report.fieldProblems`, hook `useReportedProblems`), which the dialog shows in its `ErrorSummary` and at its fields. The registered-renter picker is a group (`FIELD_GROUP_ATTRIBUTE`), as in the reference form. The general kind's 400 (purpose) and `booking_section_invalid` (section) show at their field. The group kind's old `setTimeout` focus is replaced by `focusFirstProblem`.
7. Catalogs: new `facilities.maintenance.required.*`, `facilities.rentals.required.{date,time}`, `facilities.slot.required.{end,group,section}` in `en` and `pl`; the now unused `facilities.maintenance.errors.required` and `facilities.places.errors.required` removed.
8. Older test: `TEST-R04` looked the name message up by text, which now appears twice (summary and field); it reads the field's message by test id and checks the focus.

## Files changed

- `packages/ui/src/member/error-summary-model.ts`, `packages/ui/src/__tests__/error-summary.test.mjs`
- `packages/app/src/modules/facilities/components/{MaintenanceCompleteDialog,MaintenanceTaskDialog,RentalActionDialogs,RentalSeriesForm}.tsx`
- `packages/app/src/modules/facilities/components/slot/{SlotDialog,RentalBody,ClubBodies}.tsx`, `slot/slot-types.ts`, new `slot/slot-problems.ts`
- `packages/app/src/modules/facilities/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/facilities/ISSUE-1331-facilities-dialogs-required-fields.spec.ts` (new), `TEST-R04-slot-dialog.spec.ts`

## Commands and results

- `yarn workspace @vereino/ui test` — passed; all files 100 % lines, branches, functions.
- `yarn generate && yarn typecheck`, `yarn typecheck:qa` — passed.
- `yarn test:integration:vereino --filter ISSUE-1331` — 2 passed (the new dialogs test and the step 1 season form test), first run.
- `yarn test:integration:vereino --filter TEST-R04` (edited), `--filter TEST-R19`, `--filter E08-S02`, `--filter TEST-R15` (older tests of the changed dialogs) — each 1 passed.
- `yarn verify` — failed at `format:check` (`ISSUE-1331-facilities-dialogs-required-fields.spec.ts`, `MaintenanceCompleteDialog.tsx`, `MaintenanceTaskDialog.tsx`, `slot/SlotDialog.tsx` not formatted; `yarn prettier --write` had not applied the repository's format); `yarn format`, then `yarn verify --from format:check` — all 21 steps passed. The formatting changes no behaviour, so the integration tests were not rerun.
- `yarn guard` — no blocking findings.
- Lesson recorded: `error-summary-repeats-field-message-in-tests`.

## Open problems / next steps

- `activities` (ClubEventForm, ClubEventPartDialog, EventForm, MoveOccurrenceDialog, club-event-fields), `open_events` (club/AddEntrySheet) and the `CrudForm` check at 375 px in Polish follow in later PRs, as the issue plans.
