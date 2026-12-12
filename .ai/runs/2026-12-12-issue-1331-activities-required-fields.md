# Run: highlight required fields — step 3, the activities forms (#1331)

- **Trigger:** cezar `vereino-issue` run `b46d8363-b81f-465b-a812-af2df31597ad` on issue #1331, re-queued after step 2 (PR #1391) merged on 2026-12-10.
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Branch:** `feat/issue-1331-activities-required-fields`
- **Spec:** none; the issue carries the rule and plans it "module by module". No new module, dependency, migration or contract.

## Goal

Apply the required-field rule of steps 1 and 2 to the `activities` forms the issue lists: `ClubEventForm`, `ClubEventPartDialog`, `EventForm`, `MoveOccurrenceDialog`, `club-event-fields`.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1331. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run and its scope).
2. **The four panel forms need no change.** `ClubEventForm`, `ClubEventPartDialog`, `EventForm` and `MoveOccurrenceDialog` are the platform `CrudForm`. It already does what the rule asks: a `*` after every `required` label, client-side required checks with `ui.forms.errors.required` under each field, server field errors through `createCrudFormError`, and a focus on the first field with an error (`CrudForm.tsx`, the `errors` effect). AGENTS.md says a `CrudForm` keeps the platform's own marker and field errors, so they were left as they are.
3. **The custom activities forms the rule really concerns are the phone pages behind `club-event-fields`:** `/club/club-events/new|[id]/edit` (`club/ClubEventFormPage.tsx`) and `/club/club-events/[id]/parts/new|[partId]/edit` (`club/ClubEventPartFormPage.tsx`). They share `club/ClubEventFormParts.tsx`. Before this run they marked the fields with a generic "Pole wymagane." and showed one sentence, "Uzupełnij zaznaczone pola.", above the submit bar. They did not mark required fields and did not scroll to the field.
4. `ClubEventFormParts` now builds on the `@vereino/ui` pieces of step 1. `MemberField` takes `required` (`RequiredMark`) and the form's `FieldProblem` list, and shows `FieldErrorMessage` (id `fieldErrorId`, test id `club-event-form-problem` kept). `controlProps` gives a control its id, `aria-required` and `fieldProblemProps`. `orderedProblems` puts the problems in reading order. `draftProblemMessage` turns a draft problem into a message that names its field: `activities.club.event.required.<field>` for a missing value, and `activities.club.event.problems.invalidField` with the field's label for a wrong one (`endBeforeStart` stays as it was). The local `focusFirstProblem` (a `setTimeout` focus) was replaced by the shared one, which scrolls the field to the middle of the screen.
5. Both pages: the `ErrorSummary` sits at the top and the `RequiredNote` once per form. Required fields:
   - club event: the name, the section and the place;
   - part: the title, the day, the start and the end (only while they are editable), the group (on a new part) and the type.
   
   A failed check no longer shows the general refusal above the submit bar. A coded refusal that names a field (and the 404 "place gone") now shows at that field and in the summary instead of a second time above the submit bar. Conflicts, a lost connection and other refusals keep the line above the bar.
6. `VisitingTeamsField` (`club-event-fields.tsx`) passes `aria-invalid` and `aria-describedby` to its picker, so a refusal that names the visiting teams marks it on the phone.
7. Catalogs: new `activities.club.event.required.*` (9 keys) and `activities.club.event.problems.invalidField`, in `en` and `pl`. The old keys stay, because the coach's new-event form and the session edit page still use them.

## Files changed

- `packages/app/src/modules/activities/components/club/{ClubEventFormParts,ClubEventFormPage,ClubEventPartFormPage}.tsx`
- `packages/app/src/modules/activities/components/club-event-fields.tsx`
- `packages/app/src/modules/activities/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/activities/ISSUE-1331-club-event-phone-required-fields.spec.ts` (new)

## Commands and results

- `yarn generate && yarn typecheck` — passed.
- `yarn test:integration:vereino --filter ISSUE-1331-club-event-phone` — 1 passed, first run (both phone forms at 375 px in Polish, axe clean, no console errors).
- `yarn format`, then `yarn test:integration:vereino --filter TEST-T12` (the older test of the same phone forms: offline Try again, collision, copy, move) — 1 passed.
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- `open_events` (`club/AddEntrySheet`) and the `CrudForm` check at 375 px in Polish follow in later PRs, as the issue plans.
- Other phone forms in `activities` that the issue's scan did not list still use the old one-sentence pattern: the coach's new-event form (`club/ClubEventPage.tsx`, test id `club-event-error`), the session edit page (`club/ClubSessionEditPage.tsx`) and `club/AbsenceNoticeFormPage.tsx`. They are candidates for a follow-up step.
