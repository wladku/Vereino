# Run: issue #1489 — course fees phase 1 (course fee with one upfront payment, late joiners pro rata, public price)

- **Trigger:** cezar `vereino-issue` run `d0395143-5535-4337-9147-ef55c5528370` (label `cezar` on #1489), skill
  `om-auto-fix-issue` (feature route: build phase 1 of a Ready spec).
- **Spec:** `.ai/specs/2026-12-11-vereino-course-fees-paid-upfront.md`, *Implementation Phases → Phase 1* (Ready for
  implementation; Q-CF01…Q-CF10, Q-CF12 defaults accepted and the Ask First item Q-CF11 approved by the owner on #1456,
  2026-12-12). **Branch:** `feat/issue-1489-course-fee-upfront-payment`.

## Goal

A club sells a term course of N sessions as the fee period `course` on a group: one upfront charge per participant,
due the day before the term; late joiners pay `price × sessions left / sessions in term` (or the full price per fee);
parents pay as for any charge; the public group page shows the course price. Monthly, one-off and per-session fees
unchanged.

## Steps

1. Duplicate guard (no other run for #1489), claim (assignee, `in-progress`, `🤖` comment).
2. Pure rules (`payments/lib/payments-rules.ts`: `FEE_PERIODS` + `course`, `LATE_JOIN_RULES`, `courseFeeProblem`,
   `courseAmount`, `courseDueDate`, `courseDueDay`, `defaultCourseDueOn`, `isCoursePeriodLabel`; `lib/course-plan.ts`:
   `planCourseCharges`) with unit tests at 100 %.
3. Entities + migration `Migration20261212060532_payments` (generated offline by `yarn db:generate`, additive only:
   `payments_fees.session_count|due_on|late_join_rule`, `payments_charge_generations.kind|fee_id`,
   `payments_charges.course_basis`); validators; `payments.fees.create|update` check course fields (422
   `course_fee_invalid` with `field`), default due date (day before the term) and late-join rule, store `due_day` from
   `due_on`; undo snapshots carry the course fields.
4. `activities.plannedSessionCount` (generated sessions not cancelled + the series rules expanded past
   `generated_until`; pure helper `seriesDatesAfterGenerated` with tests).
5. `services/course-charges.ts` (`loadCourseInputs`, `writeCourseIssue`, `courseOfCharges`,
   `plannedSessionsOfCourses`), command `payments.course_charges.issue` (undoable like a generation) and route
   `POST /api/payments/fees/{id}/course-charges`; the daily job `payments.charges.generate_due` gets a course pass (every
   day while automatic generation is on); `loadGenerationInputs` drops course fees; `monthGenerated` counts only
   `kind = 'period'`; the season rollover never offers a course fee.
6. Labels: charge `course` object on `/api/charges`, `/api/charges/{id}`, `/api/my-charges`; ChargesTable,
   ChargeRecord, `/club/payments`, generation list (course run with its fee name); period filter `course`.
7. Fee form: period "Course" with sessions, due date, late-join rule; edit page panel "Issue course charges" with a
   warning when the group's calendar has fewer planned sessions than the course (`plannedSessions` on the fee list).
8. Public price: `publicPricesBlock` shows a course until `valid_to` with `course { sessionCount, startsOn, endsOn }`;
   `PublicClasses` and the class finder read "{amount} for {N sessions}, {term}"; `enrolment.club.accept.feePeriod.course`.
9. i18n en + pl (sessions are "terminy" — glossary rule 1 forbids "zajęcia" for one session).
10. Isolation probe for the new route; integration tests TEST-CF01, CF02, CF03, CF04, CF05, CF09.

## Decisions

- **Participants:** the group's `participant` memberships on the issue day and, before the term, on its first day, that
  overlap the term (found by TEST-CF09: a membership ending before the term must not be charged). Join day = the start
  of that membership. Read with the existing `groups.directory` reads (`rosterOn`, `membershipsOf`); no new groups
  contract.
- **Sibling discount on courses** (Q-CF09): only rules listing `course`; ranked among the children charged by the same
  course fee (existing and new). Ranking across different course fees is not done in phase 1.
- **No session left:** a late joiner with no planned session left is not charged under either rule (AC-CF02).
- **Due date:** the fee's `dueOn`; a charge issued after it is due 7 days after the issue (Q-CF03).
- **Manual issue** records its run even with nothing created (as the manual monthly generation); the daily pass records
  nothing when nothing is new.
- `dueDay` stays required in the API (contract unchanged); a course fee overwrites it with the day of `dueOn`.

## Files

- `packages/app/src/modules/payments/`: `lib/payments-rules.ts`, `lib/course-plan.ts` (new), `lib/public-prices.ts`,
  `lib/error-codes.ts`, `lib/__tests__/*`, `data/entities.ts`, `data/validators.ts`, `migrations/*` (new migration +
  snapshot), `commands/fees.ts`, `commands/generate.ts`, `services/course-charges.ts` (new), `services/generation.ts`,
  `services/directory.ts`, `services/my-charges.ts`, `services/public-prices.ts`, `services/season-rollover.ts`,
  `api/shared.ts`, `api/fees/route.ts`, `api/fees/[id]/course-charges/route.ts` (new), `api/charges/route.ts`,
  `api/charges/[id]/route.ts`, `api/my-charges/route.ts`, `api/charge-generations/route.ts`, `components/FeeForm.tsx`,
  `components/CourseIssuePanel.tsx` (new), `components/ChargesTable.tsx`, `components/ChargeRecord.tsx`,
  `components/ChargeGenerationsTable.tsx`, `components/client-helpers.ts`, `components/club/ClubPaymentsPage.tsx`,
  `i18n/en.json`, `i18n/pl.json`
- `packages/app/src/modules/activities/`: `services/planned-session-count.ts` (new), `di.ts`, `lib/activities-rules.ts`,
  tests
- `packages/app/src/modules/club_core/`: `components/public/*`, `lib/public-finder.ts`, i18n
- `packages/app/src/modules/enrolment/`: `services/public-finder.ts`, i18n
- `packages/app/.ai/qa/tests/payments/TEST-CF0{1,2,3,4,5}-*.spec.ts`, `TEST-CF09-*.spec.ts`,
  `_fixtures/payments.ts`, `_fixtures/isolation/inventory/payments.json`
- `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/2026-12-12-issue-1489-phase-1.md`

## Commands and results

- `yarn db:generate` (offline, dummy `DATABASE_URL`): generated the payments migration only; `packages/app/.env`
  removed afterwards.
- Unit tests `payments/lib`, `activities/lib`: 1013 passed, 100 % coverage of the touched lib files.
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint` (0 errors), `glossary:check`, `i18n:check-hardcoded --strict`,
  `ds:check`, `contracts:check`, `route-isolation:check`, `qa-texts:check`: green. First lint run: 3 errors
  (`@mikro-orm` import in `api/shared.ts` and two charge routes — moved the reads into services; a number in a template
  literal in `validators.ts`), fixed.
- `yarn guard`: no blocking findings.
- Integration (local, one id per run; first run with the build, the rest `--no-build`): TEST-CF01 1 passed (1.7m),
  TEST-CF02 1 passed, TEST-CF05 1 passed, TEST-CF09 1 passed, TEST-CF03 1 passed, TEST-CF04 1 passed; regressions of
  the touched areas TEST-038, TEST-048, TEST-018, TEST-C14, TEST-C17, ISSUE-666 1 passed each, TEST-L16 2 passed,
  ISSUE-628 (cross-club probes incl. the new route) 1 passed (4.0m). A batched background loop was stopped by the
  30-minute background limit during ISSUE-628; it was rerun alone and passed.
- `yarn verify`: all 27 steps passed.

## Open problems / next steps

- Phases 2–4 (#1490, #1491, #1492).
