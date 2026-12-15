# Run: M-08 says who accepts cash (#1572)

- **Trigger:** cezar run `7ca6400b-1771-4492-ab9b-7adafc6726f0` (workflow `vereino-issue`, `om-auto-fix-issue 1572`), 2026-12-15.
- **Issue:** #1572 (copy change; product brief R07, D-042; owner decision on #1541, 2026-12-13; build approved by the owner on #1572, 2026-12-15). **Spec:** none needed (issue says so).
- **Branch:** `feat/issue-1572-cash-accepted-by-coach-treasurer`.

## Goal

The payer page `/club/payments` (M-08) says how to pay online and by transfer but not who accepts cash. Add the owner's wording "Cash is accepted by the coach or the treasurer." (pl "Gotówkę przyjmuje trener lub skarbnik.") to the transfer card, and align the mockup's `m.screenPayments.payHint`.

## Steps

1. Duplicate guard: no other queued or running run for 1572.
2. Read the issue and the owner comment (maintainer, `OWNER`): scope decided, additive only.
3. Claimed #1572 (assignee, `in-progress`, 🤖 claim comment naming this run).
4. `TransferDetails` in `payments/components/club/ClubPaymentsPage.tsx` got an optional `cashHint` prop that renders one muted line (`data-testid="club-payments-cash"`, key `payments.club.transfer.cash`) after the transfer hint, in both branches (with and without a club bank account). M-08 passes `cashHint`; the kit order form, which reuses the card, does not (out of the issue's scope).
5. New key in `payments/i18n/en.json` and `pl.json`; mockup `m.screenPayments.payHint` updated in `docs/ux-concept/mockups/i18n/{en,pl}.json` and `i18n.js` rebuilt with `node docs/ux-concept/mockups/build.mjs` (app.js unchanged).
6. TEST-C11 asserts the line through `uiText('payments.club.transfer.cash', { exact: true })` for Kasia with open charges (both locales, 375 px) and again once all her charges are paid (both locales, 375 px, empty state, no overflow).

## Decisions

- A prop instead of always showing the line in `TransferDetails`: the issue scopes the change to M-08; the order form keeps its current text.
- The line lives inside `TransferDetails`, so it shows for anyone who pays a charge (the card's own condition); someone who pays nothing sees no payment-method card at all, as before.

## Files changed

- `packages/app/src/modules/payments/components/club/ClubPaymentsPage.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/TEST-C11-payer-page-m08.spec.ts`
- `docs/ux-concept/mockups/i18n/en.json`, `pl.json`, `docs/ux-concept/mockups/i18n.js`
- this run log

## Commands and results

- `yarn test:integration:vereino --filter TEST-C11` — 1 passed (2.1 min).
- `yarn verify` — see the PR body.

## Open problems

None.

## Next steps

Review and merge through the merge train.
