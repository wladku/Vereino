# Run: issue #1632 — occurrence facts expose score and away flag; group directory exposes age category

- **Trigger:** cezar `vereino-issue` run (task `cfe7e38a`), label `cezar` on #1632, 2026-12-15.
- **Issue:** #1632 (owner-approved additive contract extension, decision session 2026-12-15).
- **Branch:** `feat/issue-1632-occurrence-score-age-category`.
- **Route:** `module-data` + `umes` (DI read contracts), spec gate `direct` (the issue is the approved contract; no migration, no route, no UI).

## Steps

1. Duplicate guard: no other queued or running run for #1632. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `activities.occurrenceFacts`: `OccurrenceFact` gains `isAway` (from the activity) and `score` (`{ home, away }` | null).
   The mapping is the pure `scoreFact` in `activities/lib/score.ts`, built on `scoreView`, so `home`/`away` are exactly the
   columns the score route writes (`home` = the club's team unless the activity is away). No swap.
3. `groups.directory`: `GroupDirectoryEntry` gains `ageCategoryEntryId`; new `ageCategories(scope, entryIds, em?)`. Pure
   shapes moved to `groups/lib/group-directory.ts` (`groupDirectoryEntry`, `ageCategoryFacts`, `GROUP_DIRECTORY_FIELDS`);
   the service re-exports the types so existing imports keep working. The entry lookup reuses the existing age category
   dictionary read (`ageCategoryEntries` in `services/age-categories.ts`, which `ageCategoryNames` now calls), so scoping
   is the existing one (tenant + organization, the club's age category dictionaries only).
4. `maxAge` = the category's `u_to` (the "Wiek do" the public age form proposes, Q-L26); null for an open range or a
   category without a range row.
5. READMEs of both modules, the `groups` DI comment and `BACKWARD_COMPATIBILITY.md` §4 updated.

## Decisions

- Unit tests live on the pure lib functions (100 % coverage rule for `lib/**`); the services stay thin DB reads, as
  for every other DI read service in these modules. No integration test added: no route, command or page changed.

## Commands and results

- `npx jest …/group-directory.test.ts …/score.test.ts` → 2 suites, 14 tests passed.
- `yarn verify` (first run) → failed at `lint`: `score.test.ts 81:27 error Forbidden non-null assertion
  @typescript-eslint/no-non-null-assertion`. Fixed (fallback object instead of `!`).
- `yarn verify` (full run after the fix) → all 27 steps passed.
- `yarn guard` → no blocking findings.

## Open problems / next steps

- None known. Consumers can now read the score and age category without new cross-module reads.
