# Run: pilot register phase 2 — monthly snapshot and size tier (#994)

- **Trigger:** cezar `vereino-issue` run on issue #994 (label `cezar`), owner comment 2026-12-01: build now, stacked
  on the phase 1 branch of PR #996.
- **Spec:** `.ai/specs/2026-12-01-vereino-pilot-register.md`, phase 2 (REQ-PR06, REQ-PR07; D-048).
- **Branch:** `feat/issue-994-monthly-snapshot-size-tier`, based on `feat/issue-993-pilot-register-start-capture`
  (PR #996) at `50bbba99`.
- **Ask First:** the tables, their migration and the extension of the `AGENTS.md` exception entry are covered by the
  default approval on #984 named in the issue. The migration was generated with `yarn db:generate` against a throwaway
  PostgreSQL container and reviewed; it was not applied to any real database.

## Steps

1. Duplicate guard (no other run of #994), claim (assignee, `in-progress`, `🤖` comment naming this run).
2. Read the spec's phase 2 and the phase 1 module; mapped the club-jobs engine (`declareClubJobs`, `setUpClubJob`,
   `clubJobWorker`, `foundation club-jobs sweep`).
3. `groups`: `groupsActiveParticipantCount` (`services/active-participant-count.ts`, DI value, one integer).
4. `pilot_register`: entities `PilotSnapshotRecord`, `PilotTierRecord` + migration; `lib/tiers.ts` (tier of a count,
   duplicate check, previous month); `lib/club-jobs.ts` + `workers/daily.ts`; command
   `pilot_register.pilots.record_snapshot`; commands `pilot_register.tiers.create|update|delete` (undoable);
   `services/snapshots.ts`; route `/api/pilot_register/tiers`; page `/backend/operator/pilots/tiers`
   (`TiersTable`); list link to the tiers; monthly counts on the detail; i18n en/pl; isolation inventory.
5. The club's job state: `addClub` (club-created subscriber and `backfill`) runs `create_for_club`, then
   `setUpClubJob(pilot_register:daily)`.
6. Tests: TEST-PR05 (new), TEST-PR08 (new), TEST-PR03 (snapshot step for a row not counted), ISSUE-629
   (`SWEEP_SCHEDULES` 24 → 25, lesson `new-module-schedule-updates-set-up-club-tests`).
7. Docs: `docs/ops/clubs.md` (tiers, monthly count), `groups/README.md`, `AGENTS.md` exception entry, spec changelog.

## Decisions

- **Snapshot window:** the previous calendar month of the club's today; the job runs daily and stores it when it is
  missing, so the first run of a month (or the catch-up) records it once (DD-PR05). No test clock exists, so TEST-PR05
  seeds memberships relative to today's previous month.
- **Count query** lives in `groups` (DD-PR06) and returns one integer; the count is read outside the operator
  transaction, the insert happens under the register row's lock with a re-check, plus the unique (pilot, month) index.
- **No `groups`:** the command throws, so the club job records a problem and the engine retries (spec: "a job problem
  is recorded").
- **Snapshots only for counted rows** of clubs not deleted, and only where the register may act (production or the
  runner's allow flag), like start capture.
- **Tiers routes are hand-written operator routes, the page a dialog form** (not `makeCrudRoute`/`CrudForm`): the
  operator scope comes from the environment and every other tenant gets 403, which the session-scoped CRUD factory
  does not give; this follows phase 1's operator routes and dialogs. Recorded in the spec changelog file.
- **Tier labels** are unique case-insensitively among live tiers (`lower(label)` partial unique index); thresholds are
  unique too; a deleted tier frees both.
- **History:** a snapshot is logged on the row (action `snapshot`, "Monthly count recorded") in the operator scope.
- **Job set-up for clubs** happens on the register's own path (subscriber, `backfill`), not in a `setup.ts`, so
  clubs created by test fixtures outside `create-club` get no new per-club schedule (ISSUE-629's `CLUB_JOBS` stays).

## Files changed

- `packages/app/src/modules/groups/{di.ts,README.md,services/active-participant-count.ts}`
- `packages/app/src/modules/pilot_register/**` (entities, migration, lib, services, commands, workers, api, pages,
  components, i18n, unit tests)
- `packages/app/.ai/qa/tests/pilot_register/TEST-PR05-*.spec.ts`, `TEST-PR08-*.spec.ts`, `TEST-PR03-*.spec.ts`,
  `_fixtures/pilot-register.ts`, `_fixtures/isolation/inventory/pilot_register.json`,
  `foundation/ISSUE-629-retire-club-schedules.spec.ts`
- `AGENTS.md`, `docs/ops/clubs.md`, `.ai/specs/changelog/2026-12-01-vereino-pilot-register/2026-12-01-issue-994-phase-2.md`,
  this log.

## Commands and results

- `npx jest src/modules/pilot_register --coverage` → 8 suites, 57 tests passed, 100 % lines/branches/functions of
  `pilot_register/lib`.
- `yarn typecheck` → passed.
- `yarn db:generate` (throwaway container) → `pilot_register: generated Migration20261201132925_pilot_register.ts`
  (two tables, their indexes and checks only).
- `yarn test:integration:vereino --filter TEST-PR05` → 1 passed.
- `--filter TEST-PR08`: first run failed — `no horizontal scroll: Expected <= 376, Received 666` at 375 px (the
  page's `grid` wrapper let the table widen the page); fixed with a `flex min-w-0 flex-col` wrapper → 1 passed.
- `--filter TEST-PR03` → 1 passed; `--filter TEST-PR10` → 1 passed; `--filter ISSUE-629` → 2 passed.

- `yarn verify` → `all 25 step(s) passed`; `yarn guard` → no blocking findings (warning: `AGENTS.md` changed).
- Merged the updated `feat/issue-993-pilot-register-start-capture` (it had merged `main`): one conflict in `AGENTS.md`
  (docs; the pilot seed sentence from `main` kept, the phase 2 wording re-applied); `yarn verify` again → all 25 passed.
- PR #1001 opened against the #996 branch; issue claim released.

## Open problems / next steps

- Phase 3 (status moves, reminders, banner, settings section) is the next story; phase 4 waits for Q-PR09.
