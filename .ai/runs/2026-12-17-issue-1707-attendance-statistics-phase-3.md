# Run — attendance statistics phase 3: the guardian's and the member's view (#1707)

- **Goal and trigger:** Cezar run (`vereino-issue`, task `8fab4a70`) on the `cezar` label of #1707: build phase 3 of `.ai/specs/2026-12-17-vereino-coach-attendance-statistics.md` (E51, D-068).
- **Spec / issue / branch:** spec phase 3; issue #1707 (epic #1687); branch `feat/issue-1707-guardian-member-attendance-view`.
- **Approvals:** Q-ST08, Q-ST09 and the rest by the `## Default applied` comment on #1687 (owner's 2-hour rule); Q-ST12 (Ask First: the person route, the two widgets, the wider meaning of `activities.attendance.declare`) approved as specified there. Q-ST13 stays open and blocks production enablement only. No migration, module or dependency.

## Steps

1. Duplicate guard: no other queued or running run for #1707. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Pure rules: `heldDuring` (a person's participant period overlapping a range) and `personGroupStats` (a person's three periods and missed sessions in one group) in `lib/attendance-stats.ts`; unit tests keep the file at 100 % lines, branches and functions.
3. Service: `activitiesAttendanceStats.personView` and `readPersonAttendance`. `readGroups` gained an optional person filter, so the person view reads only that person's periods and marks. The groups are the person's participant memberships up to today (any date), active groups only, kept when a period overlaps the group's season up to today.
4. Route `GET /api/activities/attendance-stats/persons/{personId}` (`requireFeatures: activities.attendance.declare`); `findActingRole(grants, ['self', 'guardian'])` or 404 (D-034); `openApi`; isolation probes (`read` as the guardian and as the member, `foreign-id` with club B's child).
5. UI: shared rate pieces moved from the group page to `components/club/AttendanceRate.tsx`; `PersonAttendanceCard` (feature check first, 403/404 hide the card, loading, error + retry, empty); widgets `club-ward-attendance` (ward page, section layout only) and `club-own-attendance` (profile, participants only, hidden without a group). en/pl key `activities.attendanceStats.person.empty`; ACL title of the declare feature names the statistics (Q-ST10).
6. Integration test `TEST-ST07-attendance-stats-person` (TEST-ST07 and the person route's part of TEST-ST09).

## Decisions

- Each group entry also carries `sectionId` (the group's own id, no other person's data) so a later card can scope section vocabulary; texts stay vocabulary-neutral ("sessions") like phase 1.
- The administrator gets 404 for a child they are not guardian of: the route is the family view; staff use the group view (spec *Users*).
- The ward card shows its empty state for a ward without a group; the own card hides (spec UI row "hidden when the person has no participant membership in the season").

## Files changed

- `packages/app/src/modules/activities/lib/attendance-stats.ts`, `lib/__tests__/attendance-stats.test.ts`
- `packages/app/src/modules/activities/services/attendance-stats.ts`
- `packages/app/src/modules/activities/api/attendance-stats/persons/[personId]/route.ts`
- `packages/app/src/modules/activities/components/club/{AttendanceRate,PersonAttendanceCard,GroupAttendanceStatsPage}.tsx`, `attendance-stats-client.ts`
- `packages/app/src/modules/activities/widgets/injection/{club-ward-attendance,club-own-attendance}/*`, `widgets/injection-table.ts`
- `packages/app/src/modules/activities/{acl.ts,README.md,i18n/en.json,i18n/pl.json}`
- `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json`, `packages/app/.ai/qa/tests/activities/TEST-ST07-attendance-stats-person.spec.ts`
- `.ai/specs/changelog/2026-12-17-vereino-coach-attendance-statistics/2026-12-17-issue-1707-phase-3.md`

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/attendance-stats.test.ts --coverage`: 17 passed, `attendance-stats.ts` 100 % / 100 % / 100 % / 100 %.
- `yarn generate`: ok. `yarn typecheck`: ok.
- `yarn test:integration:vereino --filter TEST-ST07`: 1 passed (2.3 min); rerun after the lint fix: 1 passed (2.2 min). The pool instructor's read of Hania is asserted as 403 or 404 with no data (staff tokens may lack the member feature).
- `yarn test:integration:vereino --filter ISSUE-628` (new isolation probes): 1 passed (7.5 min).
- `yarn verify`: first run failed at `lint` — `TEST-ST07-attendance-stats-person.spec.ts 257:11 error 'haniaPool' is assigned a value but never used`; fixed by asserting the pool group's season against `haniaPool`; `yarn verify --from lint`: every step passes (earlier steps passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Q-ST13 (lawyer list) blocks production enablement only.
- Phase 2 (#1687 epic, Start card and `/club/attendance`) is independent of this phase.
