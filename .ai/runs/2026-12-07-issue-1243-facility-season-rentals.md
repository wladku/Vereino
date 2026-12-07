# Run: facilities phase 1 — season rentals for a regular renter (#1243)

- **Trigger:** cezar run `de47e099` (`om-auto-fix-issue`, label `cezar` on #1243), 2026-12-07.
- **Spec / issue / branch:** `.ai/specs/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` phase 1; issue #1243 (refs #1212); branch `feat/issue-1243-facilities-season-rentals`.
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

(filled in as the run goes)

## Decisions

- A place of another club in the series quote/create answers 422 `facilities_reference_invalid`, as the existing rental quote and create do (the isolation probe accepts 404 or 422 for a `foreign-ref`); a series id of another club answers 404.
- `cancel_from` takes no lock token (`lock: 'none'`): it is serialized on the occupancy lock, so a second concurrent call finds nothing left and answers 409 `rental_series_nothing_to_cancel`, as the spec's J-SR02 failure path says.

## Files changed

(filled in at the end)

## Commands and results

(filled in at the end)

## Open problems / next steps

- Phase 2 (#1244) adds the billing details and the billing list.
