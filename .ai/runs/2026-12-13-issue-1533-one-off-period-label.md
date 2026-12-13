# Run: issue #1533 — a one-off charge's period label on `/club/payments`

- **Trigger:** cezar `vereino-issue` run (task `8f0e250c-3353-4882-930d-e522ec0adbc5`), issue labelled `cezar` on 2026-12-13.
- **Issue:** #1533 (follow-up of PR #1476 / issue #1466). **Branch:** `fix/issue-1533-one-off-period-label`.
- **Route:** `debugging` + `backend-ui` (member page), `direct` (bug fix, no spec).

## Goal

On M-08 (`/club/payments`) a one-off charge showed its stored `period_label` `one_off`. It should read
`payments.fees.period.one_off` ("One-off" / "Jednorazowo"), as the backend pages already do; other labels unchanged.

## Steps

1. Duplicate guard: no other queued/running run for #1533. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: `chargeTermText` in `payments/components/club/ClubPaymentsPage.tsx` passed every non-course label to
   `formatPeriodLabel` (`lib/charge-ledger.ts`), which formats `YYYY-MM` and returns anything else as given, so
   `one_off` reached the screen. The backend helper `chargePeriodText` (`components/client-helpers.ts`) already maps it.
3. Fix: new pure `memberPeriodText(label, locale, oneOffText)` in `lib/charge-ledger.ts` (one-off → the translated text,
   otherwise `formatPeriodLabel`), used by `chargeTermText` with `t('payments.fees.period.one_off')`. Both the open list
   and the paid history go through `chargeTermText`.
4. Tests: unit tests for `memberPeriodText` in `lib/__tests__/charge-ledger.test.ts`; integration test
   `ISSUE-1533-one-off-period-label` (camp one-off + monthly charge, guardian on M-08 at 375 px, pl and en).

## Decisions

- The mapping lives in `lib/` (not inline in the page) so the unit-coverage rule covers it; the translated text is a
  parameter, so the lib stays free of i18n.
- No API, schema or contract change; no new catalog key.

## Files changed

- `packages/app/src/modules/payments/lib/charge-ledger.ts`
- `packages/app/src/modules/payments/lib/__tests__/charge-ledger.test.ts`
- `packages/app/src/modules/payments/components/club/ClubPaymentsPage.tsx`
- `packages/app/.ai/qa/tests/payments/ISSUE-1533-one-off-period-label.spec.ts`

## Commands and results

- `npx jest src/modules/payments/lib/__tests__/charge-ledger.test.ts` — 37 passed.
- `yarn test:integration:vereino --filter ISSUE-1533` — first run `1 flaky`: the fix rendered, but the `en` pass still
  showed Polish (`Received string: "Obóz zimowyKuba Lis · Jednorazowo · termin 1 sty 2027900 zł"`), because a member
  page follows the club's default locale (DD-34), not only the cookie. The test now sets the club default and the cookie
  and waits for `<html lang>` (the TEST-C13 pattern); rerun: `1 passed (1.7m)`.
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
