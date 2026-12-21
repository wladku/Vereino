# Run: fixture template import with preview, re-import and conflicts (E58-S03, #1853)

- **Trigger:** cezar `vereino-issue` run, 2026-12-21; cezar task `c694dbdd-6e60-4cf6-9fe5-84ee93400b7f`, `om-auto-fix-issue`.
- **Issue / spec:** #1853 (epic E58 #1779), spec `.ai/specs/2026-12-19-vereino-fixture-import.md`, phase 1.
- **Approval:** owner decision on PR #1808 (2026-12-20): Ask First item Q-FI01 approved as specified (migration of `external_fixture_id`, two routes, one command, one page, `groupDirectory.findExternalTeamsByNames`); Q-FI02, Q-FI03, Q-FI05, Q-FI06, Q-FI08 decided with the recommended defaults.
- **Branch:** `feat/issue-1853-fixture-template-import-preview` (from `main` `8cf811e24`).
- **Goal:** build phase 1: the pure fixture library, the migration, `moveSession` extracted from `activities.occurrences.update`, the `groups` read, the preview and commit routes with the command `activities.fixtures.import`, the page `/club/fixtures` with its menu entry and the group record action, i18n, the isolation inventory, and the tests TEST-054, TEST-FI01…FI04, TEST-FI06.

## Steps

1. Duplicate guard: no other queued or running run for #1853. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `normalizeTeamName` in `@vereino/core` (`team-name.ts`, node test, 100 % coverage), used by the library and by `groups`.
3. `activities/lib/fixture-import.ts`: template columns (pl/en aliases), date (text and XLSX serials, 1900/1904 epochs) and time parsing, row errors with their column, team detection, the DD-FI03 key, `classifyFixtures` (not our team, duplicate, place, past, keyed unchanged/updated, DD-FI12 moved, DD-FI04 adopted, new with a possible match), `matchesNotInFile`, the stamp and digest texts of DD-FI07. Jest test at 100 % lines/branches/functions.
4. `moveSession` extracted from `activities.occurrences.update` into `commands/move-session.ts` (no `registerCommand`, so `di.ts` reaches no command file); the update command authorizes and calls it — behaviour unchanged.
5. `external_fixture_id` on `Activity` with the partial unique index (organization, group, key) while live; migration generated offline (`DATABASE_URL` pointed at a closed port, review only, never applied to a dev database).
6. `groupDirectory.findExternalTeamsByNames` (oldest live team per normalized name) with its `activities` wrapper.
7. Service `services/fixture-import.ts`, command `activities.fixtures.import` (not undoable, `replayable: false`), routes `POST /api/activities/fixtures/preview` (multipart, file only) and `POST /api/activities/fixtures/commit`, error codes, validators. Committed (`f62e1996a`).
8. Page `/club/fixtures` (`ClubFixturesPage.tsx`): team, file, template download, preview cards with keep boxes, our team / home place / match length re-preview, stale and conflict banners, success summary; the team record action "Import fixtures"; i18n en/pl; isolation probes; README; spec changelog file. Committed (`6ff4298b3`).
9. Integration tests TEST-054, TEST-FI01, FI02, FI03, FI04, FI06 with the helper `_fixtures/fixture-import.ts` (CSV and an XLSX built with JSZip).
10. The More entry first used the module destinations of #1700 (DI); `ISSUE-1700` asserts that the public build declares none, so it moved to the static `MEMBER_MORE_DESTINATIONS` of `@vereino/ui` after "Club events", with the label `nav.fixtures` in every member frame catalog; `E09-S04` updated for the coordinator's More list.

## Decisions

- `moveSession` keeps the update command's writes exactly (the session's times, place, venue; not the activity's own date fields, which the update command never wrote either): the spec's "including the activity's own date and time fields" does not match the code it extracts, and changing it would change every session move. Classification reads the session's club-zone date.
- The menu entry sits in More (after "Club events"), not after Calendar: Calendar is a bottom-bar tab and the bar has no room for a staff-only entry.
- The preview rows render as one card list that becomes a grid row from `md` up, instead of a separate desktop table: one markup, the same testids at every width.
- The preview answers rows as `unclassified` when no team could be detected (the caller picks one of `teamNames`); not in the spec's enum.
- A new away match stores the typed venue with an empty address (the file has none); the event form asks for an address when the coordinator edits it.
- Opponents missing from the dictionary are created by the commit route through `groups.external_teams.create` before the import command, only when the classification is fresh.

