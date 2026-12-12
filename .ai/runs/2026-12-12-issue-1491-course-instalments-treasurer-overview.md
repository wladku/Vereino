# Run: issue #1491 — course fees phase 3 (course instalments and the treasurer's course overview)

- **Trigger:** cezar `vereino-issue` run `1fe3a9a3-e7d8-4067-abc0-4383bc122b60` (label `cezar` on #1491), skill
  `om-auto-fix-issue` (feature route: build phase 3 of a Ready spec).
- **Spec:** `.ai/specs/2026-12-11-vereino-course-fees-paid-upfront.md`, *Implementation Phases → Phase 3* (Ready for
  implementation; Q-CF06 default accepted and the Ask First item Q-CF11 — migration (2) `payments_fees.instalments`,
  the labels `course-{i}`, the route `GET /api/fees/{id}/course-overview` — approved by the owner on #1456,
  2026-12-12). Phase 1 (#1489) merged as c0726e661. **Branch:** `feat/issue-1491-course-instalments-treasurer-overview`.

## Goal

A course fee may be split into 2–12 instalments set by the treasurer (the same for every participant; late joiners
spread over the instalments not yet due); the treasurer sees each course's charged, paid and outstanding per
participant in one table (`GET /api/payments/fees/{id}/course-overview` and its page).

## Steps

1. Duplicate guard (no other run for #1491), claim (assignee, `in-progress`, `🤖` comment).
2. Pure rules in `payments/lib/payments-rules.ts`: `MIN/MAX_COURSE_INSTALMENTS`, `CourseInstalment`,
   `courseInstalmentLabel`, `courseInstalmentOf`, `courseInstalmentsProblem`, `spreadAmount`, `spreadDiscount`;
   `courseFeeProblem` needs no `dueOn` with instalments. `lib/course-plan.ts`: the instalment branch (`courseParts`).
   Unit tests `course-instalments.test.ts`.
3. Entity `Fee.instalments` (jsonb) + migration `Migration20261212114742_payments` (offline `yarn db:generate` with a
   dummy `DATABASE_URL`; one statement: `alter table "payments_fees" add "instalments" jsonb null`); validator; fee
   commands validate (422 `course_instalments_invalid` with `field: 'instalments'` and `problem`), store `due_on` null
   and `due_day` from the first instalment, snapshot/undo carry the instalments; fee API lists them; charge `course`
   label fields carry `instalment` / `instalmentCount`; labels read "… · instalment i of k".
4. Fee form: the course's `dueOn` field became the custom field `coursePayment` (`CoursePaymentEditor`): one payment
   with its due date, or 2–12 rows with a live sum; client-side check of count/amount/sum/order.
5. Overview: pure `lib/course-overview.ts` (rows, summary, filter/sort/page) with unit tests;
   `services/course-overview.ts`; route `api/fees/[id]/course-overview` (`payments.view` + treasurer/club_admin grant,
   404 for unknown or another club's fee, 422 `course_fee_not_course`); page `/backend/payments/fees/[id]/course`
   (`CourseOverview`, `nullWhenForbidden` for the grant's 403), linked from the course panel of the fee's edit page;
   isolation probe in `inventory/payments.json`; i18n en + pl.
6. Integration tests: new TEST-CF07; TEST-CF05 extended with the instalment refusals and the overview of a non-course
   fee / unknown id.

## Decisions

- **"Not yet due"** = due date on or after the issue day (an instalment due today is still open for a late joiner).
- **On-time participant issued late:** gets every instalment; one already past due is due 7 days after the issue
  (same rule as the single payment, Q-CF03).
- **Discounts:** the course's one discount is computed on the participant's whole course amount (as in phase 1) and
  split over the instalments in proportion, leftover grosze from the last instalment backwards, never above an
  instalment's amount — a fixed discount is not multiplied by the instalment count. An instalment that gets no share
  carries no `discountRuleId`.
- **Zero parts:** an instalment the spread leaves at 0 grosz is not created.
- **`course_basis`** is stored on every instalment charge (the spec asks for "the first"; every one is a superset and
  keeps phase 4's read simple).
- **Overview participants** are the persons with a live (not cancelled) course charge of the fee; the leave day
  (membership end before the term end) is shown already, settlements stay phase 4. Status: `paid` when nothing is
  outstanding, `overdue` when an open charge is past due, else `partially_paid` / `open`.
- **New error code** `course_fee_not_course` for the overview of a non-course fee (the spec says "422 not a course
  fee" without a code; `course_fee_not_issuable` speaks of issuing).
- **Not built:** the public wording "or in {k} instalments" (REQ-CF05, not in the phase's closed requirements and in
  the area phase 2 #1490 touches) — follow-up.

## Files

- `packages/app/src/modules/payments/`: `lib/payments-rules.ts`, `lib/course-plan.ts`, `lib/course-overview.ts` (new),
  `lib/error-codes.ts`, `lib/__tests__/course-instalments.test.ts` (new), `lib/__tests__/course-overview.test.ts`
  (new), `lib/__tests__/course-fees.test.ts`, `lib/__tests__/payments-rules.test.ts`, `data/entities.ts`,
  `data/validators.ts`, `migrations/Migration20261212114742_payments.ts` (new) + snapshot, `commands/fees.ts`,
  `services/course-charges.ts`, `services/course-overview.ts` (new), `api/shared.ts`, `api/fees/route.ts`,
  `api/fees/[id]/course-overview/route.ts` (new), `backend/payments/fees/[id]/course/page.tsx|page.meta.ts` (new),
  `components/CoursePaymentEditor.tsx` (new), `components/CourseOverview.tsx` (new), `components/FeeForm.tsx`,
  `components/CourseIssuePanel.tsx`, `components/client-helpers.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/payments/TEST-CF07-course-instalments-and-overview.spec.ts` (new),
  `TEST-CF05-course-fee-validation.spec.ts`, `_fixtures/payments.ts`, `_fixtures/isolation/inventory/payments.json`
- `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/2026-12-12-issue-1491-phase-3.md`

## Commands and results

- `yarn db:generate` (offline): only the payments migration above; no `.env` left behind.
- Unit tests `payments/lib`: 28 suites, 468 tests passed, 100 % statements/branches/functions/lines (first run: one
  branch in `course-overview.ts` uncovered — rewritten without the second `??`).
- `yarn typecheck`, `yarn typecheck:qa`, `ds:check`, `i18n:check-hardcoded --strict`, `contracts:check`,
  `route-isolation:check`, `glossary:check`, `qa-texts:check`: green. First `yarn lint`: 2 errors in
  `lib/course-overview.ts` (an unnecessary type assertion, a non-exhaustive switch) — fixed. `yarn format` applied.
- Integration (local): TEST-CF07 1 passed (1.8m, with the build). Further runs: see below.

## Open problems / next steps

- Phase 4 (#1492) builds the settlement on this overview.
- Follow-up: the public price line "or in {k} instalments" (REQ-CF05).
