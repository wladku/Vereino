# Run: issue #1781 — record `cancelled_at` on sessions and return it from `activities.placeSessions`

- **Goal and trigger:** cezar run (`vereino-issue` workflow, label `cezar`) for #1781. Record when a session was
  cancelled and return it from the DI read `activities.placeSessions.plannedSessions`, so a consumer (E50 phase 3,
  #1651) can compute a late-cancellation rule. Billing logic is out of scope.
- **Issue / branch:** #1781, `feat/issue-1781-session-cancelled-at`, cezar worktree `f781f498-…`.
- **Approval:** the migration (one nullable `cancelled_at timestamptz` on `activities_occurrences`, no backfill) and
  the additive `cancelledAt` entry field were approved by the owner on #1781 (comment of 2026-12-19).
- **Spec:** no feature spec (the consumer's spec is private, D-067). The seam is listed in the contracts table of
  `.ai/specs/2026-11-23-vereino-enterprise-package.md`; that row now names `cancelledAt`, with a changelog file.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1781. Branch renamed, claimed #1781 (assignee, `in-progress`,
   `🤖` claim comment naming the run).
2. Mapped every write that sets an `Occurrence` status (`grep` over `activities` and the other modules; no raw SQL sets
   it): `activities.occurrences.cancel` and `.restore` (and the shared `restoreOccurrence` used by every undo),
   `activities.club_events.cancel` (its planned future part sessions) and its undo, and the two staging seeds
   (`pilot-seed-contributor`, `pilot-refresh`). `activities.club_event_parts.cancel` cancels only a part without a
   session, so it has no `Occurrence`. Facility closures only flag `needs_reschedule`; they cancel nothing.
3. Entity `Occurrence.cancelledAt` (`cancelled_at`, nullable); `yarn db:generate` ran offline from the snapshot and
   produced `Migration20261220063825_activities` (`alter table … add "cancelled_at" timestamptz null`, down drops it).
   The snapshot diff is the one column block.
4. Commands: the cancel sets `cancelledAt` to the command's `updatedAt`; the club event cancel sets it to the same `now`
   as each session's `updatedAt`; the restore and the club event cancel's undo clear it. The occurrence snapshot carries
   `cancelledAt` (absent in older snapshots = not recorded), so an undo puts back the value it had: the undo of a cancel
   clears it, the undo of a restore restores the original cancellation time.
5. `PlaceSessionEntry.cancelledAt: Date | null` — the row's value for a `cancelled` entry, null otherwise. The default
   read still selects `planned` only; every facilities caller maps fields explicitly, so their outputs do not change.
6. Integration test `ISSUE-1781-session-cancelled-at` with a new DI probe (`_fixtures/place-sessions-probe`, helper
   `placeSessionsThroughService` in `_fixtures/activities.ts`), as the #1648 directory probe does.

## Decisions

- **"Default read unchanged":** the default read returns the same rows, order and values; each entry has the new key
  `cancelledAt: null`, because the issue's type is `cancelledAt: Date | null` (not optional). The test asserts that the
  default read equals the planned subset of the read with `include: ['cancelled']`, and the exact key set.
- **Undo of a restore** puts back the original cancellation time rather than the undo time: an undo returns the record
  to its earlier state, as it does for `completedAt` (#1582).
- `BACKWARD_COMPATIBILITY.md` lists no `PlaceSessionEntry` shape, so it is not changed (the issue asks only if it did).
- No new lesson: nothing surprising came up.

## Files changed

- `packages/app/src/modules/activities/{data/entities.ts,commands/occurrences.ts,commands/club-events.ts,services/place-sessions.ts,services/pilot-seed-contributor.ts,services/pilot-refresh.ts,di.ts}`
- `packages/app/src/modules/activities/migrations/{Migration20261220063825_activities.ts,.snapshot-open-mercato.json}`
- `packages/app/.ai/qa/tests/activities/ISSUE-1781-session-cancelled-at.spec.ts`,
  `packages/app/.ai/qa/tests/_fixtures/{activities.ts,place-sessions-probe/probe.mjs}`
- `.ai/specs/2026-11-23-vereino-enterprise-package.md`,
  `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-20-issue-1781-session-cancelled-at.md`

## Commands and results

- `yarn generate`: ok. `yarn db:generate`: only `activities` changed (one column).
- `yarn typecheck`: exit 0.
- `yarn spec-changelogs:check`: valid. `yarn guard`: no blocking findings.
- `yarn typecheck:qa`, `lint`, `format:check`, `entity-tables:check`, `qa-texts:check`, `route-isolation:check`,
  `di-commands:check`: all exit 0.
- `yarn test:integration:vereino --filter ISSUE-1781`: the first run failed twice (with retry) on an exact-equality
  check of `cancelledAt` against the record's `updatedAt`:
  `Expected: 1797749197397 Received: 1797749197396` — the ORM sets `updated_at` again at flush, about 1 ms later than
  the value the command copied. The check was dropped; the time-window check stays. Second run: `1 passed (3.2m)`.

- `yarn verify`: all 28 steps passed.

## Open problems / next steps

- The consumer (#1651, Enterprise) computes the late-cancellation rule from `cancelledAt`.
