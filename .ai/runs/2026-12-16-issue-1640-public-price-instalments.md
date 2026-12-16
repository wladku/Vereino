# Run: issue #1640 — public course price says "or in {k} instalments", course fees spec close-out

- **Trigger:** cezar `vereino-issue` run `16de7915-dd42-4771-9d14-3a8b53972cb2` (label `cezar` on #1640), skill
  `om-auto-fix-issue` (feature route; owner-filed by the gap analysis of 2026-12-15, `feature`, `priority-low`,
  `risk-low`; the scope, the additive field and "no migration" are recorded on the issue, so no Ask First item is open).
- **Spec:** `.ai/specs/implemented/2026-12-11-vereino-course-fees-paid-upfront.md` (REQ-CF05 phase 3 wording, AC-CF04;
  moved from `.ai/specs/` in this run). **Branch:** `feat/issue-1640-public-price-instalments`.

## Goal

A course fee split into instalments shows "{price} for {N} sessions, {term}, or in {k} instalments" on the public
section page and on the sign-up form's group choice, in en and pl, only when prices are published; a course paid at
once keeps today's text. Then close the spec: every phase has landed.

## Steps

1. Duplicate guard (no other run for #1640), claim (assignee, `in-progress`, `🤖` comment), branch renamed.
2. `payments/lib/public-prices.ts`: `PublicFeeRow.instalmentCount` (input) and `PublicCourse.instalmentCount`
   (output, present only for 2 or more instalments); unit test for 3, null, 1 and 0. `payments/services/public-prices.ts`
   reads `instalments` and passes its length — only the count leaves the module, never amounts or due dates.
3. `club_core` `publicFeeText` (public group page and class finder) and `enrolment` `publicCourseText` (sign-up form)
   use the new keys `…feePeriod.courseInstalments` / `enrolment.public.group.courseInstalments` with the plural forms
   `…courseInstalments.{one,few,many,other}` (en "3 instalments", pl "lub w 3 ratach").
4. `GET /api/enrolment/public/{clubSlug}/sections/{sectionSlug}/form`: `groups[].courses[].instalmentCount` (optional)
   in the OpenAPI schema and `PublicCourseFee`; the value flows through `publicCourseFees` unchanged.
5. TEST-CF04 and TEST-CF06 gain a second public group "Pływanie — średni" with a 600.00 zł course in 3 instalments:
   the API carries `instalmentCount: 3`, the card or group line shows the instalment text in en and pl, and the
   one-payment course keeps no instalment text and no `instalmentCount`.
6. Spec close-out: status `Implemented`, ACs ticked with their evidence, `git mv` to `implemented/`, changelog file
   `2026-12-16-issue-1640-instalment-wording-close-out.md`.

## Decisions

- BC: the new response fields are optional and absent for a course paid at once, so every existing reader and test
  sees the same shape (root `BACKWARD_COMPATIBILITY.md` §2 rule 1 "Prefer additive"); no other BC step is needed.
- Only the count is public (issue scope): instalment amounts and dates stay on `/club/payments` and the panel.
- Link fixes: the only remaining reference to the old spec path outside run logs is a comment in the shipped
  migration `Migration20261212060532_payments.ts`; shipped migrations are never edited, so it stays. Older run logs
  are history and keep their paths.

## Files changed

- `packages/app/src/modules/payments/lib/public-prices.ts`, `lib/__tests__/public-prices.test.ts`
- `packages/app/src/modules/payments/services/public-prices.ts`
- `packages/app/src/modules/club_core/components/public/public-client.ts`, `club_core/i18n/{en,pl}.json`
- `packages/app/src/modules/enrolment/components/course-text.ts`, `enrolment/services/directory.ts`,
  `enrolment/api/public/[clubSlug]/sections/[sectionSlug]/form/route.ts`, `enrolment/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/payments/TEST-CF04-course-public-price.spec.ts`,
  `TEST-CF06-course-price-sign-up-and-accept.spec.ts`
- `.ai/specs/implemented/2026-12-11-vereino-course-fees-paid-upfront.md` (moved),
  `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/2026-12-16-issue-1640-instalment-wording-close-out.md`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/payments/lib/__tests__/public-prices.test.ts` — 8 passed.
- `yarn format` — 4 files reformatted.
- `yarn test:integration:vereino --filter TEST-CF04` — 1 passed (2.1m).
- `yarn test:integration:vereino --filter TEST-CF06` — 1 passed (2.4m).
- `yarn verify` — all 27 steps passed.

## Open problems

None.

## Next steps

None after merge.
