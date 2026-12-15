# Run: issue #1599 — generic staff-row injection spots on the group pages

- **Trigger**: Cezar run `c3ca88fa-bde1-47d0-b7fe-2d9071303bf7` (workflow `vereino-issue`, label `cezar` on #1599), skill `om-auto-fix-issue`.
- **Issue**: #1599 (owner, "Owner decision 2026-12-14"). **Branch**: `feat/issue-1599-generic-staff-row-injection-spots`.
- **Route**: `umes` + `backend-ui` (host spots on Vereino-owned pages, no persistence); Axis 3 `direct` — the issue fixes the spot ids and context, no API, schema or module change, so no spec.

## Steps

1. Duplicate guard: only this run for #1599. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `groups/lib/staff-row-spots.ts`: the spot ids `vereino:club:group:staff-row` and `vereino:backend:group:staff-row`, `STAFF_ROLES` (`coach`, `assistant`), `isStaffRole`, `staffRowSpotContext(groupId, row)` → `{ groupId, personId, role }` or null (participant, no person, no role). Unit tests at 100 %.
3. `groups/components/StaffRowSpot.tsx`: renders `InjectionSpot` with the memoised context for a staff row, null otherwise. `InjectionSpot` itself returns null while no widget is registered and loads widgets from the client registry only (no request).
4. Wired into `club/ClubGroupPage.tsx` (`MemberCard`, under the role line) and `RosterPanel.tsx` (Person cell after the name, in a fragment, so no wrapper DOM).
5. Component test `groups/__tests__/staff-row-spot.test.tsx` (jsdom): a real registered test widget on each spot receives the context exactly once per staff row (coach, assistant; not participants, not a coach row without a person); with no widget each row is empty.
6. `jest.setup.ts`: the RSS guard's timers now come from `node:timers`; under jsdom the global `setInterval` returns a number and `timer.unref()` threw before any test ran.
7. Documented the spots in `groups/README.md` ("Injection spots of the group pages"), naming no contributing module for the new ones.
8. Lesson `injection-spot-component-test-under-jsdom`.

## Decisions

- Spot placed in the Person cell on the backend (next to the staff member's name), not a new column: a new column would change the table when no widget is registered.
- Staff = membership roles `coach` and `assistant` (the roster's staff roles, `rosterOrder`), only rows with a `personId` (the context needs one).
- No integration test: the acceptance criteria ask for a unit or component test, and no page behaviour changes without a widget. No route, so no isolation inventory change.

## Commands and results

- `npx jest --coverage=false src/modules/groups/__tests__/staff-row-spot.test.tsx src/modules/groups/lib/__tests__/staff-row-spots.test.ts` — first run: `TypeError: timer.unref is not a function` (jsdom timers), then no widget rendered (missing `metadata.title` in the test widget); after both fixes 8/8 pass.
- `yarn verify` (1st) — failed at `typecheck`: `staff-row-spot.test.tsx(52,32): error TS2345 … not assignable to parameter of type 'ModuleInjectionWidgetEntry[]'` (the loader returned `{ default }`; it returns the widget module itself). Resumed `--from typecheck` — failed at `lint`: `Async method 'loader' has no 'await' expression  @typescript-eslint/require-await` (now `() => Promise.resolve(…)`). Resumed `--from lint`: all steps passed.
- `yarn verify` (final, full) — all 27 steps passed; Jest 301 suites, 3550 tests.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None. A module that wants a staff-row widget registers it in its own `widgets/injection-table.ts`.
