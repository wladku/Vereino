# Run — #1687 attendance statistics, phase 1 (coach's group view)

- **Trigger:** Cezar run `cb9d565e-dd3c-4ee0-8782-5f0978ed2eb7` on the `issue.labeled` (`cezar`) event of epic #1687 (E51, D-068), skill `om-auto-fix-issue` with the repo-local override.
- **Spec:** `.ai/specs/2026-12-17-vereino-coach-attendance-statistics.md` (spec story #1688, PR #1696 merged). Defaults applied by the owner's rule on #1687 (2026-12-17 13:02): Q-ST01…Q-ST11 recommended defaults, Q-ST12 (Ask First) approved as specified, Q-ST13 open (production enablement only).
- **Branch / worktree:** `feat/issue-1687-attendance-statistics-coach-guardian`, Cezar worktree `.ai/cezar/worktrees/cb9d565e-…`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1687. Claimed #1687 (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Scope decision: #1687 is the epic; following the E48 pattern (#1649 → #1680/#1682/#1683) this run builds **phase 1** only and files phases 2 and 3 as stories: #1706 (E51-S02) and #1707 (E51-S03), not labelled `cezar` (they depend on phase 1). The epic's story list names them.
3. Pure rules `activities/lib/attendance-stats.ts` + `lib/__tests__/attendance-stats.test.ts` (100 % lines/branches/functions).
4. `groups.directory.participantPeriodsOf(scope, groupIds, window)` (additive read, Q-ST12): live `participant` periods overlapping a window and each group's season range; wrapper in `activities/services/directory.ts`.
5. Service `activitiesAttendanceStats` (`services/attendance-stats.ts`, registered in `di.ts`) and `readGroupAttendance`, reusing `authorizeReportTeam` of the PZPN exports (403 `scope_denied` without a report feature, 404 `report_group_not_found` outside reach; an inactive group also 404).
6. Route `GET /api/activities/attendance-stats/groups/{groupId}` with metadata, OpenAPI and `cache-control: private, no-store`; isolation probes in `inventory/activities.json`.
7. Page `/club/attendance/groups/[groupId]` (`components/club/GroupAttendanceStatsPage.tsx`): tiles, unsettled sessions with links to their attendance lists, period radio group (arrow keys), participants sorted from the lowest, fading `StatusTag` (warning), expandable rows with missed sessions; section vocabulary scope. Widget `activities.injection.club-group-attendance` on `vereino:club:group:actions` (feature check for either report feature, no other read).
8. i18n en/pl (`activities.attendanceStats.*`), ACL titles of `activities.reports.view` / `.view_own` (Q-ST10), module README, spec status `In progress` and the phase-1 changelog entry.
9. Integration test `TEST-ST02-attendance-stats-group.spec.ts`: TEST-ST02, ST03, ST04, ST09 (API) and the group-view part of ST05 (375 px, axe light/dark, both locales) in one club.

## Decisions

- **Day of a session = club-zone day of `start_at`**, not `occurrence_date` as the spec's *Architecture* line says: a moved session keeps its slot date (lesson `moved-session-keeps-occurrence-date`). Recorded as a deviation in the changelog entry.
- **Reuse `authorizeReportTeam`** and its error codes instead of new ones: the same reach rule as the PZPN exports, which the spec's *Users* table describes. No new error code in phase 1 (`attendance_stats_too_many_groups` is phase 2).
- **Page gate `groups.view`** (as `/club/reports/pzpn`): page metadata cannot express "view or view_own"; the route decides.
- **Vocabulary-neutral texts** ("participants", "sessions" / "terminy") so no `__instruction` / `__classes` variants are needed and the glossary rule passes.
- **Three ORM reads** (training activities, sessions, marks in chunks) instead of one SQL join; the same shape as `activitiesAttendanceSummary`. TEST-ST10 (phase 2) measures the budget.

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/attendance-stats.test.ts --coverage` → 15 passed, 100 % statements/branches/functions/lines (first run: 1 failure in my expected order of equal-start sessions, fixed in the test).
- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa` → pass.
- `yarn lint` → first run 5 errors in my files (`no-confusing-void-expression` ×3, `restrict-template-expressions` ×2), fixed; my files lint clean.
- `yarn i18n:check-hardcoded --strict`, `glossary:check`, `qa-texts:check`, `route-isolation:check` (419 routes, 870 probes), `di-commands:check`, `contracts:check`, `ds:check`, `spec-changelogs:check`, `spec-questions:check` → 0 problems.
- `yarn test:integration:vereino --filter TEST-ST02`, first run → failed at the Orliki fixture: `POST /api/activities/activities` 409 `occurrence_place_conflict` (Orliki's weekly series took Żaki's pitch slot, same weekday and time); every Żaki assertion before it had passed. Fixed by giving the Orliki series another weekday.
- Second run → `1 passed (2.1m)` (API rules, seasons, access, 375 px view, axe light/dark, Polish catalogue).
- `yarn verify` → `all 27 step(s) passed` (unit tests, test:scripts and build included).
- `yarn guard` → no blocking findings.
- Opened the PR (ready, with labels); claim released on hand-back.

## Open problems / next steps

- Phase 2 (#1706) and phase 3 (#1707) wait for this PR to merge; the owner or the picker adds `cezar`.
- Q-ST13 (mention of the fading flag in the club's information text) stays on the lawyer list; it blocks production enablement only.
