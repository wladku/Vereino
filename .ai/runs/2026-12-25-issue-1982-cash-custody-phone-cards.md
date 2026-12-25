# Run: #1982 — Cash to settle on the phone, Accept handover off-screen at 375 px

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1982), skill `om-auto-fix-issue`.
- **Issue:** #1982 (found in the phone review round 4, #1959). Route: `backend-ui` + `debugging`; spec gate `direct` (UI bug fix).
- **Branch:** `fix/issue-1982-accept-handover-off-screen-375px`.

## Steps

1. Duplicate guard: no other queued or running run for #1982. Claimed the issue (assignee, `in-progress`, 🤖 claim comment).
2. Cause: B-33 (`payments/components/cash-custody/CashCustodyPage.tsx`) had only a five-column `DataTable`; at 375 px the
   receipts column pushed the oldest day, the total and "Accept handover" into the table's sideways scroll (x ≈ 567).
   The grand total line had no horizontal padding, so it sat outside the card edge.
3. Fix: below `md` one card per collector (`CustodyCards`: name, receipts, oldest day, total, a full-width
   `min-h-11` "Accept handover"), the table from `md`. The layout switch uses `useWideCalendar()` from `@vereino/ui`
   (the `(min-width: 768px)` media-query store), so only one layout is in the DOM and every test id
   (`custody-person`, `custody-receipts`, `custody-total`, `custody-accept`) stays unique; existing tests at 1280 px are
   unchanged. The receipt list became one `ReceiptList` component used by both layouts. The grand total got the
   card's horizontal padding.
4. Test: TEST-046 (administrator) now opens B-33 at 375 px first: one `custody-card`, and `custody-person`,
   `custody-receipts`, `custody-total`, `custody-accept` and `custody-grand-total` lie inside the viewport (box check,
   which also sees overflow inside a table's own scroll region), no page overflow; then 1280 px shows the table. After
   the handover, at 375 px `handover-number` and `handover-status` of the history lie inside the viewport.

## Decisions

- No cross-module import of `facilities/components/PhoneCards.tsx`: modules do not import each other's components,
  and the card needs an action button, which `PhoneCards` does not have. A small page-local card follows its pattern.
- A JS media query instead of CSS `md:hidden` twins: CSS twins would put every test id in the DOM twice and break
  strict-mode locators in TEST-046, ISSUE-1774 and TEST-L06.

## Files

- `packages/app/src/modules/payments/components/cash-custody/CashCustodyPage.tsx`
- `packages/app/.ai/qa/tests/payments/TEST-046-cash-handover.spec.ts`

## Commands and results

- `yarn generate` → ok; `yarn typecheck` → no errors.
- `yarn test:integration:vereino --filter TEST-046` → 2 passed (2.9m): the administrator test with the new 375 px card checks, and the treasurer test.
- `yarn verify` → all 28 step(s) passed (lint: one pre-existing warning in `packages/ui/src/member/error-summary-model.ts`, not touched here).
- `yarn guard` → no blocking findings.

## Open problems / next steps

- None known.
