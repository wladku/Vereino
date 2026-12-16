# Run: #1313 — season rentals for the facility attendant (owner decision)

- **Trigger:** cezar task `256694e8` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue labelled `cezar` after the owner's decision comment (2026-12-08).
- **Issue / spec:** #1313; `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` (REQ-SR03, REQ-SR04, REQ-SR06, *Users, Permissions, and Scope*, UI table, D-029 exception).
- **Branch:** `fix/issue-1313-season-rentals-attendant-access`.

## Steps

1. Duplicate guard: no other queued or running run for #1313. Claimed the issue (assignee, `in-progress`, claim comment naming this run).
2. Verified: not only the UI but every series route and both series commands were limited to the `club_admin` grant (`managesSeries`, `MANAGE_KINDS`); the issue's premise that "the API follows the spec" held for the feature gate only. The spec's own permission row said the attendant gets 403 on every series route, so spec, API and UI all change together, as the owner asked.
3. Server: `seriesPlaceIds` (replaces `managesSeries`) narrows the list and the read to the attendant's `facility_operator` places (403 `scope_denied` for another place or a caller with neither grant); the read returns empty billing details unless `billingDetailsAllowed`; quote, create and cancel-from use `PLACE_KINDS`; create refuses billing input from the attendant (403 `scope_denied`, as on a one-off rental).
4. Client: `RentalRecord` shows the series card to everyone with `facilities.rentals.manage`, on the phone linking to the new `/club/facility/rentals/series/[id]` (`ClubSeriesPage`, `RentalSeriesRecord` `phone` variant: back to the Rentals tab, dates open their phone rental pages, "Cancel from date", 403 → access-denied state through `nullWhenForbidden`); the B-24 Series tab, "New season rental" and "Make a season series" follow `facilities.rentals.manage`; the series form hides the invoice section and skips its prefill without billing access.
5. Spec: REQ-SR03/SR04, the permissions table, the UI table (two phone rows, the "Make a season series" gate), the attendant's UI architecture row, the D-029 exception (entering stays in the panel; revisit 2027-03-01), TEST-SR06 and new TEST-SR09 rows, traceability; changelog file `2026-12-08-issue-1313-attendant-series.md`.
6. Tests: unit `place-scope.test.ts` (`seriesPlaceIds`); TEST-SR06 rewritten for the attendant of the place and of another place; TEST-SR09 (phone UI).

## Decisions

- A series of another place answers 403 `scope_denied` (as the commands' `assertInScope` does for cancel-from), not 404: D-034's "answer like unknown" is about other clubs, which still get 404.
- The billing list stays with `facilities.reports.view` (owner decision 3); no new permission, migration or dependency.
- The research decision record D-029 is read-only; the exception lives in the spec, as the owner asked.

## Commands and results

- `yarn typecheck` — pass; `yarn generate` — pass.
- `npx jest src/modules/facilities/lib/__tests__/place-scope.test.ts` — 15 passed.
- `yarn test:integration:vereino --filter TEST-SR06` — 1 passed (1.6m).
- `yarn test:integration:vereino --filter TEST-SR09` — 1 passed (1.5m), first run.
- `yarn test:integration:vereino --filter TEST-SR07` — 1 passed (1.6m).
- `yarn guard` — no blocking findings.
- `yarn verify` — all 27 steps passed.

## Open problems / next steps

- Revisit on 2027-03-01 whether `/club/facility` gets "New season rental" (spec D-029 exception).
