# Run: issue #1550 — coach order campaign card shows the deadline as a raw ISO date

- **Trigger:** cezar `vereino-issue` run `7ab70909-5e3d-4599-ac94-dcb3c37e7f57` (issue labeled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1550 (owner-authored, `bug`, `priority-low`, `risk-low`); route `direct` (minor UI fix, no spec).
- **Branch:** `fix/issue-1550-coach-campaign-order-deadline`.

## Goal

On M-18 (`/club/coach/payments`) a collecting order campaign read "Orders until 2026-12-20". Show the deadline
formatted in the user's locale, as the order pages do.

## Steps and decisions

1. Duplicate guard: no other queued/running run for #1550. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: `CampaignCard` in `payments/components/club/coach/CoachPaymentsPage.tsx` passed `campaign.closesOn`
   unformatted to `payments.coach.campaigns.collecting`.
3. Fix: added `formatLongDate(value, locale)` to `payments/lib/charge-ledger.ts` (day, month name, year, UTC; a value
   that is not a day is returned as given, like `formatDueDate`) and used it in `CampaignCard`, which now receives `locale`.
   The output matches the long dates of `ClubOrderPage` and `OrderFormSection` ("20 grudnia 2026", "December 20, 2026").
   Their local copies were left as they are to keep this fix narrow.
4. Regression check: unit tests for `formatLongDate` (both locales and the non-date fallback). No browser assertion:
   in `TEST-045` the campaign is already delivered by the time the coach page opens, so the collecting text is not shown.

## Files changed

- `packages/app/src/modules/payments/lib/charge-ledger.ts`
- `packages/app/src/modules/payments/lib/__tests__/charge-ledger.test.ts`
- `packages/app/src/modules/payments/components/club/coach/CoachPaymentsPage.tsx`
- `.ai/runs/2026-12-13-issue-1550-coach-campaign-order-deadline.md`

## Commands and results

- `npx jest src/modules/payments/lib/__tests__/charge-ledger.test.ts` — 39 passed.
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter TEST-045` — 1 passed (opens `/club/coach/payments` at 375 px).

## Open problems / next steps

- None. "{ordered} of {total} children" stays out of scope (owner question on #1541).
