# Run log — #1503 Any discipline phase 3: competition without an opponent and daily series

- **Trigger:** cezar run `1fcc56f0-57ab-4c3f-97a8-2d430e502a24` (workflow `vereino-issue`, issue labelled `cezar`), skill `om-auto-fix-issue` (feature route: the spec exists and is Ready for implementation).
- **Spec:** `.ai/specs/2026-12-11-vereino-any-discipline.md`, *Implementation Phases → Phase 3*.
- **Branch:** `feat/issue-1503-any-discipline-phase-3`.
- **Approval:** the owner approved the Ask First items on #1455 (2026-12-12): Q-AD10 (phase 3 adds the table `activities_competition_results`) and Q-AD11 (the `competition` value, the results routes, command, event, DI seams, error codes, the `frequencies` option). Defaults of Q-AD01…Q-AD09 and Q-AD12 accepted.

## Steps

1. Duplicate guard: no other queued or running run of #1503. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Split per Q-AD09/Q-AD12: the daily-series slice (`@vereino/core` recurrence, foundation parse service, activities opt-in, repeat control, E03-S02, TEST-AD11, TEST-AD12) went to a child cezar task (`ffdd693f`), forked from this branch; this run built the competition slice.
3. Competition type: `competition` in `ACTIVITY_TYPES`/`EVENT_TYPES`/`PART_TYPES`; `offeredTypes` / `offeredTypesOfDisciplines` give every type picker (series form, backend event form, coach's phone event form, club event part dialog and phone form) the types of the section's discipline template, so football offers exactly today's types. The groups list carries `sectionDiscipline`; the event and club-event option routes carry `discipline`; `club_core` `listSections` reads it. PZPN maps it to "Inne". The `competition` attendance policy row is seeded by the new `activities.disciplineSeeder`, which `club_core` calls next to `groups.disciplineSeeder`.
4. Opponent refusal: the spec assumed an "existing 422" for an opponent on a type that takes none; there was none (the server stored any opponent). Added 422 `opponent_not_applicable` for `competition` only, so no existing football write changes behaviour.
5. Results: entity + migration (`yarn db:generate`, offline; reviewed: one `create table` with its indexes and three checks), validators, pure rules (`lib/competition-results.ts`), undoable command `activities.occurrences.record_results`, `GET/PUT /api/activities/occurrences/{id}/results`, event `activities.occurrence.results_recorded`, results card in the coach block, member results on the session page, club tables, person data export, departure erasure, isolation inventory probes.
6. Before-start and cancelled saves reuse the score's codes `score_before_start` and `occurrence_not_planned` (409, as the score answers them); the spec's API table listed them under 422.
7. Tests: unit tests at 100 % for every changed `lib` file; integration tests TEST-AD08, TEST-AD09 (API + browser, 375 px, both locales, axe light and dark), TEST-AD10, TEST-AD13.

8. Child task `ffdd693f` reported done (branch `feat/issue-1503-daily-series-recurrence`): core opt-in daily rule, foundation `daily_too_long`, activities opt-in (`ACTIVITY_RECURRENCE`), repeat control "every day", public schedule and `club_core` public classes wording, E03-S02 update, TEST-AD11, TEST-AD12; its own `yarn verify` green, TEST-AD11, TEST-AD12, E03-S02, TEST-037, TEST-A05 passed. Reviewed the core diff (end required, 31 days inclusive, BYDAY/INTERVAL refused, opt-in only) and merged it with `--no-ff`; one conflict in `activities-rules.ts` (both added near `ACTIVITY_TYPES`), resolved by keeping both.

## Decisions

- Club settings' `declarationKinds` stay at the six types; `competition` falls back to `confirm` everywhere the code already defaults an unknown type, so a football club's settings page shows no new row (REQ-AD01). The option routes' OpenAPI schemas now use `partialRecord`.
- A stored type of an edited activity stays selectable in the series form even when the section's discipline does not offer it (a discipline may change after a series was created, DD-AD06).
- A coach who is also a guardian gets every result through the staff read; the member details on the session page keep their own persons only.

## Commands and results

- `yarn db:generate` → only `activities`: `Migration20261212174235_activities.ts`.
- `yarn generate`, `yarn typecheck` → clean.
- `npx jest src/modules/activities/lib --coverage` (changed files) → 580 passed; 100 % lines/branches/functions for `activities-rules`, `competition-results`, `data-export`, `member-event`, `policy`, `pzpn-export`.
- Integration and gate results: see *Validation* below.

## Validation

- `yarn verify` on the merged branch: failed once at `lint` (react-hooks: `setState` in an effect in `CompetitionResultsCard` — the drafts are now derived), once at `format:check` (two tests and the migration, `yarn format`), once at `glossary:check` (`"Tej osoby nie ma na liście zajęć."` — retired term, now "tego terminu"); resumed with `--from` after each fix: **all 15 steps passed** (`build` included).
- `yarn guard` → "No blocking findings."
- Integration, locally, one id per run: TEST-AD08 1 passed, TEST-AD09 1 passed (again after the card fix), TEST-AD10 1 passed, TEST-AD13 1 passed; older tests: ISSUE-628 1 passed, TEST-AD02 1 passed, E06-S11 1 passed, TEST-T02 1 passed, ISSUE-483 1 passed; after the merge: TEST-AD11 1 passed, E03-S02-scope-and-validation 3 passed, TEST-AD12 1 passed (the child also ran TEST-037 and TEST-A05 on its branch: passed).

## Open problems / next steps

- Season rollover (`end_and_copy`) strips `UNTIL`/`COUNT`; a daily series crossing a season boundary would be copied as an open daily rule and refused with 422 `recurrence_unsupported` `UNTIL` (fails closed). A follow-up could leave daily series out of rollover copies.
- Spec deviations recorded in the changelog files: TEST-AD12 asserts 400 (the rental API takes weekdays, not an RRULE); Polish `daily_too_long` text uses "terminów"; `opponent_not_applicable` is a new code (the spec's "existing 422" did not exist); before-start/cancelled result saves answer the score's 409 codes.

- Phase 2 (levels) is independent and not part of this run.
