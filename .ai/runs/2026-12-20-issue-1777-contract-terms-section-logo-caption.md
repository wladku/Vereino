# Run: contract terms column and "club" logo caption on sections (#1777)

- **Date:** 2026-12-20
- **Trigger:** cezar `vereino-issue` run (`om-auto-fix-issue`), issue #1777 (E57-S04, epic #1773, gap analysis P7).
- **Branch:** `feat/issue-1777-contract-terms-section-logo-caption` (off `main` `7bf8f5308`)
- **Spec:** none (UI polish against the mockup, D-031; no contract, migration or new module).

## Goal

Re-check mockup items B-07 (a terms column for management agreements on the contracts table, `app.ts:1490`) and B-04
(a "club" caption beside a section that shows the club's logo, `app.ts:1439`) on `main`; build what is missing in one PR.

## Steps

1. Duplicate guard: the only other run for 1777 (`4c5a64f7`) was created later and is cancelled; this run proceeds.
2. Re-check on `main`: `ContractsTable.tsx` has Party, Kind, From, Until, Base, Per unit, Match and Updated, no terms;
   `SectionsTable.tsx` shows the effective logo (`data-logo-source`) without a caption. Both missing.
3. `lib/contracts.ts`: `facilityTermsNote(t, dayForm, kind, terms)` — the one-line terms text of a
   `facility_management` contract ("pay 5 days before the start; unpaid rentals cancelled automatically"), null for any
   other kind; unset days read "pay 3 days before the start (default)" (the facilities default named by the form help).
   Unit tests in `lib/__tests__/contracts.test.ts`.
4. `ContractsTable.tsx`: a Terms column (`truncate: false`, the text wraps); plural form via `pluralForm` of
   `lib/public-page.ts`.
5. `SectionsTable.tsx`: the club's logo on a section gets the caption `club_core.sections.clubLogo` ("club"/"klubu",
   the mockup's wording); an own logo or the initial gets none.
6. Catalogs en/pl: `club_core.contracts.columns.terms`, `club_core.contracts.terms.*` (plural forms one/few/many/other in
   both), `club_core.sections.clubLogo`.
7. Integration test `club_core/ISSUE-1777-contract-terms-and-section-club-logo.spec.ts` (fictional club KS Victoria
   institutions and sections) with two screenshots.

## Decisions

- **Column header "Terms", not the mockup's "Notes":** the mockup's notes cell holds exactly the management agreement's
  rental terms; free-text contract notes would need a new column (owner question 9 of the 2026-12-13 analysis, a
  migration), so the column shows what the app stores.
- **No cross-module import of the facilities default:** the 3-day default is in the text, as the contract form's help
  text already states it.

## Commands and results

- `yarn workspace @vereino/app jest src/modules/club_core/lib/__tests__/contracts.test.ts` — 13 passed.
- `yarn typecheck` — exit 0.
- `yarn test:integration:vereino --filter ISSUE-1777` — first run passed but the screenshot showed the Terms text cut
  with an ellipsis (platform default truncation) and logos not yet loaded; fixed with `truncate: false`, a
  no-ellipsis assertion and `networkidle` before the screenshot; second run: 1 passed (2.5 min).
- `yarn verify` — first run failed at `lint` (`restrict-template-expressions` in the new unit test); fixed with `String(v)`; `yarn verify --from lint`: all 23 steps passed.

## Open problems / next steps

None.
