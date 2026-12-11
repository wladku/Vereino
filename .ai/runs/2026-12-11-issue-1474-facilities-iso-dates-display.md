# Run — issue #1474: localised dates in the rental quote, billing list and owner report

- **Trigger:** Cezar run `944d2a2a-9a64-489b-80ad-4e8b05557885`, label `cezar` on #1474 (owner-filed), skill `om-auto-fix-issue`.
- **Issue:** #1474 — follow-up to #1443 (#1352), QA notes of #1443 and #1320.
- **Spec:** none changed (display-only bug fix).
- **Branch:** `fix/issue-1474-facilities-iso-dates-display`.
- **Route:** `direct` (`debugging` + `backend-ui`; no contract, schema, migration or new dependency).

## Steps

1. Duplicate guard: no other run for #1474. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Root cause: the three screens still used the machine-format helpers — `instantLabel` (`YYYY-MM-DD HH:mm` in the browser zone) in `RentalQuotePanel`, `slotLabel` (`YYYY-MM-DD HH:mm–HH:mm`) in the billing list and owner report rows, and the raw `YYYY-MM-DD` series dates and report period in `facilities.billing.list.series` / `facilities.reports.owner.periodRange`.
3. Swapped them for the shared display formatters of `lib/display-format.ts` (#1310): `formatRentalInstant(value, timeZone, locale)` for the quote's payment and free-cancellation deadlines (slot dialog and both move dialogs share `QuotePanel`), `formatRentalSlot` for the report rows, `formatCalendarDate` for the series heading and the period label. `RentedHoursReport` uses the same `periodRange` label, so it got the same change.
4. Exports kept: the billing list and owner report CSV links (`format=csv`) are server-side and unchanged; only on-screen text changed.
5. Integration tests: `E08-S02` asserts the quote deadlines read "Sat, Dec 19 15:00"-like text and no ISO date in the quote box; `TEST-025` opens the owner report in PL and EN and asserts the localised first day of the period and no ISO date anywhere on the report; `TEST-SR08` asserts the phone card's rentals carry the localised day and no ISO date (PL and EN), and its series-heading checks now expect the localised dates instead of the ISO ones.

## Decisions

- No component unit test: Vereino unit tests run in node over `lib/**` (S13.1, pages are covered by integration tests); the formatters themselves are already 100 % covered. The issue's "test that renders each of the three" is met by the integration assertions above.
- `BansTable` (`revokedAt`) still uses `instantLabel`; it is outside the issue's three screens, left for a follow-up.

## Commands and results

- `yarn generate`, `yarn typecheck` — green.
- `yarn test:integration:vereino --filter TEST-025` — 1 passed (1.7m).
- `yarn test:integration:vereino --filter TEST-SR08` — 1 passed (1.9m).
- `yarn test:integration:vereino --filter E08-S02` — 1 passed (1.8m).
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Other facilities screens still show machine dates: `BansTable` (revoked at, incident picker), the validity and period labels of rates, zones and closures (`validityLabel`, `periodLabel` in `facilities-client.ts`). Worth one follow-up issue for the remaining facilities lists.
