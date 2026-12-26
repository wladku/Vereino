# Run: bank statements on the phone — the transfer decision inside 375 px (#1981)

- **Trigger:** cezar `vereino-issue` run (`om-auto-fix-issue`), issue labelled `cezar` by the owner.
- **Issue / branch:** #1981 / `fix/issue-1981-bank-statements-phone-transfer-decision`.
- **Route:** `backend-ui` + `debugging` (direct fix, no spec: a layout defect with stated acceptance criteria).

## Steps

1. Duplicate guard: no other queued or running run for #1981. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Cause: `BankStatementPage` renders the queue only through the platform `DataTable`, whose column `meta.priority` hides nothing (`responsiveClass` returns `''`; the table scrolls sideways by design). At 375 px the seven columns pushed the row menu to x ≈ 1071.
3. Fix: below `md` (768 px) the queue is a list of cards (`BankTransferCards.tsx`), one per transfer, drawn from the same column definitions: amount and day with the status, sender and title, then payer, allocation and reason, then the decision as full touch-size buttons (`min-h-11`) carrying `data-bank-row-actions`, so a decision still moves the focus to the next card. The page heading (h1) and "Accept cash" sit above the cards; a previous/next pager replaces the table's pagination. The table stays from `md`.
4. Only one layout is mounted (`useSyncExternalStore` over `mediaQueryStore` from `@vereino/ui`, server snapshot = wide, as `useWideCalendar` does): rendering both with CSS would duplicate `bank-transfer-payer`, `bank-action-*` etc., and TEST-042 reads `getByTestId('bank-transfer-payer')` in strict mode.
5. With the table mounted only from 768 px, its `sm:hidden` row menu (under 640 px) could never show any more, so it was removed; the row keeps its inline buttons.
6. TEST-C05: the last block ("under 640 px the decisions fold into the row menu") described the replaced layout; it now asserts at 375 px, on To confirm and Unmatched, that each transfer is a card with its day, sender, title and decision buttons inside the viewport, that no row menu is left, that only the import history is still a table, and `expectNoPageOverflow(page, 375)`. Its 1280 px assertions are unchanged.

## Decisions

- Cards in the payments module instead of importing `facilities/components/PhoneCards.tsx`: a cross-module import of internals is not allowed, and the facilities cards have no action slot. A shared primitive would need a second consumer of the same shape first (AGENTS.md).
- Columns injected into `payments.bank_transactions` by an extension would show only in the table, not on the card (none exist today).

## Files changed

- `packages/app/src/modules/payments/components/bank/BankTransferCards.tsx` (new)
- `packages/app/src/modules/payments/components/bank/BankStatementPage.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json` (`payments.bank.cardActions`, `payments.bank.pages.*`)
- `packages/app/.ai/qa/tests/payments/TEST-C05-bank-row-buttons-and-import-delete.spec.ts`

## Commands and results

- `yarn generate && yarn typecheck`: exit 0.
- `yarn test:integration:vereino --filter TEST-C05`: `1 passed (3.8m)`; again on the final code after the lint fixes: `1 passed (3.0m)`.
- `yarn test:integration:vereino --filter TEST-042`: `1 passed (3.1m)`.
- `yarn verify`: first run failed at `lint` with 4 errors in this change (`no-non-null-assertion` ×3 in TEST-C05's viewport helper, `no-base-to-string` in `BankTransferCards`' plain-cell fallback); fixed, then `format:check` failed on `BankStatementPage.tsx` (fixed with `yarn format`); final full run: `[verify] all 28 step(s) passed`.
- `yarn guard` (compared with `7eee7848f`): no blocking findings.
- The run was interrupted by a provider usage limit; cezar autosaved the work as an unsigned commit, which was reset (`git reset --soft`) and recommitted signed off.

## Open problems / next steps

- None known.
