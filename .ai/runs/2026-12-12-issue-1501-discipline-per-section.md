# Run: issue #1501 — any discipline phase 1 (discipline per section, own age categories)

- **Trigger:** cezar `vereino-issue` run 3ea4502a (`om-auto-fix-issue 1501`, label `cezar` added 2026-12-12).
- **Issue / spec / branch:** #1501 / `.ai/specs/2026-12-11-vereino-any-discipline.md` phase 1 / `feat/issue-1501-discipline-per-section-templates`.
- **Approval:** the owner approved the Ask First items on #1455 (2026-12-12): Q-AD10 (three additive migrations; phase 1 adds `club_core_sections.discipline`) and Q-AD11 (contracts: DI seams, error codes, route parameters); defaults of Q-AD01…Q-AD09 and Q-AD12 accepted.

## Steps

1. Duplicate guard: no other queued or running run for #1501. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `@vereino/core` `disciplines.ts`: `DISCIPLINE_IDS`, templates (football = the PZPN list moved from `groups-rules.ts`, which re-exports it; swimming; other with no categories), dictionary keys, `disciplineAllowsCategory`; unit tests at 100 %.
3. `club_core`: column `discipline` (default `football`), migration generated with `yarn db:generate` (offline, snapshot only; reviewed: one `alter table … add`), validators, commands (422 `section_discipline_unknown`, 409 `section_discipline_in_use`, seeding through `groups.disciplineSeeder` in the same transaction, undo runs the same guard), list item, directory, event payload, section form select, i18n.
4. `groups`: age category service per discipline (`seedDisciplineAgeCategories` in the caller's EntityManager; readers of names and entry checks across all disciplines), `groups.disciplineSeeder` / `groups.disciplineUsage`, kind rule from the template, 422 `age_category_not_in_discipline`, a moved group loses a category of another discipline, routes with `discipline` / `sectionId`, the group form's picker following the section (`SectionAgeCategoryField.tsx`), the age category page's discipline tabs, i18n, isolation inventory.
5. Integration tests TEST-AD01, AD02, AD03, AD04 (UI), AD05, AD07.

## Decisions

- **Football seeds nothing on a section write.** The football dictionary comes with the club (`groups` set-up); seeding it from a section command would create it in clubs (and tests) that deliberately have none yet. Only swimming and other are seeded by the section commands.
- **"Disciplines in use" = disciplines with a dictionary.** The age category page shows a tab per discipline the club has a dictionary of (`disciplines` in `GET /api/groups/age-categories`); a dictionary is created exactly when a section first takes the discipline, so this matches "a discipline the club has no section of is not shown" without a cross-module read.
- **Category visibility on the group form** is driven by a form value `ageCategoryAllowed` that a small rule field keeps in step with the section's discipline and the kind (CrudForm `visibleWhen` cannot read the section). A football club sees the field exactly as before.
- **Usage check counts every live group with a category** (active or not), as the spec's "live group".

## Files changed

See the PR. Main: `packages/core/src/disciplines.ts`, `club_core/{data,commands,services,api,components,migrations}`, `groups/{services,commands,api,components,lib}`, tests under `packages/app/.ai/qa/tests/{club_core,groups}/TEST-AD0*`, `_fixtures/disciplines.ts`, `BACKWARD_COMPATIBILITY.md` §2, spec changelog, READMEs.

## Commands and results

- `yarn workspace @vereino/core test`: 223 passed, coverage 100 %.
- `yarn typecheck`: passed.
- Integration, one id per run: TEST-AD01, TEST-AD02, TEST-AD03, TEST-AD05, TEST-AD07 passed (1 each). TEST-AD04 first failed only on axe: `aria-valid-attr-value` (critical, light and dark) on the age category page — the discipline tabs had no panels, so `aria-controls` named nothing. Fixed by rendering a `TabsContent` per discipline; then TEST-AD04 passed (twice, the second time after the lint fixes, on a fresh build).
- Older tests touching the changed UI and inventory: E06-S10, TEST-A01, TEST-L15 (3), TEST-L23, ISSUE-628-cross-club-isolation passed.
- `yarn verify`: first run failed at `lint` (3 errors in new code: `return-await`, setState in an effect, deprecated `fetchQuery`), then at `test` (the error-code table tests of `groups` and `club_core` list every code); both fixed; final full run: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Lesson `tabs-without-tabscontent-fail-axe` repeated here, so it is now an `AGENTS.md` rule.
- Phase 2 (levels) and phase 3 (competition, daily series) are separate stories.
