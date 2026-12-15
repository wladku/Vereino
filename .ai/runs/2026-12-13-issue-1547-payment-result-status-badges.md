# Run: M-09 payment result — a status badge per charge and "Back to Today" (#1547)

- **Trigger:** cezar `vereino-issue` task e5e7d8f1 (om-auto-fix-issue), issue labeled `cezar`.
- **Issue / branch:** #1547 / `feat/issue-1547-payment-result-status-badges`.
- **Spec:** none needed (mockup M-09 under D-031; README M-09).

## Steps

1. Duplicate guard: no other queued or running run for #1547.
2. Claimed the issue (assignee, `in-progress`, claim comment naming the run, worktree and branch).
3. Moved `ChargeStatusBadge` from `ChargesTable.tsx` into its own `components/ChargeStatusBadge.tsx`, so the member page
   takes the badge without the staff table's `DataTable`; `ChargesTable`, `ChargeRecord` and `OrderCampaignPage` import it
   from there.
4. `ClubPaymentReturnPage.tsx`: in the received state each charge shows its `ChargeStatusBadge` (the existing
   `payments.charges.status.*` labels) next to the amount, and the small "Back to payments" link is replaced by a
   full-width outline button "Back to “Today”" to `/club` (the mockup's `btn block`); in the interrupted state "Back to
   payments" is the primary full-width button (`btn primary block`), both `min-h-11`. The other states keep the text link.
5. One catalog key `payments.club.return.backToToday` (en, pl), worded as the mockup.
6. `E07-S03-online-payment-pages.spec.ts`: received checks three charges with `data-charge-status="paid"` and the
   "Paid" badge, then clicks "Back to “Today”" and lands on `/club`; interrupted checks "Back to payments" is the
   primary button and leads back to the still open charge.

## Decisions

- "Back to Today" is an outline button, not primary: the mockup gives it `btn block` (secondary), and only the
  interrupted state's "Back to payments" `btn primary block`.
- Out of scope as the issue says: the mockup's confirmation e-mail (owner question on #1541).

## Files changed

- `packages/app/src/modules/payments/components/ChargeStatusBadge.tsx` (new)
- `packages/app/src/modules/payments/components/ChargesTable.tsx`
- `packages/app/src/modules/payments/components/ChargeRecord.tsx`
- `packages/app/src/modules/payments/components/orders/OrderCampaignPage.tsx`
- `packages/app/src/modules/payments/components/club/ClubPaymentReturnPage.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/E07-S03-online-payment-pages.spec.ts`

## Commands and results

- First `yarn test:integration:vereino --filter E07-S03-online-payment-pages`: build failed, `The export
  ChargeStatusBadge was not found in module ChargesTable.tsx` (imported by `ChargeRecord.tsx`, which my first grep
  missed). Fixed the import.
- Second run of `yarn test:integration:vereino --filter E07-S03-online-payment-pages`: 1 passed (2.3m), axe scans in light and dark mode included.
- `yarn verify`: all 27 steps passed.

## Open problems / next steps

- None from this run.
