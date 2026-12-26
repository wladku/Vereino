# Run: issue #1983 — Charges list on the phone (cards below `md`)

- **Trigger:** Cezar run `2f5a5891-9f9f-447a-9f2e-84a378102ecf` (label `cezar` on #1983, `om-auto-fix-issue`).
- **Issue:** #1983 (found in the phone review round 4, #1959). Risk low, quality.
- **Branch:** `fix/issue-1983-charges-list-phone-overflow`.

## Goal

At 375 px B-21 Charges (`/backend/payments/charges`) showed only the person and a cut fee name; amount, due date,
remaining and status needed a sideways scroll. Each charge must show person, period, remaining and status (and open the
charge) without a horizontal scroll; search, filters, perspectives and pagination keep working; an integration test at
375 px asserts no row content outside the viewport.

## Decisions

- **One `DataTable`, cards instead of its rows on a phone.** The platform `DataTable` has no phone mode: its table has
  `min-w-[640px]` and scrolls sideways. Duplicating the toolbar for a phone section (the `facilities/PhoneCards`
  pattern) would also duplicate the actions' test ids (`charges-export`, `generate-period-open`, …) in the DOM and break
  older tests in strict mode. So on a phone (`useIsMobile` from `@open-mercato/ui`, the `md` breakpoint) the table
  element is hidden (class `vereino-table-rows-hidden` in `src/app/globals.css`; the arbitrary variant
  `[&_table]:hidden` fails `ds:check`, and `globals.css` already scopes platform-component overrides by class) and `ChargeCards` renders one card per row after it; the
  toolbar (search, filters, actions) and the platform pager stay the table's own. A second pager follows the cards so
  a 50-card page does not need a scroll back up.
- **JS breakpoint, not CSS only.** The cards render only on a phone, so the desktop DOM holds each charge once and no
  desktop test sees duplicate text or test ids.
- **Own card, not `facilities/PhoneCards`.** A business module may not import another module's components; the charge
  card also needs its own layout (two-column details, discount line, payer-missing marker).
- `OverdueBadge` moved to `ChargeOverdueBadge.tsx` (used by the table, the cards and the record) to avoid an import
  cycle between `ChargesTable` and `ChargeCards`.

## Files changed

- `packages/app/src/modules/payments/components/ChargeCards.tsx` (new), `ChargeOverdueBadge.tsx` (new),
  `ChargesTable.tsx`, `ChargeRecord.tsx` (import path); `packages/app/src/app/globals.css`.
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`: `payments.charges.cards.*`.
- Tests: new `payments/ISSUE-1983-charges-cards-on-the-phone.spec.ts`; updated `E07-S01` (discount and payer marker
  read from the cards at 375 px), `E07-S02` (after the 320 px overflow check the charge opens from its card),
  `E20-S03` (at 375 px the status pills are counted in the cards).

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1983`: 1 passed (3.3m); `E07-S01`: 2 passed; `E07-S02`: 1 passed;
  `E20-S03`: 1 passed.
- `yarn verify`: failed at `format:check` (three new/changed files unformatted; fixed with `yarn format`), then at
  `ds:check` (`src/modules/payments/components/ChargesTable.tsx:343:43 [arbitrary-tailwind]`; replaced by the
  `globals.css` class). Final results in the PR body.

## Open problems / next steps

- Paging beyond 50 charges on the phone is not covered by the new test (it would need 51 charges); both pagers call the
  same `navigate({ page })`.
