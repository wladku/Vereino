# Run: issue #1302 — billing list names the season series (REQ-SR07)

- **Trigger:** cezar `vereino-issue` run `9b6ac079` (label `cezar` on #1302, 2026-12-08), skill `om-auto-fix-issue`.
- **Issue:** #1302; spec `.ai/specs/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` (REQ-SR07, TEST-SR08).
- **Branch:** `feat/issue-1302-billing-list-season-series` (no PR opened).

## Steps

1. Duplicate guard: no other queued or running run for #1302.
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
3. Read `facilities/lib/billing.ts`, `api/reports/billing/route.ts`, `components/BillingListReport.tsx`, `services/billing.ts` and `data/entities.ts`.
4. Found the blocker: `main` (03b3b6e4d) has no `facilities_rentals.series_id` column and no rental series entity. Both come with phase 1 of the spec, PR #1295 (`feat/issue-1243-facilities-season-rentals`), which is still open (labels `review`, `needs-qa`; mergeable, no failing checks).
5. Stopped without code changes and released the claim with a comment asking to relabel the issue `cezar` once #1295 is merged.

## Decisions

- **Neither a stacked PR on #1295 nor a PR against `main` carrying #1295's diff.** The merge train squash-merges #1295, so a stacked branch would conflict. A PR with #1295's diff would duplicate its review. The issue itself says "After #1295".

## Files changed

- This run log only.

## Commands and results

- `gh pr view 1295` → `state: OPEN`, `mergedAt: null`.
- `grep series data/entities.ts` (Rental, lines 146–308) → no `series_id`.

## Next steps

- After #1295 merges: group an unregistered renter's rentals by `series_id` (`series:<id>` key) in `billingList`. Add `seriesId` (and a series label) to `BillingListRental`, the route schema, the CSV (`series` column) and `BillingListReport`. Extend `billing.test.ts` and TEST-SR08.
