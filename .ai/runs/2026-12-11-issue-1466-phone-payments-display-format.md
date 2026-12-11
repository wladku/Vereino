# Run: issue #1466 — payments on the phone speak one dialect

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1466), skill `om-auto-fix-issue`.
- **Issue:** #1466 (owner-filed, `enhancement`, `priority-low`, `risk-low`).
- **Branch:** `fix/issue-1466-phone-payments-display-format`.
- **Spec gate:** `direct` — presentation fix on existing member pages; no route, schema, migration or dependency.

## Goal

1. Show a monthly period `YYYY-MM` as the month name in the reader's locale on `/club/payments`.
2. One due-date style on the parent side (Today tile = Payments page).
3. One money format on member pages.
4. Coach page: no "Overdue" badge on a charge line when its child card already shows it.

## Steps and decisions

- Duplicate guard: no other run of #1466 queued or running. Claimed the issue (assignee, `in-progress`, 🤖 comment).
- `formatPeriodLabel(label, locale)` in `payments/lib/charge-ledger.ts`: `YYYY-MM` with month 01–12 → `Intl` `{ month: 'long', year: 'numeric' }` ("grudzień 2026", "December 2026"; ICU picks the nominative in Polish); anything else unchanged. Used in both lines of `ClubPaymentsPage.tsx` that printed `periodLabel`.
- Today tile: dropped its private numeric `formatDate` and uses `formatDueDate(date, locale)` (medium) like the Payments page.
- Money: picked `formatZloty` (whole złoty without ",00") because the parent pages, the Today tile and the issue's screenshots already use it. Replaced `formatMoney` on the coach page, its cash handover section and the Today order tile; backend pages keep `formatMoney`.
- Badges: `coachChargeBadge`, `coachChildBadge`, `chargeBadgeShown` in `payments/lib/group-charges.ts`; a charge line hides its badge when it equals the child card's ("Overdue" on an overdue child, "Paid" on a fully paid child).
- `E07-S04` integration test: the tile due date is asserted by day and year (no numeric month any more), the M-08 row by the pl/en month name and the absence of `YYYY-MM`.

## Files changed

- `packages/app/src/modules/payments/lib/charge-ledger.ts`, `lib/group-charges.ts` (+ their unit tests)
- `packages/app/src/modules/payments/components/club/ClubPaymentsPage.tsx`
- `packages/app/src/modules/payments/components/club/coach/CoachPaymentsPage.tsx`, `CashHandoverSection.tsx`
- `packages/app/src/modules/payments/widgets/injection/club-today-payments/widget.client.tsx`, `club-today-order/widget.client.tsx`
- `packages/app/.ai/qa/tests/payments/E07-S04-payer-code-and-widgets.spec.ts`

## Commands and results

- `yarn workspace @vereino/app jest …charge-ledger.test.ts …group-charges.test.ts` — 61 passed.
- `yarn verify` — first run failed at typecheck (`ClubPaymentsPage.tsx(552,82): error TS2304: Cannot find name 'locale'.` — the `Payments` component had no `useLocale()`); fixed. Resumed: lint failed (`'locale' is defined but never used` in `CashHandoverSection.tsx` and `CoachPaymentsPage.tsx` after dropping `formatMoney`); removed the unused props. Resumed: `format:check` flagged three files; ran `yarn format`. Resumed from `format:check`: all remaining steps passed (generate, typecheck ×3, lint, secrets, format, the checks, test, test:scripts, build).
- `yarn test:integration:vereino --filter E07-S04` — 1 passed (1.9 min).
- `yarn test:integration:vereino --filter TEST-045` — 1 passed (1.7 min).
- `yarn test:integration:vereino --filter TEST-C13` — 1 passed (2.0 min).
- `yarn test:integration:vereino --filter TEST-C11` — 1 passed (1.8 min).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- A one-off period label (`one_off`) still reads as stored on `/club/payments` (the issue keeps non-monthly labels unchanged; the backend pages translate it). A follow-up could reuse `payments.fees.period.one_off` there.
- No screenshots were taken; E07-S04 drives the Today tile and `/club/payments` in the browser, TEST-045 and TEST-C13 drive the coach page.
