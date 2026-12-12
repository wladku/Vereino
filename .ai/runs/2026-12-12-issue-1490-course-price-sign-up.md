# Run: issue #1490 — course fees phase 2 (course price on the sign-up form, pro rata preview in the accept sheet)

- **Trigger:** cezar `vereino-issue` run `fe5f9b98-8aef-4ecf-abfb-91a1f16da3a4` (label `cezar` on #1490), skill
  `om-auto-fix-issue` (feature route: build phase 2 of a Ready spec).
- **Spec:** `.ai/specs/2026-12-11-vereino-course-fees-paid-upfront.md`, *Implementation Phases → Phase 2* (Ready for
  implementation; Q-CF11 approved by the owner on #1456, 2026-12-12, including the DI service `payments.courseQuote`).
  Phase 1 (#1489) merged as #1500. **Branch:** `feat/issue-1490-course-fee-price-sign-up`.

## Goal

A parent sees the course price on the E26 group choice before applying; the coordinator sees in the accept sheet what
an accepted child will pay on the chosen start day. No payment at sign-up (Q-CF10), no migration.

## Steps

1. Duplicate guard (no other run for #1490), claim (assignee, `in-progress`, `🤖` comment).
2. Pure quote rules `payments/lib/course-quote.ts` (`quotedCourseFee`, `quoteSessionsFrom`, `courseQuoteOf`, reusing
   phase 1's `courseAmount`) with unit tests at 100 %.
3. DI service `payments.courseQuote` (`services/course-quote.ts`, registered in `payments/di.ts`): the group's open
   course fee and the planned sessions of the term and from the start day (`activities.plannedSessionCount`, the
   count the course issue uses), in the caller's scope.
4. `enrolment`: `publicCourseFees` (the section page's `payments.publicPrices` block, only while the club publishes
   `prices`) adds `courses` to the sign-up form's groups; the group option reads "{price} for {N} sessions, {term}".
5. `enrolment`: `courseQuote` (optional DI read), the view `courseQuoteOption` and the route
   `GET /api/enrolment/applications/{id}/course-quote?groupId=&startOn=` (same access as `trial-sessions`); the accept
   sheet reads it for the chosen group and start day and shows the amount, the course rule instead of the monthly rule
   when the group has only a course fee, and the rule alone while the quote is unavailable.
6. i18n en + pl (sessions are "terminy", glossary rule 1); isolation probes for the new route; spec changelog file.
7. Integration test TEST-CF06.

## Decisions

- **How the sheet gets the quote:** the start day is edited in the sheet, so the quote is read per (group, day) through
  a new additive, read-only enrolment route rather than precomputed in the application detail. Additive routes need no
  BC steps (`BACKWARD_COMPATIBILITY.md` §1); the DI service itself is the Q-CF11 item.
- **Quote fields:** the spec's `{ feeId, amount, sessionsLeft, sessionCount, rule }` plus `price`, `currency`,
  `charge` (`full`/`pro_rata`/`none`), `sessionsInTerm` and the term, so the sheet can word each case.
- **Which course:** the group's complete course fee whose term has not ended on the start day and starts first (the
  running term, else the next one).
- **Form price line:** only course fees are shown on the form (the phase's scope); monthly prices stay on the section
  page.
- **Shared wording helper:** `enrolment/components/course-text.ts` with the module's own catalog keys instead of
  importing `club_core`'s client helper.

## Files

- `packages/app/src/modules/payments/`: `lib/course-quote.ts` (new), `lib/__tests__/course-quote.test.ts` (new),
  `services/course-quote.ts` (new), `di.ts`
- `packages/app/src/modules/enrolment/`: `services/directory.ts`, `services/views.ts`,
  `api/applications/[id]/course-quote/route.ts` (new), `api/public/[clubSlug]/sections/[sectionSlug]/form/route.ts`,
  `components/course-text.ts` (new), `components/public/ApplyForm.tsx`, `components/club/AcceptSheet.tsx`,
  `components/club/applications-client.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/payments/TEST-CF06-course-price-sign-up-and-accept.spec.ts` (new),
  `_fixtures/isolation/inventory/enrolment.json`
- `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/2026-12-12-issue-1490-phase-2.md`

## Commands and results

- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa`, `yarn lint`, `ds:check`, `i18n:check-hardcoded --strict`,
  `contracts:check`, `route-isolation:check` (844 probes, 0 problems), `qa-texts:check`, `glossary:check`,
  `spec-changelogs:check`, `di-commands:check`: green.
- Unit tests `payments/lib/__tests__/course-quote.test.ts`: 8 passed, `course-quote.ts` 100 % statements, branches,
  functions, lines.
- Integration (local, one id per run): TEST-CF06 1 passed (1.9m, first run with the build); regressions of the touched
  areas with `--no-build`: TEST-J08 (accept sheet fee line) 1 passed (2.0m), TEST-J02 (public form) 1 passed (1.9m),
  ISSUE-628 (cross-club probes incl. the new course-quote route) 1 passed (4.6m).
- `yarn guard`: no blocking findings.
- `yarn verify`: all 27 steps passed.

## Open problems / next steps

- Phases 3 and 4 (#1491, #1492).
