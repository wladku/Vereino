# Run — #1706 attendance statistics, phase 2 (Start card, unsettled sheet, staff list)

- **Trigger:** Cezar run `7dde5413-bb41-4364-b969-c418210c0a35` on the `issue.labeled` (`cezar`) event of #1706 (E51-S02), skill `om-auto-fix-issue` with the repo-local override.
- **Spec:** `.ai/specs/2026-12-17-vereino-coach-attendance-statistics.md`, *Phase 2*. Decisions: Q-ST01…Q-ST11 defaults and Q-ST12 (Ask First: routes, error code, pages, widgets) approved by the `## Default applied` comment on #1687 (2026-12-17); Q-ST13 open (production enablement only). Phase 1 merged in #1708.
- **Branch / worktree:** `feat/issue-1706-start-card-unsettled-lists`, Cezar worktree `.ai/cezar/worktrees/7dde5413-…`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1706. Claimed #1706 (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Pure rules in `lib/attendance-stats.ts`: `poolBlocks`, `entriesByGroup`, `groupSummaries`, `overviewOf`, `unsettledCounts`, `sortGroupRows`, `pageOf`, the 200-group bound and the page sizes; unit tests in `lib/__tests__/attendance-stats.test.ts` (100 % lines/branches/functions).
3. Service `activitiesAttendanceStats`: `overview` and `groupSummaries` (one read for all groups, the same `readGroups` as the group view), `readAttendanceOverview` (the `coach` grant's groups) and `readGroupList` (the group view's reach: club admin, coordinator sections, coached groups; `grantContaining` with the report kinds, now exported from `pzpn-export.ts` as `STAFF_REPORT_KINDS` / `OWN_REPORT_KINDS`).
4. Routes `GET /api/activities/attendance-stats/overview` (`activities.reports.view_own`) and `GET /api/activities/attendance-stats/groups` with metadata, OpenAPI and `cache-control: private, no-store`; shared response schemas in `api/attendance-stats/schemas.ts` (the phase 1 route uses them too). Error code `attendance_stats_too_many_groups` (422) with en/pl texts. Isolation probes for both routes.
5. UI: `AttendanceStatsTodayPart` (Start card) inside Today's Attendance tile of `activities.injection.club-today`, `UnsettledSessionsSheet` (bottom sheet), page `/club/attendance` (`AttendanceGroupsPage`: list, section filter, paging, loading/empty/error/forbidden/not-found/too-many states), widget `activities.injection.club-attendance-link` on `vereino:club:today:more`; en/pl texts.
6. Integration tests: `TEST-ST06-attendance-stats-staff` (TEST-ST06, TEST-ST09 for the new routes, the card part of TEST-ST05) and `TEST-ST10-attendance-stats-performance` (15 groups × 25 children, 3 trainings a week for 40 weeks, bulk rows copied in SQL from API-made templates; p95 of 5 calls < 500 ms; 422 above 200 groups). Shared helpers `_fixtures/attendance-stats.ts`.
7. Module README, spec changelog entry `2026-12-17-issue-1706-phase-2.md`.

## Decisions

- **Start card inside the Attendance tile, not a widget of its own.** Today holds at most three tiles (R01.5, mockup README M-02); ISSUE-493 asserts the coach's exact tiles (Calendar, Attendance, Messages). A separate widget on `vereino:club:today:sections` would be a fourth tile. The card is still part of the `activities` widget on that spot. Recorded as a deviation in the changelog entry.
- **No second error code.** Q-ST12 approved one (`attendance_stats_too_many_groups`); a `sectionId` outside the reach reuses the 404 `report_group_not_found` of the group view, so a club B section answers like an unknown one (D-034). An own section without groups answers an empty list.
- **`sections` in the list answer and on the 422**, so an administrator of a club above 200 groups gets the filter the 422 asks for; `sectionName` per row for the section-then-name order. Additive to the spec's response shape.
- **Feature check before every read** (`activities.reports.view_own` for the card, either report feature for the link); the card is mounted only for a person whose profile has the `coach` context.

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/attendance-stats.test.ts --coverage` → 22 passed, 100 % statements/branches/functions/lines.
- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa` → pass.
- `npx eslint` on the changed files → first run 1 error (`react-hooks/set-state-in-effect` in `AttendanceGroupsPage`), fixed by deriving the sections from the answer with `keepPreviousData`; then clean.
- `yarn route-isolation:check` → 422 routes, 874 probes, 0 problems.
- `yarn spec-changelogs:check` → valid.
- `yarn test:integration:vereino --filter TEST-ST10`, first run → failed on the budget: `45000 marks; p95 overview 2547 ms, group view 224 ms, staff list 2678 ms` (`Expected: < 500, Received: 2547.15…`; same on the retry). Cause: MikroORM entity hydration of 45 000 attendance rows plus a time-zone conversion per mark. Fixed with `settledMarksOf` in `data/queries.ts` (plain rows, chunks of 1000 sessions) and one club-zone day per session in `countedEntries`. Second run → `45000 marks; p95 overview 254 ms, group view 60 ms, staff list 227 ms`, `1 passed (2.3m)` (422 above 200 groups included). Kept counts (Q-ST07) are not needed.
- `yarn test:integration:vereino --filter TEST-ST06`, first run → failed: `updateClubSettings` as the administrator answered 401 after the administrator's browser sign-in ended their API tokens (lesson `sign-in-browser-ends-the-api-token`); fixed with a fresh token from the returned password. Second run → `1 passed (2.1m)`.
- Re-run for the touched areas: `--filter TEST-ST02` → 1 passed (2.0m); `--filter ISSUE-493` → 1 passed (2.6m); `--filter ISSUE-483` → 1 passed (2.6m) (its first attempt was stopped by this run's own background time limit, not by the test).
- `yarn verify`, first run → failed at `format:check` (five of my files unformatted); `yarn format`, then a full run → `all 27 step(s) passed`.
- `yarn guard` → no blocking findings.
- Lesson `bulk-reads-skip-entity-hydration` added; `yarn lessons:check` → valid.

## Open problems / next steps

- Phase 3 (#1707, the guardian's and the member's view) is independent of this phase.
- Q-ST13 (mention of the fading flag in the club's information text) stays on the lawyer list; it blocks production enablement only.
