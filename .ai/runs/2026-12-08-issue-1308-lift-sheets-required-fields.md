# Run: lift sheets stop empty required fields and never show "Validation failed" (#1308)

- **Trigger:** cezar `vereino-issue` run `29112849-a9a0-4396-82ac-f1383dd91e6f` on the `cezar` label of issue #1308 (owner-filed, phone review run `d9fa3581`).
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Branch:** `fix/issue-1308-lift-sheets-empty-required-fields`
- **Spec:** none (bug fix, `direct` route; the lifts API and its validation stay as they are).

## Goal

The offer, request and proposal sheets of the session page sent a request with an empty pickup time (or place) because their submit button sat in `SheetFooter`, outside the `<form>`, as `type="button"`; the route's zod schema answered 400 without a code and the sheet showed the platform's English "Validation failed".

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1308. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `lifts/lib/sheet-fields.ts` (new, pure): `missingSheetFields` (required fields still empty, form order) and `refusalText` (a coded refusal keeps the server's message, which `foundation/services/errors.ts` translates for the request; an uncoded 400 maps to the new `lifts.sheet.invalid`, anything else to `lifts.section.writeError`).
3. `components/SessionLifts.tsx`:
   - the footer submit is `type="submit" form={formId}`; the form has `noValidate` so the check is ours, in the app's locale, and assertable;
   - `submit()` checks place / time / return time (only the ones the sheet shows) before any request and names each missing one at its field (`lifts.sheet.placeRequired|timeRequired|returnTimeRequired`) through the shared member-form helpers of `@vereino/ui` (`fieldProblemProps`, `FieldErrorMessage`, `focusFirstProblem`; #490), focusing the first; editing a field clears its error. No `ErrorSummary` at the top: the sheet has at most three fields and the first one is focused;
   - the section's flash, the notice dialog and the sheet's problem line all go through `refusalMessage`, so no uncoded server text reaches the screen.
   - **Own check over the browser's `required` bubble:** the bubble speaks the browser's language, not the club's, and cannot be asserted in a test (acceptance criterion: "names the field in the current locale").
4. `TEST-LF08`: the request sheet submitted with an emptied place and the offer sheet submitted without a time show the catalog text at the field, focus it, send no `POST /api/lifts/offers|requests`, and stay open; then the original flow continues.
5. Lesson `sheet-footer-submit-skips-form-validation` (other modules' sheets use the same footer layout).

## Files changed

- `packages/app/src/modules/lifts/lib/sheet-fields.ts`, `lib/__tests__/sheet-fields.test.ts`
- `packages/app/src/modules/lifts/components/SessionLifts.tsx`
- `packages/app/src/modules/lifts/i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/lifts/TEST-LF08-session-lifts-ui.spec.ts`
- `.ai/lessons/sheet-footer-submit-skips-form-validation.md`

## Commands and results

- `jest src/modules/lifts/lib/__tests__/sheet-fields.test.ts` — 6 passed.
- `yarn generate` then `yarn typecheck` — clean.
- `yarn test:integration:vereino --filter TEST-LF08` — 1 passed (1.8 min); after the move to the shared `@vereino/ui` helpers again 1 passed (2.1 min).
- `yarn verify` — all 27 steps passed (a first run was stopped by hand in `lint` to make the refactor; not a failure).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Other modules' sheets with the submit in `SheetFooter` may share the pattern (see the lesson); not audited here (out of scope of #1308).
