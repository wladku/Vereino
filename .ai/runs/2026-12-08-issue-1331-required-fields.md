# Run: highlight required fields — step 1, the shared helper and the season rental form (#1331)

- **Trigger:** cezar `vereino-issue` run `b517ea25-d8d3-4e1f-aeae-9290f97440d5` on the `cezar` label of issue #1331 (owner-filed after the phone test of #1295).
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Branch:** `feat/issue-1331-highlight-required-fields`
- **Spec:** none; the issue carries the rule and asks to land it in steps ("first the helper and the season rental form as the reference, then module by module"). No new module, dependency, migration or contract.

## Goal

Every form marks its required fields (`*`, `aria-required`, one note per form); a failed save or check marks each missing or wrong field (`aria-invalid`, message under it through `aria-describedby`), lists the problems at the top as links and focuses the first one; a 422 that names a field shows at that field. This run: the shared pieces, the reference form `RentalSeriesForm` and the AGENTS.md rule.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1331. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. **Reused the #490 pattern instead of adding a second one** (the issue asks so): `ErrorSummary`, `FieldErrorMessage`, `fieldProblemProps`, `focusFirstProblem` in `@vereino/ui` (`member/error-summary*`). Added:
   - `RequiredMark` (the `*`, hidden from screen readers; an optional spoken label for groups that cannot carry `aria-required`) and `RequiredNote`;
   - `focusField` now scrolls the field to the middle of the screen (a phone's sticky header does not cover it) and, for an element carrying `FIELD_GROUP_ATTRIBUTE` (weekday chips, the renter picker, which has no `id` of its own), focuses its first enabled control.
3. Shared texts in the `foundation` catalog (`foundation.forms.problemsTitle`, `requiredNote`, `required`) so later modules reuse them; field messages in `facilities.rentalSeries.required.*`. Removed the one-sentence `facilities.rentalSeries.errors.incomplete`.
4. `RentalSeriesForm`: seven required fields (place, renter, category, weekdays, start time, first and last date); a last date before the first is marked at the last date; the marks follow the typing after the first failed check; a coded 422 with `field` (`placeId`, `weekdays`, `endsOn`, `exdates`, …) shows at the field and in the summary instead of the alert line. The focus after a 422 waits for the request to end (the inputs are disabled while it runs; the first integration run caught that).
5. AGENTS.md "Always": the rule for new and changed custom forms; `CrudForm` keeps the platform's marker and field errors.

## Files changed

- `packages/ui/src/member/error-summary-model.ts`, `packages/ui/src/member/error-summary.tsx`, `packages/ui/src/__tests__/error-summary.test.mjs`
- `packages/app/src/modules/facilities/components/RentalSeriesForm.tsx`
- `packages/app/src/modules/facilities/i18n/{en,pl}.json`, `packages/app/src/modules/foundation/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/facilities/ISSUE-1331-season-form-required-fields.spec.ts`
- `AGENTS.md`

## Commands and results

- `yarn workspace @vereino/ui test` — 322 passed; `error-summary-model.ts` and `error-summary.tsx` 100 % lines, branches, functions.
- `yarn generate && yarn typecheck` — passed.
- `yarn test:integration:vereino --filter ISSUE-1331` — first run failed: `expect(locator).toBeFocused() failed - unexpected value "inactive"` at the 422 step (focus set while the input was still disabled). Fixed (effect after the request); second run: 1 passed (1.5m).
- `yarn test:integration:vereino --filter TEST-SR07` (the older test of the same form) — 1 passed (1.6m).
- `yarn verify` — failed at `format:check` (`error-summary.test.mjs`, `error-summary-model.ts` not formatted); `yarn format`, then `yarn verify --from format:check` — all 21 steps passed (generate, typecheck, typecheck:packages, typecheck:qa, lint and secrets:check had passed in the first run).

## Open problems / next steps

- The other forms the issue lists (`activities`, the other `facilities` dialogs, `open_events`) and the `CrudForm` check at 375 px in Polish follow in later PRs, module by module, as the issue plans.
