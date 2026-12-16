# Run: facilities phase 1 — season rentals for a regular renter (#1243)

- **Trigger:** cezar run `de47e099` (`om-auto-fix-issue`, label `cezar` on #1243), 2026-12-07.
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` phase 1; issue #1243 (refs #1212); branch `feat/issue-1243-facilities-season-rentals`.
- **Approval:** the spec and the Ask First migration (`facilities_rental_series` + `facilities_rentals.series_id`, Q-SR10) were approved by the owner on #1212 (2026-12-06, comment by `wladku`, author association OWNER). No new module, no new dependency.

## Goal

Build phase 1 (REQ-SR01–REQ-SR05): staff enter a renter's weekly season once, preview every date's result, save it as ordinary rentals linked by `series_id`, see the series and cancel it from a date onwards; the renter gets one e-mail per series action.

## Plan

1. **Pure rules** (`lib/rental-series.ts`, `lib/rental-slot-judge.ts`, 100 % unit-tested): the series pattern (P-24 subset, 300 days / 150 dates), the derived status (DD-SR10), cancel-from selection, totals; the per-date judge of the batched assessor (DD-SR09).
2. **Batched assessor** `assessRentalSlots` in `services/rental-slot.ts`: one window read, the pure judge per slot; `assessRentalSlot` becomes its one-slot case.
3. **Data**: entity `RentalSeries`, `Rental.seriesId`, migration, club tables, encryption map, erasure / departure / data export.
4. **Commands** `facilities.rental_series.create` and `facilities.rental_series.cancel_from`; events `facilities.rental_series.created|cancelled`; `seriesId` / `seriesBulk` on the rental events, early return in the per-date e-mail subscribers.
5. **Routes**: `rental-series/quote`, `rental-series` (GET list, POST create), `rental-series/{id}` (GET), `rental-series/{id}/cancel-from`; `seriesId` on the rental list; OpenAPI; isolation inventory and seed.
6. **E-mails** `facilities.rental_series_confirmed` (one cancellation link per date) and `facilities.rental_series_cancelled`, en + pl.
7. **Pages**: Series tab and "New season rental" on B-24, the create form with preview, the series page with "Cancel from date", the series card and "Make a season series" on the rental page.
8. **Integration tests** TEST-SR01…TEST-SR07, run locally one id per run; `yarn verify`.

## Steps

1. Duplicate guard: no other queued/running run for #1243; claimed the issue (assignee, `in-progress`, `🤖` comment naming run `de47e099`, worktree and branch).
2. Read the spec, the facilities rental code (`services/rental-slot.ts`, `commands/rentals.ts`, rental links and e-mails, occupancy, erasure/departure/export contributors) and the P-24 recurrence in `@vereino/core`.
3. Slice A: `lib/rental-slot-judge.ts` (pure per-slot judge, opt-in `rental_start_past`, `pending_request` warning, window helpers) and `lib/rental-series.ts` (pattern, limits, refused/created dates, derived status, cancel-from selection, totals), 100 % unit-tested. `services/rental-slot.ts` reads a window once (`assessRentalSlots`); `assessRentalSlot` is its one-slot case.
4. Slice B: entity `RentalSeries`, `Rental.seriesId`, migration `Migration20261207131308_facilities` (`yarn db:generate`, offline from the snapshot), club tables, encryption map, erasure/departure/data export, RoPA row A8.
5. Slice C: commands `facilities.rental_series.create` / `cancel_from`, routes, OpenAPI, events, `seriesBulk` suppression, two e-mail templates (one cancellation link per date through the delivery secret), isolation inventory + seed.
6. Slice D: B-24 Series tab and "New season rental", create form with preview, series page with "Cancel from date", rental series card and "Make a season series" (`?fromRental=`).
7. Integration tests TEST-SR01…TEST-SR07, each run locally (one id per run).
8. Independent review subagent on the diff; fixed its findings (see Decisions).
9. Regression runs of the affected older tests, `yarn verify`, `yarn guard`.

## Decisions

- A place of another club in the series quote/create answers 422 `facilities_reference_invalid`, as the existing rental quote and create do (the isolation probe accepts 404 or 422 for a `foreign-ref`); a series id of another club answers 404.
- Series routes and commands need the `club_admin` grant (`managesSeries`, `MANAGE_KINDS`): the facility attendant holds `facilities.rentals.manage` for one-off rentals, but the spec gives attendants no series list; TEST-SR06 checks 403. The UI hides the Series tab and actions without the admin-only `facilities.manage`. Spec rows clarified (changelog file).
- Review fixes: the season's occupancy is read in four-week parts (the `activities` session read stops at 2000 rows); cancel-from never takes a date that already started; migration `down()` drops the new table.
- `cancel_from` takes no lock token (`lock: 'none'`): it is serialized on the occupancy lock, so a second concurrent call finds nothing left and answers 409 `rental_series_nothing_to_cancel`, as the spec's J-SR02 failure path says.

## Files changed

- `packages/app/src/modules/facilities/`: `lib/rental-slot-judge.ts`, `lib/rental-series.ts`, `lib/place-scope.ts`, `lib/data-export.ts`, `lib/error-codes.ts`, `lib/club-tables.ts`, `lib/rental-record.ts`, unit tests; `data/entities.ts`, `data/validators.ts`, migration + snapshot; `services/rental-slot.ts`, `rental-series.ts`, `rental-series-mail.ts`, `rental-links.ts`, `charges.ts`, `person-erasure.ts`, `departure-contribution.ts`, `data-export-contribution.ts`, `request-mail-subscriber.ts`; `commands/rental-series.ts`, `shared.ts`, `rentals.ts`, `requests.ts`; `api/rental-series/**`, `api/rentals/route.ts`, `api/shared.ts`; `emails/templates.ts`, `events.ts`, `encryption.ts`, `di.ts`; subscribers (2 new, 2 changed); components (`RentalSeriesForm`, `RentalSeriesList`, `RentalSeriesRecord`, `rental-series-client`, `RentalsTable`, `RentalRecord`, `rentals-client`, `rental-issues`); pages `backend/facilities/rentals/series/**`; `i18n/en.json`, `pl.json`.
- Tests: `packages/app/.ai/qa/tests/facilities/TEST-SR01…SR07`, `_fixtures/rental-series.ts`, `_fixtures/facilities.ts`, `_fixtures/isolation/seed-facilities.ts`, `inventory/facilities.json`.
- Docs: spec status, `.ai/specs/changelog/…/2026-12-07-issue-1243-phase-1.md`, `docs/compliance/ropa.md`, lesson `long-window-occupancy-reads-and-attendant-rental-feature.md`, this log.

## Commands and results

- Unit tests: `npx jest src/modules/facilities` → 29 suites, 308+ tests passed; new libs at 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter <ID>` (local, Testcontainers): TEST-SR01…TEST-SR07 passed on the final build. Earlier failures, fixed: SR07 summary focus (timer before render → effect), axe `label-content-name-mismatch` on the weekday chips (aria-label → visible short + sr-only long name), an `{ exact: true }` pattern in `toContainText`, axe `scrollable-region-focusable` on the platform DataTable's own scroller at 375 px (the list is scanned at desktop width like the other DataTable tests; the 375 px reflow check stays).
- Regressions on the final build: ISSUE-628 (cross-club isolation), TEST-R07, TEST-R17, TEST-R08, TEST-X01, TEST-L07 passed.
- `yarn guard`: no blocking findings.
- `yarn verify`: first run failed at `glossary:check` (Polish "wniosek" is retired → "zgłoszenie"); after the fix one full run passed all 27 steps.

## Open problems / next steps

- Phase 2 (#1244) adds the billing details and the billing list.
