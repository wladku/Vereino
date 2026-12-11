# Run: #1310 — facility rental screens show locale dates and amounts with currency

- **Trigger:** cezar task `b285671f` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue labelled `cezar` by the owner.
- **Issue / spec:** #1310 (bug, priority-low, risk-low); no spec (display fix). Related, out of scope: #1269 (`payments` screens).
- **Branch:** `fix/issue-1310-facility-rental-display-format`.

## Steps

1. Duplicate guard: no other queued or running run for #1310. Issue opened by the owner. Claimed it (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Root cause: the rental screens print `slotLabel` (ISO club date + times) and `minorToAmount` ("250.00", made for form inputs) directly; only the billing list and the owner report format with `Intl`. The rental list, the series detail and the series quote responses carried no currency, so the client could not format money.
3. Fix:
   - `facilities/lib/display-format.ts` (new, pure, 100 % covered): `formatRentalSlot` ("wt., 15 gru 19:30–21:00", both days when a slot crosses midnight), `formatRentalInstant`, `formatCalendarDate` ("wt., 15 gru 2026"), `formatMoney` ("250,00 zł").
   - Additive response field `currency` (the club currency from `clubRequestSettings`): rental list items (`afterList` hook `attachRentalFacts`), `GET /api/facilities/rental-series/{id}` and `POST /api/facilities/rental-series/quote`.
   - Call sites: series form preview (totals, each date, the conflict message), series page (period, totals, each date, exception dates), series list (period), rentals list (slot, amount), rental page (slot, amount, deadlines, accepted/verified instants), rental action dialogs (slot, amount, cancellation deadline), attendant Rentals tab (slot, amount).
   - Column label "Amount (PLN)" / "Kwota (PLN)" → "Amount" / "Kwota": every cell under it now carries the currency.
   - `minorToAmount`, `slotLabel`, `clubDateOf` stay for inputs, CSV and e-mails (unchanged).
4. Integration tests that asserted ISO dates updated to the locale text: TEST-R07 (rental page slot), E08-S02 (rentals list slot), TEST-SR07 (conflict message); fixture helpers `shortDayText` and `calendarDateText` in `_fixtures/facilities.ts` compute the expected text from the page's `lang`. Amount assertions (`toContainText('250')`) hold for "250,00 zł".

## Decisions

- Currency comes from the server responses (the pattern of the billing list, owner report and requests queue) rather than a new client-side settings read: the attendant has no club settings feature, and the field is additive (BACKWARD_COMPATIBILITY: adding a response field is non-breaking).
- The quote panel of a single rental (`RentalQuotePanel`, header "Kwota (PLN)") is left as it is: not listed in the issue and its quote response has no currency.

## Commands and results

- `npx jest src/modules/facilities`: 31 suites, 327 tests passed; `display-format.ts` 100 % lines, branches, functions.
- `yarn generate` ok; `yarn typecheck` ok.
- Integration, one id per run (with `AUTH_TOKEN_SECRET` exported, lesson `local-env-auth-secret-breaks-token-hash-lookups`; the `.env` the run's own `yarn generate` wrote was deleted afterwards): TEST-SR07 passed (1.8m), TEST-R07 passed (1.9m), E08-S02 passed (1.8m), TEST-R13 passed (2.2m).
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None known.
