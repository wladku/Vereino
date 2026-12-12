# Run: issue #1512 — course fee form shows the instalment problem at the instalment

- **Trigger:** cezar `vereino-issue` run on the `cezar` label of #1512 (owner-authored, 2026-12-12; follow-up of the
  manual QA of PR #1507).
- **Skill:** `om-auto-fix-issue` with the repo-local override; routes `backend-ui` + `debugging` (UI error states), direct
  fix (no spec needed: the rule is #1331 in `AGENTS.md`; no API or schema change).
- **Branch:** `fix/issue-1512-course-fee-instalment-message`, forked from PR #1507's head
  (`feat/issue-1491-course-instalments-treasurer-overview`), because the instalment editor is not on `main` yet.

## Goal

Instead of one generic sentence under the instalment list, show which rule failed and at which instalment, through the
`@vereino/ui` helpers (`ErrorSummary`, `FieldErrorMessage`, `fieldProblemProps`, `focusFirstProblem`), for the form's
own check before saving and for the server's 422 `course_instalments_invalid` `problem`.

## Steps

1. Duplicate guard: no other queued/running run for #1512. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. PR #1507 (#1491) is open (owner QA passed with this remark), so the branch starts from its head.
3. `payments/lib/course-instalment-findings.ts` (new, pure): `courseInstalmentFindings` lists the count problem, each
   instalment's first problem (`dueOn` missing, `amount`, `order` against the instalment before, `afterTerm`), then the
   sum (only when every amount is readable and the price is known); `courseInstalmentsProblemOf` reads the server's
   `problem`; `findingsForProblem` places the server's problem at the form's matching finding or at the list. Unit tests
   at 100 %.
4. `CoursePaymentEditor.tsx`: after a refused save the problems stay on and follow the typing; `ErrorSummary` above the
   rows, the message under the due date or the amount of the instalment (`aria-invalid` + `aria-describedby`), the sum
   under the sum line, the count / an unplaced server problem under the list (`FIELD_GROUP_ATTRIBUTE`); the focus moves
   to the first problem. The date `afterTerm` names the term's last day in the locale ("19 kwi 2027").
5. `FeeForm.tsx`: the check before saving now includes the term end (`validTo`) and a missing due date and words the
   first problem; a 422 `course_instalments_invalid` is caught and worded by its `problem`.
6. pl/en messages `payments.course.problems.*`.
7. `ISSUE-1512-course-instalment-problems` integration test: 375 px, pl, instalment 3 after the term (summary, row
   message, `aria-invalid`, focus, axe), the mark clears when fixed, a price of 500 zł with 3 × 150 zł at the sum line.

## Decisions

- The form computes the problems itself from the typed values (the same rules as the server), so the server's
  `problem` normally lands on a row the form already found; when it does not, the problem's own sentence shows at the
  list. No API change.
- Every problem is listed, not only the first one the server would report.

## Files

- `packages/app/src/modules/payments/lib/course-instalment-findings.ts` (+ test)
- `packages/app/src/modules/payments/components/CoursePaymentEditor.tsx`
- `packages/app/src/modules/payments/components/FeeForm.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/ISSUE-1512-course-instalment-problems.spec.ts`
- `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/2026-12-12-issue-1512-instalment-problems.md`

## Commands and results

- `npx jest …/course-instalment-findings.test.ts --coverage`: 13 passed, 100 % lines/branches/functions.
- `yarn generate`, `yarn typecheck`: clean.
