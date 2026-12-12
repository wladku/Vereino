# Run: issue #1487 — public sign-up form follows the required-field rule

- **Trigger:** cezar `vereino-issue` run on the `cezar` label of #1487 (owner-authored, 2026-12-12).
- **Skill:** `om-auto-fix-issue` with the repo-local override; route `backend-ui` (public form UI states), direct fix (no spec: the rule is in `AGENTS.md`, #1331).
- **Branch:** `feat/issue-1487-enrolment-signup-required-field`.

## Goal

Move the public section sign-up form (`enrolment/components/public/ApplyForm.tsx`, P-J2) to the `@vereino/ui`
required-field helpers: `RequiredMark` + `aria-required`, `RequiredNote` once per step, `ErrorSummary` after a failed
step check or a 422, `fieldProblemProps` / `FieldErrorMessage`, `focusFirstProblem`, `FIELD_GROUP_ATTRIBUTE` on groups.

## Steps

1. Duplicate guard: no other queued/running run for #1487. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. PR #1486 (#1471, contributed questions) is still open and batched in the merge train, so its questions are not on
   `main`. This run moves the core fields; the questions follow on this branch once #1486 lands on `main`, or in
   whichever of the two PRs merges second.
3. `ApplyForm.tsx`: local `FieldError` / `invalidProps` replaced by `FieldErrorMessage` and `fieldProblemProps`
   (through `problemsOf(errors)`, which keeps the existing per-step error state and translates it into `FieldProblem`s in
   field order); `RequiredMark` on every required field (names, birth date, guardian names, e-mail, phone, the three
   statements, and with a screen-reader label on the "who applies" and group legends); the step-2 group legend is now
   visible so the star has a place; `ErrorSummary` (`enrolment-problems`) and `RequiredNote` under each step's heading;
   the kind and group fieldsets carry `id` + `FIELD_GROUP_ATTRIBUTE`; a failed step check, a failed send and a 422 call
   `showProblems`, which moves to the step and focuses the first problem after render (an effect that runs after the
   heading's own step focus). The field `role="alert"` messages are gone: the summary is the place to read them (R04).
4. `TEST-J02`: required note on step 1, step 1 sent empty lists four problems, focuses the "for my child" radio, marks
   the field (`aria-invalid`, `aria-required`, message), axe scan of the summary state in light and dark, a summary
   link focuses its field, a filled field leaves the list; step 3 sent empty focuses the guardian's first name.

## Decisions

- Kept the step navigation and the step-scoped error state; only the rendering and focus changed.
- `withServerProblem` is not needed: a 422 already maps to the form's own error state per field.

## Files

- `packages/app/src/modules/enrolment/components/public/ApplyForm.tsx`
- `packages/app/.ai/qa/tests/enrolment/TEST-J02-public-form.spec.ts`

## Commands and results

- `yarn generate` → ok; `yarn typecheck` → clean; `yarn eslint` on both files → clean.
- `yarn test:integration:vereino --filter TEST-J02` → `1 passed (1.8m)` (core fields, before #1486).
- `yarn verify` → `all 27 step(s) passed`; `yarn guard` → no blocking findings.

## Open problems / next steps

- PR #1486 was still open (merge train) when this PR opened, so its contributed questions still use
  `questionProblemProps`. They move to the same helpers (with `FIELD_GROUP_ATTRIBUTE` on the radio groups and an
  `ISSUE-1471-contributed-questions` check of the summary and focus) once #1486 is on `main`: in this PR if it lands
  first, otherwise in the merge that resolves the conflict on whichever PR lands second. #1487 stays open until then.
