# Run: issue #1502 — any discipline phase 2 (skill levels per discipline)

- **Trigger:** cezar `vereino-issue` run 2a4bdfc2 (`om-auto-fix-issue 1502`, label `cezar` added 2026-12-12).
- **Issue / spec / branch:** #1502 / `.ai/specs/2026-12-11-vereino-any-discipline.md` phase 2 / `feat/issue-1502-skill-levels-per-discipline`.
- **Approval:** the owner approved the Ask First items on #1455 (2026-12-12): Q-AD10 (three additive migrations; phase 2 adds `groups_groups.level_entry_id`) and Q-AD11 (contracts: `GET /api/groups/options/levels`, `groups.sectionLevels`, new error codes). Phase 1 (#1501) merged as #1505.

## Steps

1. Duplicate guard: no other queued or running run for #1502. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `@vereino/core` `disciplines.ts`: `disciplinesWithLevels`, `levelDictionaryKeys`, `disciplineOfLevelKey` with unit tests (100 %).
3. Data + API (commit 1): column `groups_groups.level_entry_id` + index (`yarn db:generate` offline, snapshot only; reviewed: one `alter table … add`, one `create index`), `services/levels.ts` (seed, list, entry check, names), seeder seeds levels, usage counts groups with a level, `groups.sectionLevels` DI, group commands (422 `level_not_in_discipline`, cleared on a move to another discipline, undo), season rollover copies the level, list (`levelEntryId` filter, `levelName`), record, public catalogue (`levelName`), `GET /api/groups/options/levels`, isolation inventory; `club_core` re-seeds on a save that keeps the discipline.
4. UI (commit 2): group form level picker (`SectionLevelField.tsx`, `section-levels.ts`, `levelPicker` with in-place add), group list level filter (only while the club has levels) and "category · level" cell, record row, levels list on the age category page (`DisciplineLevelsTable.tsx`), public section page level tag and filter (`publicLevels`, `cardsAtLevel` in `club_core/lib/public-page.ts`), i18n en/pl.
5. Tests: TEST-AD06 (integration + UI), TEST-AD07 levels test; TEST-AD01 updated for the new `groups.levels.swimming` dictionary.

## Decisions

- **Re-seed on save.** Phase 1 seeded only on a discipline change, so a swimming section created before phase 2 would never get levels. `changeDiscipline` now re-runs the idempotent seed when the discipline stays (football seeds nothing, as before). Cheap: one lookup per dictionary.
- **`GET /api/groups/options/levels` without `sectionId`.** The spec names `sectionId`; the group list's filter needs every level of the club, so the route also takes `discipline` or neither (each item names its discipline). Additive; recorded in BC §2 and the spec changelog.
- **Football sees nothing new.** The level picker shows only while the section's discipline has levels; the list filter only while the club has any level; the record's level row only when set; the public filter only with two levels or more.
- **The free-text `level_label` stays**, labelled "Poziom" as before; the picker is "Poziom z listy".
- **Levels are edited on the platform dictionaries page** (spec UI table); the age category page lists them read-only with a link, and the group form's picker adds one in place for `dictionaries.manage`.

## Files changed

See the PR. Main: `packages/core/src/disciplines.ts`, `groups/{data,migrations,services,commands,api,components,lib,i18n}`, `club_core/{commands/sections.ts,services/discipline-contracts.ts,lib/public-page.ts,components/public,i18n}`, tests `groups/TEST-AD06-group-levels.spec.ts`, `groups/TEST-AD07-…`, `club_core/TEST-AD01-…`, `_fixtures/{disciplines,groups}.ts`, isolation inventory, `BACKWARD_COMPATIBILITY.md` §2, spec changelog, groups README.

## Commands and results

- `yarn workspace @vereino/core test`: passed, coverage 100 %.
- `npx jest` on `group-list`, `public-catalog`, `groups-rules`, `public-page` tests: passed.
- `yarn typecheck`, `yarn typecheck:qa`, `route-isolation:check`, `qa-texts:check`, `i18n:check-hardcoded --strict`, `ds:check`, `spec-changelogs:check`, eslint on the changed files: passed.
- Integration, one id per run: TEST-AD06 passed (1), TEST-AD07 passed (2), TEST-AD01, TEST-AD04, TEST-AD03, TEST-A01, ISSUE-628-cross-club-isolation passed. TEST-037-public-groups first failed:
  `expect(first.blocks.groups?.items).toEqual([...])` — the public card now carries `levelName`; the older assertion gained `levelName: null` and the rerun passed.
- `yarn verify`: all 27 steps passed (first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Phase 3 (competition, daily series) is a separate story of the spec.

## Merge-train failure fix (2026-12-13, cezar task 01558d47)

- **Trigger:** `merge-train-failed` on PR #1518; batch `950285ae0` (`merge-train/verdict` = failure on `d324b1668`).
- **Cause:** integration shard 2/9 failed TEST-AD06 twice (with retry) at `expectNoPageOverflow` on the groups list at 320 px:
  `page wider than 320 px by 16 px: div[data-slot="pagination-info"] right=336 "Wyświetlanie 1 do 1 z 1 wyników w 422ms"`.
  The platform page info is `shrink-0` text and `DataTable` appends the query time; a three-digit time on the CI fonts is 16 px too wide. Locally the test passed (shorter time, narrower fonts). Same cause as lesson `datatable-query-time-overflows-320-px` (#355).
- **Fix:** `showQueryTime={false}` on the groups list `DataTable` (`groups/components/GroupsTable.tsx`); the lesson now covers list pages too. No test weakened.
- Merged `origin/main` (`855e93066`) without conflicts; `main`'s changes do not touch `groups` or `club_core`.
- Checks: `yarn generate`, `yarn typecheck`, `yarn lessons:check`, prettier passed; TEST-AD06 locally after the fix and the merge: 1 passed (17.9 s). `yarn guard`: see the PR comment.
