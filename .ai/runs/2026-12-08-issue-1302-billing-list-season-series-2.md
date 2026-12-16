# Run: issue #1302 — billing list names the season series (REQ-SR07), second run

- **Trigger:** cezar `vereino-issue` run `e7166407` (label `cezar` re-added on #1302 after #1295 merged, 2026-12-08), skill `om-auto-fix-issue`.
- **Issue:** #1302; spec `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` (REQ-SR07, TEST-SR08). Owner decision on the issue (2026-12-08): build it, no migration, no dependency, no contract change beyond reading `series_id`.
- **Branch:** `feat/issue-1302-billing-list-season-series-2` (the first run's branch `feat/issue-1302-billing-list-season-series` holds only its log, `.ai/runs/2026-12-08-issue-1302-billing-list-season-series.md`, and stays untouched).

## Steps

1. Duplicate guard: the only other run for #1302 (`9b6ac079`) is `done`; it released its claim because #1295 was open. #1295 is merged now (`3bf7080a1` on `main`).
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
3. `lib/billing.ts`: `BilledRental` and `BillingListRental` carry `series: { id, startsOn, endsOn } | null`; an unregistered renter's series dates share the item key `series:<id>`; `rentalsBySeries` groups an item's rentals per series for the tab; `seriesPeriod` and two CSV columns `series_id`, `series_period` (appended at the end, so positional readers of the old 16 columns keep working).
4. `services/billing.ts`: one scoped read of `facilities_rental_series` (`id`, `starts_on`, `ends_on`) for the series ids of the month's rentals.
5. `api/reports/billing/route.ts`: OpenAPI schema and description name `series` and the `series:<id>` key.
6. `components/BillingListReport.tsx`: with a series among an item's rentals, the rentals are grouped under a link "Season rental <first> – <last>" to the series page, the one-off rentals under "One-off rentals"; without a series the cell is unchanged. New keys `facilities.billing.list.series` and `.oneOff` in `en.json` and `pl.json`.
7. Unit tests in `lib/__tests__/billing.test.ts` (100 % lines, branches and functions of `lib/billing.ts`).
8. TEST-SR08 extended: a registered and an unregistered renter's season series (two Tuesdays in one month at least five weeks ahead, confirmed), the JSON (`series:<id>` one row, `series` on every date), the CSV columns and the series links on the tab.

## Decisions

- **Series named by id and period, not by a pattern text.** The CSV must stay machine-readable and the period (`YYYY-MM-DD/YYYY-MM-DD`) tells two series of one renter apart without translating weekdays; the tab links to the series page for the rest.
- **The series read ignores `deleted_at`.** A rental's series stays its series for billing even if the series row is soft-deleted; a missing row gives a null period (the tab then shows "Season rental").
- **The test uses its own month.** The series dates go into a month of their own so the earlier assertions on `setup.month` (renter totals, the invoice filter, CSV lines) stay as they were.

## Files changed

- `packages/app/src/modules/facilities/lib/billing.ts`, `lib/__tests__/billing.test.ts`
- `packages/app/src/modules/facilities/services/billing.ts`
- `packages/app/src/modules/facilities/api/reports/billing/route.ts`
- `packages/app/src/modules/facilities/components/BillingListReport.tsx`
- `packages/app/src/modules/facilities/i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/facilities/TEST-SR08-billing-details-and-list.spec.ts`
- `.ai/lessons/local-env-auth-secret-breaks-token-hash-lookups.md` (fourth occurrence, the empty-variable workaround)
- `.ai/specs/changelog/2026-12-06-vereino-facility-season-rentals-and-renter-billing/2026-12-08-issue-1302-billing-list-series.md`

## Commands and results

- `npx jest src/modules/facilities/lib/__tests__/billing.test.ts --coverage` → 13 passed; `billing.ts` 100/100/100/100.
- `yarn generate`, `yarn typecheck` → exit 0.
- `yarn spec-changelogs:check` → valid.
- `yarn test:integration:vereino --filter TEST-SR08`:
  1. failed: the first CSV header assertion still expected 16 columns (fixed);
  2. failed: `{"code":"rental_series_conflict","dates":[{"date":"2027-01-19","issues":["zone_not_reservable"]},…]}` — the 15:00 series ran into the 16:00 club training zone of `rentalPitch` (moved to 13:00);
  3. failed: `[internal] no request row for the token` at `heldRequest`; `HEAD`'s unchanged TEST-SR08 failed the same way, so it is the local `.env` `AUTH_SECRET` of lesson `local-env-auth-secret-breaks-token-hash-lookups` (#1303), not this change;
  4. with `AUTH_SECRET= NEXTAUTH_SECRET= AUTH_TOKEN_SECRET=` → `1 passed (1.6m)`.
- `yarn verify` → all 27 steps passed. `yarn guard` → no blocking findings.

## Open problems / next steps

- None known.
