# Run: #995 — pilot register phase 3 (reminders, deciding status, the club administrator's view)

- **Trigger:** cezar `vereino-issue` run (`cezar` label on #995, run `13d481ec`), skill `om-auto-fix-issue` with the repo
  override.
- **Issue / spec:** #995 (E34-S04), spec `.ai/specs/2026-12-01-vereino-pilot-register.md` phase 3, epic #983, story
  #984 (D-048). **Branch:** `feat/issue-995-reminders-deciding-status-admin-view`, stacked on the phase 1 branch
  `feat/issue-993-pilot-register-start-capture` (PR #996) as the owner asked on #995 (2026-12-01; rule of 2026-11-24).
- **Ask First:** the module, the operator scope env, the `AGENTS.md` exception entries and the new `club_core` spot were
  approved by default on #984 (`## Default applied`, Q-PR01, Q-PR02, Q-PR07, Q-PR08). Phase 3 adds no table and no
  migration.

## Steps

1. Duplicate guard: only this run for #995. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run).
2. Reset the task branch onto the head of PR #996 (phase 1). Phase 2 (#994) is not built, so this phase declares the
   daily club job itself; phase 2 adds the snapshot step to it.
3. Read the closest pattern (`lifts`: `declareClubJobs`, `clubJobWorker`, e-mail templates with in-app twins, dispatch
   enqueue in the command transaction and publish after commit), the dispatch request, `enrolment`'s bare-address mail,
   the people directory's `roleHolderIdsOn`, the offboarding banner and the isolation probe rules.
4. Pure logic with unit tests at 100 %: `lib/status.ts` (`dailyStatus`), `lib/reminders.ts` (due reminder, keys,
   operator addresses), `lib/club-status.ts` (the administrator's view and banner).
5. Server: system commands `pilot_register.pilots.advance_status` and `.mark_reminder_sent` (enqueues both dispatches
   and stamps the row in one transaction, publishes after commit), `services/reminders.ts`, `services/daily.ts`,
   worker `pilot_register:daily`, CLI `pilot_register daily --tenant --org`, templates + notification types,
   `GET /api/pilot_register/club-status`.
6. UI: banner widget on `backend:layout:top`, the spot `club_core:settings:after-form` on the club settings page and the
   read-only "Pilot" section injected there; en/pl catalogs.
7. Runner env (`VEREINO_OPERATOR_EMAIL`, `VEREINO_OPERATOR_CONTACT_EMAIL`), `.env.example`, `docs/ops/clubs.md`, the
   isolation probe of the new route, `AGENTS.md` exception entry extended, `ISSUE-629` sweep schedule count 24 → 25.
8. Integration tests TEST-PR06 and TEST-PR07 (new), ISSUE-629 (edited), run locally one id per run.

## Decisions

- **`club-status` answers `200 { pilot: null }`, not 404**, for a club without a counted pilot: the banner reads it on
  every backend page of every club, and a 404 would log a failed request in the console of every club without a pilot.
  Recorded in the spec changelog file of this phase.
- **Reminders in the club's language:** the recipients the audience resolves keep their channels, their locale is set
  to `ClubSettings.default_locale` (spec *Reminder*). The operator copy uses the club's language too (the spec names no
  operator language; the clubs and the operator are Polish today).
- **Operator copy in the club's scope:** a second dispatch with a bare address, key `…:operator`, so it retries and
  dedupes like the club's own; unset `VEREINO_OPERATOR_EMAIL` skips it with a warning.
- **In-app notice text is generic** (the notifications tables are not encrypted, DD-M07): it points to the club
  settings, which show the dates.
- **Shell twin `pilot_register daily`:** runs the same commands for one club in the CLI process; the tests use it to vary
  the environment (operator address unset) and it lets the operator re-run a club at once.
- **Count and tier in the operator e-mail** are `—` until phase 2 provides snapshots.

## Files changed

See the PR diff: `pilot_register` (`lib/status.ts`, `lib/reminders.ts`, `lib/club-status.ts`, `lib/club-jobs.ts`,
`commands/pilots.ts`, `services/{daily,reminders,register}.ts`, `workers/daily.ts`, `emails/templates.ts`,
`notifications.ts`, `api/club-status/route.ts`, `components/club-pilot-client.ts`, `widgets/**`, `di.ts`, `cli.ts`,
`data/validators.ts`, `i18n/*.json`), `club_core/backend/club/settings/page.tsx`, the runner env and its test,
`.env.example`, `docs/ops/clubs.md`, `AGENTS.md`, the isolation inventory, tests and fixtures.

## Commands and results

- `npx jest src/modules/pilot_register/lib --coverage` → 7 suites, 57 tests passed; 100 % statements/branches/functions/lines.
- `yarn typecheck` → exit 0.
- `node --test --experimental-test-module-mocks scripts/__tests__/vereino-ephemeral.test.mjs` → 37 passed.
- Integration, local, one id per run (production build + Testcontainers):
  - `yarn test:integration:vereino --filter TEST-PR06` → `1 passed` (first run).
  - `--filter TEST-PR07` → `1 passed`.
  - `--filter ISSUE-629` (edited: sweep schedules 24 → 25) → `2 passed`.
  - `--filter ISSUE-628` (new `club-status` read probe) → `1 passed`.
- `yarn verify` → first run failed at `test`: `Coverage for statements (99.2%) does not meet "./src/modules/pilot_register/lib/" threshold (100%)` (`lib/club-jobs.ts` had no test); added `lib/__tests__/club-jobs.test.ts`; `yarn verify --from test` → 3 passed; final full `yarn verify` → `all 25 step(s) passed`.
- `yarn guard` → no blocking findings; warning: `AGENTS.md` changed (the approved exception entry names the daily job and the club status route).

## Open problems / next steps

- Phase 2 (#994) adds the snapshot step to `pilot_register:daily` and fills the operator e-mail's count and tier.
- Phase 4 stays blocked on Q-PR09.

## Rebase onto main after #996 squash-merge (2026-12-01, om-auto-fix-pr run)

- Trigger: #996 (phase 1) was squash-merged into `main` (b9daa20d) and PR #1002 was retargeted to `main`; it showed `CONFLICTING`.
- Merged `origin/main` into the PR head (no rebase, no force-push). 16 conflicts, 15 of them add/add on files that came from
  the #996 branch: the #996 head (240eac67, already merged into this branch) equals `main` for each of them, so the
  branch's version is the correct result. `docs/ops/clubs.md` merged three-way against the #996 head without conflict.
  The diff against `main` now holds only this PR's own changes.
- `yarn verify` → `all 25 step(s) passed`.
- Integration, local, one id per run: `TEST-PR06` → `1 passed`; `TEST-PR07` → `1 passed`; `TEST-PR02` (conflicted file)
  → `1 passed`; `ISSUE-629` → `2 passed`; `ISSUE-628` → `1 passed`.
