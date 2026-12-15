# Run: M-09 payment result — the receipt comes from the payment provider, no e-mail claim (#1571)

- **Trigger:** cezar `vereino-issue` task 729b6775 (om-auto-fix-issue), issue labeled `cezar`; owner comment of
  2026-12-15 on the issue: build the scope as written.
- **Issue / branch:** #1571 / `feat/issue-1571-payment-result-receipt-provider`.
- **Spec:** none needed (copy change; club payments spec M-09, mockup under D-031; owner decision on #1541, item 3).

## Steps

1. Duplicate guard: no earlier queued or running run for #1571 (the three parallel runs were #1572–#1574).
2. Claimed the issue (assignee, `in-progress`, claim comment naming the run, worktree and branch). PR #1561 (#1547),
   which edits the same page, was already merged into `main`, so the branch builds on it.
3. `ClubPaymentReturnPage.tsx`: the received state shows one muted line `payments.club.return.received.receipt`
   ("The payment provider sends you the payment receipt.") below the charge list, testid
   `club-payment-return-receipt`; in progress and interrupted show none.
4. New key in `payments/i18n/en.json` and `pl.json`.
5. Mockup: `m.screenPayReturn.receivedText` in `docs/ux-concept/mockups/i18n/en.json` and `pl.json` no longer promises
   an e-mail; `i18n.js` regenerated with `node docs/ux-concept/mockups/build.mjs`.
6. Checked the other member payment texts (`payments.club.*`, mockup `screenPay*`): no claim that Vereino e-mails a
   payment confirmation. The order copy e-mails (`payments.orders.club.placed`/`saved`) are copies of an order, not
   of a payment, and the cash receipt e-mail (`payments.cash.notify`) is a different flow; both stay.
7. `E07-S03-online-payment-pages.spec.ts`: no receipt line while in progress or interrupted; received shows it via
   `uiText('payments.club.return.received.receipt')` and the page body contains no "e-mail".

## Decisions

- The line sits below the charge list, not inside the alert under the body: the body ("These charges are paid:")
  introduces the list, so a line between them would split the sentence from its list.

## Files changed

- `packages/app/src/modules/payments/components/club/ClubPaymentReturnPage.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/E07-S03-online-payment-pages.spec.ts`
- `docs/ux-concept/mockups/i18n/en.json`, `pl.json`, `i18n.js`

## Commands and results

- `node docs/ux-concept/mockups/build.mjs` — `i18n.js: en (English) 2252 keys, pl (Polski) 2252 keys`.
- `yarn test:integration:vereino --filter E07-S03-online-payment-pages` — `1 passed (2.1m)`.
- `yarn verify` — `[verify] all 27 step(s) passed`.
- `yarn guard` — `No blocking findings.`

## Open problems

None.

## Next steps

Review and merge through the merge train.
