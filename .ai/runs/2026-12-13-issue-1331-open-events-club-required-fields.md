# Run: highlight required fields — step 4, open_events and the coach's phone forms (#1331)

- **Trigger:** cezar `vereino-issue` run `0da9a5f0-2003-4459-a4e2-896b24db716f` on issue #1331, re-queued by the owner after step 3 (PR #1508) merged on 2026-12-12.
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Branch:** `feat/issue-1331-open-events-club-required-fields`
- **Spec:** none; the issue carries the rule and plans it "module by module". No new module, dependency, migration or contract.

## Goal

The remaining steps the owner's re-queue comment lists: `open_events` (`club/AddEntrySheet`), the `CrudForm` check at 375 px in Polish, and the coach's phone forms on the old one-sentence pattern: `club/ClubEventPage.tsx`, `club/ClubSessionEditPage.tsx`, `club/AbsenceNoticeFormPage.tsx`.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1331 (the earlier run `b46d8363` is done). Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run and its scope).
2. **Coach's new one-off event** (`/club/events/new`, `ClubEventPage.tsx`): `ErrorSummary` at the top (`club-event-problems`), `RequiredNote` once, `RequiredMark` + `aria-required` on the group, the type (radio group), the name, the place (or the venue's name and address), the day and both times. A failed check names each field (`draftProblemMessage` of `ClubEventFormParts`, extended with `venueName` and `venueAddress`), marks it through `fieldProblemProps` and `FieldErrorMessage` (test id `club-event-problem` kept), and moves the focus with the shared `focusFirstProblem`, which scrolls the field to the middle of the screen (the local `setTimeout` focus is gone). The one sentence "Uzupełnij zaznaczone pola." above the submit bar is gone; a refusal that names a field (403 group, 404 place gone, coded 422 or `event_place_closed`) shows at its field and in the summary only. Conflicts and other refusals keep the line above the bar.
3. **Session edit** (`/club/occurrences/[id]/edit`, `ClubSessionEditPage.tsx`): the same, with the day, both times and the place (or the venue) required; the deadline's "only one half" problem keeps its message (`draftProblemMessage` now takes `incomplete`). The field order now follows the page (the gathering time sits after the end).
4. **Absence notice** (`AbsenceNoticeFormPage.tsx`) already followed the rule (built after #1334). Two small fixes: the server's problem now sits in reading order (`withServerProblem`), and the category group names its message in `aria-describedby` (it had `aria-invalid` only).
5. **Add entry sheet** (`open_events/components/club/AddEntrySheet.tsx`) already marked fields and moved the focus, but without stars, summary or scrolling, and with one "Uzupełnij to pole." for every missing text. Now: stars and `aria-required` on every required field (the agreement checkbox too), `RequiredNote`, `ErrorSummary` (`open-entry-add-problems`), a message per field (`open_events.entries.add.required.*`, 6 new keys; `open_events.entries.add.errors.required` removed, no other user), marks that follow the typing after a failed save (`attempted`), server field problems that clear when their field changes, and the shared focus.
6. **CrudForm check:** the platform `CrudForm` shows the `*` after a required label, `ui.forms.errors.required` ("To pole jest wymagane") under the field and moves the focus to the first field with an error (and scrolls an injection-blocked one into view). The new test checks this on "New external team" at 375 px in Polish. It sets no `aria-required`, `aria-invalid` or `aria-describedby` on its inputs; that is platform code (read-only here, AGENTS.md keeps `CrudForm` as it is), so it is reported as an upstream suggestion, not patched.
7. Older tests that asserted the removed sentence: `ISSUE-140-coach-one-off-event` and `TEST-A12-coach-sparring-phone-ui` now assert the summary (and, in A12, the venue messages).

## Files changed

- `packages/app/src/modules/activities/components/club/{ClubEventPage,ClubSessionEditPage,ClubEventFormParts,AbsenceNoticeFormPage}.tsx`
- `packages/app/src/modules/activities/i18n/{en,pl}.json` (`activities.club.event.required.venueName|venueAddress`)
- `packages/app/src/modules/open_events/components/club/AddEntrySheet.tsx`
- `packages/app/src/modules/open_events/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/activities/ISSUE-1331-coach-phone-required-fields.spec.ts` (new)
- `packages/app/.ai/qa/tests/open_events/ISSUE-1331-add-entry-required-fields.spec.ts` (new)
- `packages/app/.ai/qa/tests/activities/{ISSUE-140-coach-one-off-event,TEST-A12-coach-sparring-phone-ui}.spec.ts`

## Commands and results

- `yarn generate && yarn typecheck` — passed.
- `yarn test:integration:vereino --filter ISSUE-1331-coach-phone` — 1 passed, first run (new event and session edit at 375 px in Polish, axe clean, no console errors; the panel `CrudForm` star, Polish error and focus).
- `yarn test:integration:vereino --filter ISSUE-1331-add-entry` — 1 passed, first run.
- Older tests of the changed forms, one id per run: `ISSUE-140` 3 passed, `TEST-A12` 1 passed, `ISSUE-1003` 1 passed, `TEST-A16` 1 passed, `TEST-AN01` 1 passed, `TEST-OE04` 1 passed.
- `yarn format`; `typecheck:qa`, `lint`, `ds:check`, `i18n:check-hardcoded`, `qa-texts:check`, `format:check` — passed.
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- `CrudForm` inputs carry no `aria-required` / `aria-invalid` / `aria-describedby` (platform); an upstream issue would close that gap for the ~35 panel forms.
