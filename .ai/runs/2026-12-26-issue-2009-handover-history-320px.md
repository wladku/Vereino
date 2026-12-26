# Run: #2009 — handover history state cut off at 320 px on Cash to settle

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #2009), skill `om-auto-fix-issue`.
- **Issue:** #2009 (owner's QA nit on #2001 / #1982). Route: `backend-ui` + `debugging`; spec gate `direct` (UI bug fix).
- **Branch:** `fix/issue-2009-handover-history-state-320px`.

## Steps

1. Duplicate guard: no other queued or running run for #2009. Claimed the issue (assignee, `in-progress`, 🤖 claim comment).
2. Cause: the B-33 handover history (`payments/components/cash-custody/CashCustodyPage.tsx`) is a seven-column
   `DataTable` on every width. The platform `DataTable` ignores `meta.priority` (its `responsiveClass` returns `''`),
   so all columns render and the table scrolls sideways inside its own region; at 375 px the number and state columns
   happened to fit, at 320 px the state column lay past the viewport edge.
3. Fix: below `md` one card per handover (`HandoverCards.tsx`: number and state in the card head, then collector,
   amount, time, receiver and receipts), with its own heading, loading and error states and a Previous/Next pager
   (the pattern of `ChargeCards`, #1983). The table stays from `md`. The switch is the same `useWideCalendar()` as the
   collector cards of #1982, so only one layout is in the DOM and `handover-number` / `handover-status` stay unique.
   The state cell (`HandoverState`, with a rejection's reason) and the collector link (`HandoverCollector`) moved into
   `HandoverCards.tsx` and are used by both layouts. New i18n key `payments.cashCustody.history.pages` (pager label);
   the pager's buttons reuse `payments.charges.cards.previousPage|nextPage|pageOf`.
4. Test: TEST-046 (administrator), after the handover, checks the history at 375 and 320 px: one `handover-card` with
   the `RG` number and the collector, `handover-number` and `handover-status` inside the viewport, no page overflow;
   then 1280 px shows the table again (no card, the number in the table).

## Decisions

- Cards instead of hiding columns: `meta.priority` has no effect in the installed `DataTable`, and an ejected or patched
  `DataTable` is Ask First; the card layout is the one #1982 and #1983 already use on the phone.

## Files

- `packages/app/src/modules/payments/components/cash-custody/HandoverCards.tsx` (new)
- `packages/app/src/modules/payments/components/cash-custody/CashCustodyPage.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/TEST-046-cash-handover.spec.ts`

## Commands and results

- `yarn generate` → ok; `yarn typecheck` → no errors.
- `yarn test:integration:vereino --filter TEST-046`, first run → 1 failed: axe `definition-list` / `dlitem` (serious) on
  B-33 in both schemes; the receipts `Detail` was wrapped in an extra `<div>` inside the `<dl>`. Fixed by giving
  `Detail` a `wide` prop (`col-span-2` on its own wrapper). Rerun → 2 passed (2.2m).
- `yarn verify` → stopped at `ds:check` (arbitrary `min-[360px]` variant); switched to a plain two-column grid as
  `ChargeCards` uses, `yarn format`, resumed `--from format:check` → all 21 remaining steps passed (generate,
  typecheck, entity-tables, typecheck:packages, typecheck:qa, lint had passed in the first run).
- `yarn test:integration:vereino --filter TEST-046` on the final code → 2 passed (2.1m).
- `yarn guard` → no blocking findings.

## Open problems / next steps

- None known. Paging the cards past 20 handovers is not exercised by a test (needs 21 handovers); the pager calls the
  same `setPage` as the table's.
