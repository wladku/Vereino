# Run — issue #1309: season rentals' Series tab and billing list as cards on a phone

- **Trigger:** cezar `vereino-issue` run `bfccd9a0` on the `cezar` label of #1309 (2026-12-08), skill `om-auto-fix-issue` (route: bug → direct fix, `backend-ui` + `testing`).
- **Spec:** `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` (lines 202, 218, 220, REQ-SR07: "cards on a phone, table from `md`").
- **Branch:** `fix/issue-1309-season-rentals-mobile-scroll`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1309. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Checked the installed `DataTable` (`@open-mercato/ui/backend/DataTable.tsx`): `meta.priority` no longer hides columns ("horizontal scroll handles narrow viewports"), and it has no card or custom-body mode — so a phone layout has to live next to it.
3. Added `components/PhoneCards.tsx`: one card per row below `md`, built from the same `columns` the table gets (first column = card heading, optionally a link; the rest = header label + cell). The billing list's rentals cell is therefore shared with the table, so PR #1305 (#1302), which replaces that cell with series-grouped rentals, shows on the cards with no extra change and only touches different lines of `BillingListReport.tsx`.
4. `RentalSeriesList.tsx`: phone section (title, "New season rental", load error, loading, cards linking to the series page, previous/next pager with "Page N of M") and the `DataTable` wrapped in `hidden md:block`, unchanged from `md`.
5. `BillingListReport.tsx`: cards per renter next to the table wrapped in `hidden md:block`; loading, empty, error and the totals line stay shared.
6. New i18n keys `facilities.common.previousPage|nextPage|pageOf|pages` (en, pl).
7. Tests: TEST-SR07 English pass checks the series card at 375 px (renter, place, start date, dates left, status, link to the series), the table hidden, no page or card overflow, axe; at 1280 px the table shows and the card is hidden. TEST-SR08 checks per locale at 375 px one renter card with billing details, rentals and total, no table, no card overflow; at 1280 px the table shows.

## Decisions

- Column-driven cards instead of hand-written card markup: no duplicated cell code, and a column added to either table later reaches the phone too. Cells may read only `row.original` (all of these do).
- Pure CSS switch (`md:hidden` / `hidden md:block`) as the issue suggests; the "New season rental" action renders in both copies, the hidden one is `display: none` and out of the accessibility tree.
- Out of scope per the issue: `RentalsTable.tsx`, the platform header, attendant access, CSV.

## Commands and results

- `yarn generate`, `yarn typecheck`: green.
- `yarn format`: 2 files reformatted.
- `yarn test:integration:vereino --filter TEST-SR07`: 1 passed (1.7 m).
- `yarn test:integration:vereino --filter TEST-SR08`: first run failed in setup, before the phone section: `Error: [internal] no request row for the token` (`.env` `AUTH_SECRET` vs the runner's secret, lesson `local-env-auth-secret-breaks-token-hash-lookups`); rerun with an exported `AUTH_TOKEN_SECRET`: 1 passed (1.7 m).
- `yarn verify`: failed at `lint` — `PhoneCards.tsx 15:35 error Unsafe return of a value of type any (@typescript-eslint/no-unsafe-return)` and a warning on an always-falsy guard; fixed (typed cast, `columns.length === 0` guard); `yarn verify --from lint`: all 23 steps passed (generate and the typechecks passed in the first run; `yarn typecheck` rerun after the fix: green).

## Lessons

- New: `.ai/lessons/datatable-has-no-phone-cards.md`.

## Open problems / next steps

- PR #1305 also edits `BillingListReport.tsx` and TEST-SR08; whichever merges second resolves a small, mechanical conflict (different hunks).
