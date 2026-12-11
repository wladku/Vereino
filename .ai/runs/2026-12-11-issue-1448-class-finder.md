# Run: issue #1448 — public club page class finder by birth year

- **Trigger:** cezar `vereino-issue` run `6cad1df3` (issue labelled `cezar`), 2026-12-11.
- **Issue:** #1448 (owner decision on the issue: approved as written; no dependency, migration or new public endpoint).
- **Branch:** `feat/issue-1448-find-classes-by-birth-year`.

## Steps

1. Duplicate guard: no earlier run of #1448. The owner comment asks to build #1447, #1448 and #1449 one after another;
   #1447's run was still in progress, so the run first stopped without a claim and commented on the issue.
2. The owner then told the run to continue autonomously; claimed #1448 (assignee, `in-progress`, claim comment) and
   kept the change to its own component with one insertion in P-01 to limit overlap with #1447.
3. `@vereino/core`: `birthYearFit(year, date, rule)` — how the children born in a year fit a group's rule on a date
   (`all`, `until` a day, `from` a day, or none), judged through `fitsRule`, the sign-up form's own rule.
4. `club_core/lib/public-finder.ts`: the `finder` block type, `?rocznik=` parsing, year chips (child ages 3–17),
   matching and the lowest fee; `PublicClassFinder.tsx` on P-01 under the header; the page passes `?rocznik=` so the
   result is in the server's HTML; section page group cards got an `id` anchor (`#group-<id>`).
5. `enrolment.publicFinder` (new `PublicBlockProvider`, key `finder`, gated by `description_schedule`): the public,
   active groups of each public section from `groups.applicationTargets` on the form's reference date (the club's
   `applicationAgeReferenceDay`), with days and fees from the existing section providers (each only while its block is
   published) and the sign-up path while section and group take applications. `club_core` passes each section's
   `acceptsApplications` in the club page context (additive optional field).
6. i18n en/pl, READMEs of `club_core` and `enrolment`.
7. Integration test `ISSUE-1448-class-finder`.

## Decisions

- Only a birth year is known, but an age-range group depends on the birthday: the finder shows a group when some
  child of that year fits and says which part ("born by 1 September 2017"), so it never disagrees with the form.
- Data comes as a provider block of the existing club page response, not a new endpoint (owner condition).
- The finder lives in `enrolment` because the reference date and the fit rules are the sign-up form's.
- Groups without any age rule match no year (they include no birth year).

## Files

- `packages/core/src/age-fit.ts`, `packages/core/src/__tests__/age-fit.test.mjs`
- `packages/app/src/modules/club_core/{lib/public-finder.ts, lib/__tests__/public-finder.test.ts,
  components/public/PublicClassFinder.tsx, components/public/PublicClubView.tsx, components/public/PublicClasses.tsx,
  components/public/public-client.ts, frontend/p/[clubSlug]/page.tsx, services/public-blocks.ts,
  services/public-site.ts, i18n/en.json, i18n/pl.json, README.md}`
- `packages/app/src/modules/enrolment/{services/public-finder.ts, di.ts, README.md}`
- `packages/app/.ai/qa/tests/club_core/ISSUE-1448-class-finder.spec.ts`

## Commands and results

- `yarn workspace @vereino/core test` — pass, coverage 100 % (with the new `birthYearFit` tests).
- `jest club_core/lib/__tests__/public-finder.test.ts` — 13 passed.
- `yarn test:integration:vereino --filter ISSUE-1448` — first run failed in the test's own wait: the sign-up form
  shows `enrolment-groups-none-matching` (not the matching list or toggle) when no group fits; the form itself said
  `outside` as expected. Fixed the wait; then `1 passed (1.8m)`, and again after the final edits.
- Older P-01 tests (the finder now shows for clubs with public groups): `E02-S05` 3 passed, `E06-S07` 2 passed,
  `E20-S08` 1 passed, `E20-S07` 1 passed.
- `yarn verify`: fixed on the way `typecheck:qa` (`uiText` params shape), `lint` (number in a template literal),
  `format:check` (prettier on the new files) and the 100 % branch coverage of `lowestFee`; final full run
  `[verify] all 27 step(s) passed` (3345 unit tests).
- `yarn guard` — "No blocking findings."

## Open problems / next steps

- #1447 changes the same view (hero); expect a small merge in `PublicClubView.tsx` for whichever lands second.
