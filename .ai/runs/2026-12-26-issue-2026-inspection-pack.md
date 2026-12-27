# Inspection pack of a group and month (E60-S01, phase 1)

- **Date:** 2026-12-26
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue through a Cezar run
- **Trigger:** label `cezar` on issue #2026 (owner-authored)
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md` phase 1; #2026 (epic #2025); branch `feat/issue-2026-inspection-pack-group-month`
- **Status:** completed

## Goal

Build phase 1 of the spec: the read-only inspection pack (API, phone page, print page), feature
`training.inspection.view`, tests TEST-SP00…SP03 and the 375 px axe scan in both locales. No migration, no claim about
what PZPN requires.

## Steps

1. Duplicate guard (only this run for #2026), claim (assignee, `in-progress`, `🤖` comment).
2. Characterization test `TEST-SP00` (single-outline print page and list order as they were).
3. `training/lib/coverage.ts` (month and week windows, session coverage) and `lib/inspection.ts` (which groups a
   caller's grants reach), unit-tested at 100 %.
4. `activities.occurrenceFacts.sessionsOfGroupBetween` (additive method on the existing internal DI contract) and the
   `training` directory wrappers `groupSessionsBetween`, `listGroups`.
5. `training/services/inspection.ts` and `GET /api/training/inspection` (openApi, 403 by feature, 404
   `group_not_in_scope`), the new error code, the feature in `acl.ts` and seeded on coach and coordinator in
   `@vereino/core` `roleCatalogue` (club admin holds `training.*`).
6. Phone page `/club/training/inspection` ("For an inspection" on the outline list) and print page
   `/club/training/inspection/print`, reusing the single-outline sheet (`OutlineSheet`, exported) and a shared
   server helper for the print labels; i18n en/pl.
7. Isolation inventory probes for the new route; tests TEST-SP01 (counts, series cover, cancelled, 375 px axe in both
   locales and schemes), TEST-SP02 (scope), TEST-SP03 (print).

## Decisions

- `groupId` and `month` are optional on the route: the first reachable group and the club's current month — one call
  fills the phone page's group picker (`groups` in the answer). Additive to the spec's contract.
- `sheets=1` adds the outlines in the print layout; the phone page does not load them.
- A series outline is printed once per session it covers, with that session's date in its header.
- The answer and the sheets omit `createdAt`/`updatedAt` (gate answer Q6); the tests assert it.
- Polish copy says "termin" (glossary check retires "zajęcia").

## Files changed

- `packages/app/src/modules/training/`: `acl.ts`, `api/inspection/route.ts`, `services/inspection.ts`,
  `services/directory.ts`, `lib/coverage.ts`, `lib/inspection.ts`, `lib/error-codes.ts` (+ tests), components
  `InspectionPage.tsx`, `InspectionPrintPage.tsx`, `inspection-client.ts`, `print-labels.ts`, `OutlinePrintPage.tsx`
  (sheet exported), `OutlinesListPage.tsx` (entry link), pages under `frontend/club/training/inspection/`,
  `outlines/[id]/print/page.tsx`, i18n en/pl.
- `packages/app/src/modules/activities/services/occurrence-facts.ts`.
- `packages/core/src/roles.ts`.
- `packages/app/.ai/qa/tests/`: `_fixtures/inspection.ts`, `training/TEST-SP00…SP03`, isolation inventory `training.json`.
- Spec status `In progress` and changelog file `2026-12-26-issue-2026-phase-1.md`.

## Commands and results

- `yarn verify`: green (first run stopped at `typecheck:qa` — nullable `occurrenceDate` in the fixture; then `lint` —
  `no-unnecessary-type-conversion` in TEST-SP03; then `glossary:check` — "zajęcia" in pl.json; then `qa-texts:check` —
  a `/createdAt|updatedAt/` regex read as a UI text; each fixed and resumed; final run from `typecheck:qa` to `build`
  all pass, earlier steps passed in the first run).
- `yarn test:integration:vereino --filter TEST-SP00|TEST-SP01|TEST-SP02|TEST-SP03`: 1 passed each.
- `yarn test:integration:vereino --filter ISSUE-628` (isolation probes of the new route): 1 passed (8.3m).

## Open problems

- The "walk on the phone with the sandbox preview" of the exit gate is for the owner (this run never touches the
  sandbox).

## Next steps

- Phase 2 (season plan) and phase 3 (review) of the spec, separate issues.
