# Run — issue #1532: localised dates in the bans table and the rate, zone and closure labels

- **Trigger:** Cezar run `2ecfc4db-4ccb-4d7c-8e1c-c7f41c5f529e`, label `cezar` on #1532 (owner-filed follow-up of PR #1478), skill `om-auto-fix-issue`.
- **Issue:** #1532 — follow-up to #1474 / PR #1478.
- **Spec:** none changed (display-only bug fix).
- **Branch:** `fix/issue-1532-facilities-iso-date-labels`.
- **Route:** `direct` (`debugging` + `backend-ui`; no contract, schema, migration or new dependency).

## Steps

1. Duplicate guard: no other run for #1532. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Root cause: `BansTable` printed `startsOn`/`endsOn` raw (`YYYY-MM-DD`) and `revokedAt` and the incident picker through `instantLabel` (`YYYY-MM-DD HH:mm`, browser zone); the ban prefill from an incident (`IncidentsTable.banPrefillOf`) did the same; `validityLabel` put the raw `validFrom`/`validTo` into `facilities.validity.*`; `periodLabel` built the closure period from `instantLabel`.
3. Added `formatRentalPeriod(startsAt, endsAt, timeZone, locale)` to `lib/display-format.ts` (the slot formatter, or the one known end) with unit tests that assert no ISO date in either locale; removed `periodLabel`; `validityLabel` now takes the locale and formats both days with `formatCalendarDate`.
4. `ZonesTable`, `RatesTable` pass `useLocale()`; `ClosuresTable` passes `useLocale()` and `useRentalTimeZone()`; `BansTable` formats the days with `formatCalendarDate` and the revocation and incident picker with `formatRentalInstant`; `IncidentsTable` builds the prefilled incident label (and the prefilled reason text) the same way, with its existing club zone.
5. Integration tests: `E08-S01` opens zones, rates and closures in EN and PL and asserts the localised day and no ISO date in the table; `E08-S06` asserts the revoked ban's localised day and no ISO date (EN and PL) and the "Issue ban" incident picker's localised incident day with no ISO date in the list.

## Decisions

- Validity dates are calendar dates (`calendarDateSchema`), so they use `formatCalendarDate` (weekday, day, month, year), not `formatRentalInstant`; ban days likewise.
- Kept in machine format: form inputs (`<input type="date">`, the records' `instantLabel`-based input values), CSV exports (server side, untouched), and the other facilities lists outside the issue (`IncidentsTable` list cells, `MaintenanceTable`, `PlaceMaintainers`, `club-places/MaintenanceList`, which still use `instantLabel`).
- The ban reason prefilled from an incident ("Incident of {date} …") now carries the localised date: it is free text that staff edit and that the bans table shows, so an ISO date there would bring the issue back.

## Commands and results

- `yarn generate`, `yarn typecheck` — green.
- `npx jest src/modules/facilities/lib/__tests__/display-format.test.ts` — 11 passed.
- `yarn test:integration:vereino --filter E08-S01` — 2 passed (2.1m).
- `yarn test:integration:vereino --filter E08-S06` — first two runs failed in the new test code, not in the date checks: `expect(banDialog).toBeHidden()` after two Escape presses (the dialog stays open), then `expect(page.getByRole('listbox')).toBeHidden()` (the institution lookup inside the dialog is a listbox too). The dialog now closes through Cancel and the listbox checks are narrowed to the incident option's list. Third run: 1 passed (1.8m).
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Remaining machine dates in facilities lists: incidents table cells, maintenance table and maintainers (`instantLabel`). Candidate for one more follow-up.
