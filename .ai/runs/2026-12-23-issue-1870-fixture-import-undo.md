# Run: undo of a fixture import (E58-S04, #1870)

- **Trigger:** cezar `vereino-issue` run, 2026-12-23 (issue labelled `cezar`); cezar task `fb9a4d74-01c8-4d50-bcbb-bbf9e939baad`, `om-auto-fix-issue`.
- **Issue / spec:** #1870 (epic E58 #1779), spec `.ai/specs/2026-12-19-vereino-fixture-import.md`, phase 2 (REQ-FI07, DD-FI13, TEST-FI07).
- **Approval:** owner decision on PR #1808 (2026-12-20) covers the spec's recommended defaults; no migration in this phase. Phase 1 (#1853, PR #1862) merged on 2026-12-22.
- **Branch:** `feat/issue-1870-fixture-import-undo` (from `main` `e06992a9a`).
- **Goal:** make `activities.fixtures.import` undoable with `fixture_undo_blocked`, offer "Undo last import" on the success summary and in the page's history line, TEST-FI07, tick AC-039 of the club spec.

## Steps

1. Duplicate guard: only this run for #1870. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. Read the phase 1 command, `moveSession`, the undo of `activities.events.create` and `activities.occurrences.update`, the platform command bus (`undo`, undo token only for undoable commands) and `ActionLogService.latestUndoableForResource`.
3. `fixtureUndoBlockers` in `activities/lib/fixture-import.ts` (pure, jest, 100 %): `attendance`, `score`, `completed` for created matches, `not_planned` for touched sessions.
4. Command `activities.fixtures.import`: `isUndoable: true`, `atomicReplay: true`, `authorizeReplay` (PLAN_KINDS on the team, replay mode), `undo` under the schedule lock: blockers → 409 `fixture_undo_blocked` with `blockers`; else soft-delete created matches and their sessions, flush, restore each touched session (time, place, venue, address, detached, needs-reschedule, deadline offset) and the activity's key, `assertSessionFits`, end superseded cover requests, emit `activities.activity.deleted` and `activities.occurrence.updated` with the change. The snapshot records the extra session fields (optional, absent in phase 1 entries). `buildLog` stores a `redoInput` of the group id only.
5. Route `fixtures/commit`: the answer carries `undoToken`; `POST { undoToken }` undoes the caller's own import (token's command, actor, tenant and organization checked, then `commandBus.undo`); `GET ?groupId=` returns the caller's last undoable import of the team (history line). Isolation probe for the GET.
6. Page `/club/fixtures`: "Undo last import" on the success summary and in the history line under the team select; blocked and failed states in an alert; flash on success. i18n en/pl; error code `fixture_undo_blocked`.
7. TEST-FI07 (API + a short browser check of the history line); specs: API table, AC-FI07, AC-039 of the club spec, changelog file; module README.

## Decisions

- The undo and the history line go through the commit route instead of the platform's audit-log undo route: a coordinator holds `activities.manage` but not `audit_logs.undo_self` (same reason and pattern as `groups/api/memberships/move-many`). The GET is a new method on an existing route, not a new route; recorded as a deviation in the spec changelog.
- A completed created session also blocks the undo (it is history even without attendance rows); a cancelled one does not.
- A created match deleted by hand since the import is skipped; a touched session that no longer exists blocks (`not_planned`).
- A session moved back into a slot taken since answers the usual place/coach 409 of `assertSessionFits`, as the undo of a session edit does.
- Redo is not offered: an undone import is redone by importing the file again; a platform redo of the entry answers 400.

## Files changed

- `packages/app/src/modules/activities/`: `commands/fixtures.ts`, `api/fixtures/commit/route.ts`, `components/club/ClubFixturesPage.tsx`, `lib/fixture-import.ts` (+ test), `lib/error-codes.ts`, `i18n/{en,pl}.json`, `README.md`
- `packages/app/.ai/qa/tests/activities/TEST-FI07-fixture-import-undo.spec.ts`, `_fixtures/isolation/inventory/activities.json`
- `.ai/specs/2026-12-19-vereino-fixture-import.md`, `.ai/specs/2026-10-20-vereino-club-management.md`, `.ai/specs/changelog/2026-12-19-vereino-fixture-import/2026-12-23-issue-1870-phase-2.md`

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — exit 0.
- `npx jest src/modules/activities/lib/__tests__/fixture-import.test.ts` — 27 passed.
- `yarn route-isolation:check` — 466 routes, 960 probes, 0 problems.
- `node scripts/check-spec-changelogs.mjs` — valid.
- `yarn test:integration:vereino --filter TEST-FI07` — first run failed: `{"error":"Validation failed",...,"path":["ourTeam"]}` (a one-row file names both teams in every row, so no team is detected; the test now passes `ourTeam`); second run failed `Expected: "2027-01-09T15:00:00.000Z" Received: undefined` (home rows at an unknown venue are `place_required`; the test now uses the club's pitch "Boisko A"); third run: 2 passed (the new activities TEST-FI07 and the people module's TEST-FI07, which shares the id).
- `yarn test:integration:vereino --filter TEST-054` — 1 passed; `TEST-FI04` — 2 passed; `TEST-FI06` — 2 passed (phase 1 tests rerun after the command and page changes).
- `yarn verify` — first run failed at `lint`: `commit/route.ts 171:21 error Unsafe object destructuring of a property with an any value`, `commands/fixtures.ts 379:45 error This assertion is unnecessary`; fixed; `yarn verify --from typecheck` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- The test id TEST-FI07 is also used by `people/TEST-FI07-invitation-reminder` (another spec's prefix), so `--filter TEST-FI07` runs both; harmless, both pass.
- Phase 3 (paste) waits for Q-FI04.
