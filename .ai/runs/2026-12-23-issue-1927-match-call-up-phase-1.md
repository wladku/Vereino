# Run: #1927 — the coach sends a match squad; families, lifts and the calendar see it (D-071 phase 1)

- **Trigger:** cezar run `d0bdcffb-df10-4bc0-96c2-4b1e3001d8ba` (workflow `vereino-issue`), issue labeled `cezar` on 2026-12-23.
- **Issue:** [#1927](https://github.com/wladku/Vereino/issues/1927). Ask First items Q-SQ01 (two tables in `activities`, one additive migration) and Q-SQ02 (routes, command, event, calendar field, `lifts.calledUp` registration, DD-SQ10) approved by the owner on PR #1886 (2026-12-22).
- **Spec:** `.ai/specs/implemented/2026-12-22-vereino-match-call-up.md`, phase 1 (REQ-SQ01–SQ04, REQ-SQ06; TEST-SQ01…SQ05). Changelog file `2026-12-23-issue-1927-phase-1.md`; status line set to `In progress`.
- **Branch:** `feat/issue-1927-coach-sends-match-squad`.

## Goal

On a match, sparring or tournament the coach ticks the players who play and sends the squad. Guardians see "Called up" / "Not called up" on the session page and in the calendar. Lifts narrow to the squad (but keep anyone who already has an offer, request or seat, DD-SQ10). The person data export lists call-ups, and a leaving person's call-ups are erased. Out of scope: the call-up notice (phase 2), reserves, withdrawing a squad, a squad note.

## Steps and decisions

1. Duplicate guard: no earlier run for #1927. Claimed the issue (assignee, `in-progress`, 🤖 claim comment).
2. **Data** (commit 1): `activities_squads` (one live squad per occurrence, partial unique index) and `activities_squad_members`. Migration generated offline with `yarn db:generate` and never applied to a database. Both tables joined `ACTIVITIES_CLUB_TABLES`. Pure rules live in `lib/squads.ts`, with 100 % unit coverage.
   - Extra column `sent_by_person_id` (nullable), so the "sent by" name comes from the person register and not from the user account. Recorded in the changelog file.
3. **Command** `activities.squads.set`: it row-locks the occurrence and checks in this order: type, closed, version (409 `squad_conflict` with the current squad), then candidates (422 `squad_person_not_candidate`, `field: personIds`). It writes only the diff and emits `activities.squad.sent` after commit. It is not undoable, and the audit log holds ids and counts only (`replayable: false`). Its grants are the check-off grants (DD-SQ07).
4. **Routes** `GET|PUT /api/activities/occurrences/{id}/squad`, with openApi and isolation probes (foreign-id ×2, foreign-ref 422) seeded on a one-off match.
5. **Readers** (commit 2): the DI services `activities.squads` and `lifts.calledUp`; the calendar's `persons[].calledUp` (null for types without squads and for the feed); the lifts narrowing plus `keepLiftParties` (pure, tested); the export section `activities_squad_members`; the departure's `hasHistory` and `erase`.
6. **UI** (commit 3): `MatchSquad` became the picker (select all who said yes, count, send/update, closed, empty, conflict, error summary). The medical warning now covers the ticked players. There is a chip on the person's declaration and a calendar badge, in en and pl.
7. **Tests:** TEST-SQ01…SQ05 are new. TEST-O04 was updated: the title key changed, it ticks and sends before the axe scan, because the scan reloads the page and would drop unsent ticks.

## Failures met and fixed

- TEST-O04: `scanInColorSchemes` reloads the page, so the warning over unsent ticks was gone during the scan. The test now sends first.
- TEST-SQ02: `expect(getByTestId('club-session-called-up')).toHaveCount(0)` failed on a training page, because that testid already belonged to the R15 "also called up" list on the same page. The chip was renamed to `club-session-call-up-status`. Lesson `changed-ui-contract-search-older-tests-for-testid` extended.
- typecheck: `setQueryData<SquadLoad>` with an object literal was rejected; now it takes a typed const through an updater. typecheck:qa: an `OccurrenceItem` param type was fixed.

## Commands and results

- `yarn generate`, `yarn db:generate` (second run: no changes), `yarn typecheck`, `yarn typecheck:qa`: pass.
- jest `squads.test.ts` (17, 100 %), `data-export.test.ts` + `keep-lift-parties.test.ts` (19): pass.
- `yarn test:integration:vereino --filter` TEST-SQ01, TEST-SQ02, TEST-SQ03, TEST-SQ04, TEST-SQ05, TEST-O04, ISSUE-628: all pass locally (SQ02 and O04 after the fixes above).
- `yarn verify`: first failed at `lint` (4 errors: setState in an effect in `MatchSquad`, a void arrow, a needless type argument, a number in a template literal), then at `route-isolation:check` (`a non-default expect must say why`), then at `glossary:check` (retired "zajęcia" and "sparring"; three error keys naming players without `__instruction`/`__classes` variants). All fixed; the resumed runs passed every step (`all 15 step(s) passed`).
- After the fixes: TEST-SQ01 and TEST-O04 rerun and pass; regressions TEST-LF06 (lifts circle) and TEST-055 (called-up children) pass.
- `yarn guard`: no blocking findings.

## Open problems / deviations

- TEST-SQ01 does not cover two spec cases: a former member who still has an attendance row, and a coach without `people.medical.view`. Both are covered by unit rules (`squadProblem` candidates, medical gate unchanged) but not end to end.

## Next steps

- Phase 2: the call-up notice on `activities.squad.sent`.