## Files changed

- `packages/core/src/team-name.ts`, `index.ts`, `__tests__/team-name.test.mjs`
- `packages/ui/src/member/member-nav.ts`, `__tests__/member-nav.test.mjs`
- `packages/app/src/modules/activities/`: `lib/fixture-import.ts` (+ test), `commands/move-session.ts`, `commands/occurrences.ts`, `commands/one-off-event.ts`, `commands/fixtures.ts`, `services/fixture-import.ts`, `services/directory.ts`, `api/fixtures/{shared.ts,preview/route.ts,commit/route.ts}`, `data/entities.ts`, `data/validators.ts`, `lib/error-codes.ts`, `migrations/Migration20261221161906_activities.ts`, `.snapshot-open-mercato.json`, `components/club/ClubFixturesPage.tsx`, `frontend/club/fixtures/page.{tsx,meta.ts}`, `i18n/{en,pl}.json`, `README.md`
- `packages/app/src/modules/groups/`: `services/group-directory.ts`, `components/GroupRecord.tsx`, `components/client-helpers.ts`, `i18n/{en,pl}.json`
- `nav.fixtures` label in the member frame catalogs of `account_links`, `communication`, `duties`, `enrolment`, `facilities`, `open_events`, `payments`, `people`, `training`
- `packages/app/.ai/qa/tests/`: `_fixtures/fixture-import.ts`, `_fixtures/isolation/inventory/activities.json`, `activities/TEST-054-…`, `TEST-FI01…FI04`, `TEST-FI06`, `people/E09-S04-member-bottom-bar.spec.ts`
- `.ai/specs/changelog/2026-12-19-vereino-fixture-import/2026-12-21-issue-1853-phase-1.md`

## Commands and results

- `yarn generate` — exit 0; `yarn typecheck` — no errors.
- `yarn db:generate` (offline, review only) — one migration for `activities` only.
- `npx jest src/modules/activities/lib/__tests__/fixture-import.test.ts --coverage` — 24 tests, 100 % lines/branches/functions.
- `yarn workspace @vereino/ui test` — 371 pass, 0 fail, 100 % coverage; `npx jest src/__tests__/ui/member-nav-catalogs.test.ts` — 60 pass.
- `yarn route-isolation:check` — 463 routes, 948 probes, 0 problems.
- `yarn test:integration:vereino --filter TEST-054` — first run failed in the test's own setup (`venue.address` needs 5 characters for a hand-typed match); fixed the fixture; then `1 passed`.
- `--filter TEST-FI01` — first run failed: rows 7 and 8 had the same key (date, home, opponent), so row 8 was `duplicate_in_file`, not the closed-hours conflict; test data fixed.
- `--filter TEST-FI02` — first run failed: a one-row file names both teams in every row, so no team is detected (`unclassified`); the test passes `ourTeam`.
- `--filter TEST-FI03` — `1 passed`.
- `--filter TEST-FI06` — first run failed: the declare route answers 201, the test expected 200; fixed; then `1 passed`.
- `--filter TEST-FI04`, `E09-S04`, `ISSUE-1700`, `TEST-A06`, `TEST-A13`, `ISSUE-1003` — each `1 passed` (the last three are the session-move tests after the `moveSession` extraction).
- `yarn verify` — first run failed at `lint` (21 errors: `@mikro-orm` imported by the routes, REQ-F16; `return-await`; template literal types; deprecated `Alert variant`). Fixed by moving `authorizedTeam` and the entity manager fork into the service. Then `format:check` (11 files, `yarn format`), `ds:check` (arbitrary grid columns on the preview rows → `grid-cols-12` spans), `contracts:check` (`group_not_found` is already declared by `enrolment` → `fixture_group_not_found`), `glossary:check` (retired "zajęcia" → "termin"). After each fix, `--from` the failed step; all steps passed.
- After those fixes: TEST-FI02, FI04, FI03, TEST-054, FI01 rerun — each `1 passed`.
- `yarn verify` (full, from scratch, after all fixes) — all 28 steps passed.
- `yarn guard` — "No blocking findings" (compared with `8cf811e24`); `git merge-tree` with `origin/main` — no conflicts.
