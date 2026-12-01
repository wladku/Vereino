# Run: #993 — pilot register phase 1 (register, start capture, operator list)

- **Trigger:** cezar `vereino-issue` run (`cezar` label on #993), skill `om-auto-fix-issue` with the repo override.
- **Issue / spec:** #993 (E34-S02), spec `.ai/specs/2026-12-01-vereino-pilot-register.md` phase 1, epic #983, story
  #984 (decisions D-048). **Branch:** `feat/issue-993-pilot-register-start-capture`.
- **Ask First:** the module, its table and migration, the operator scope env and the two `AGENTS.md` exception entries
  were approved by default on #984 (`## Default applied`, 2026-12-01, owner's rule of 2026-11-26; Q-PR01…Q-PR05,
  Q-PR10). The migration was generated with `yarn db:generate` against a throwaway PostgreSQL container and reviewed;
  it was not applied to any real database.

## Steps

1. Duplicate guard: no other queued or running run for #993. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the spec, the training library tenant (`library-init`, the closest operator-scope precedent), club onboarding
   (`setupInitialTenant`), the action-log service, the command bus log scope and the event bus delivery rules; a
   read-only subagent mapped the integration harness (runner env, fixtures, isolation inventory, CLI from tests).
3. Pure logic first (`lib/pilot-dates.ts`, `status.ts`, `operator-scope.ts`, `pilot-view.ts`, `pilot-changes.ts`) with
   unit tests at 100 % lines/branches/functions.
4. Module `pilot_register`: entity + migration, commands (system: `create_for_club`, `capture_start`, `club_deleted`;
   operator: `update`, `mark_paid`, `extend`, `end`, undoable), the register service, three subscribers, the CLI
   (`init-operator-scope`, `backfill`, `status`), six operator routes with `metadata` + `openApi`, list and detail pages
   with the action dialogs and the history, en/pl catalogs.
5. Runner env (`VEREINO_OPERATOR_*`, `VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION=1`), the boot check refusing the
   switch on deployed hosts, the isolation inventory, `.env.example`, `docs/ops/clubs.md`, the `AGENTS.md` entries.
6. Integration tests TEST-PR01, PR02, PR03, PR04, PR10, run locally one id per run.

## Decisions

- **Operator tenant under configured ids.** `init-operator-scope` creates the tenant like `training library-init`
  (so the runner can name the ids in advance) plus DEK, encryption maps, one `operator` role whose ACL holds only the
  two register features, and the operator's user through the platform's `auth.users.create` with its invitation. No
  `defaultRoleFeatures`: no club role or superadmin gets the features; every route also refuses other tenants (403).
- **Every command logs in the operator scope** (`buildLog` returns the operator tenant/org), so the club's audit log
  never shows a register entry; the history reads the action log by `resource_kind = pilot_register.pilot`.
- **System commands take the club from the job context only**, never from input.
- **The sign-in subscriber is in-process** (`persistent: false`): the platform emits `auth.login.success` without
  `persistent`, so every subscriber runs inline; it is idempotent and checks the `club_admin` grant through the scope
  contract, not a role name.
- **Error code** `pilot_invalid_transition` instead of the spec's `invalid_transition`: `contracts:check` requires
  codes unique across modules and `foundation` already declares `invalid_transition`.
- **Length 1–36** (vocabulary, `length_too_long`); the data model table's "1–24" read as a typo.
- **`counted` filter** takes `true` (default), `false` or `all`; the page's "Show not counted" sends `all`.
- **TEST-PR03** covers the not-counted path end to end; the runtime switch that stops a counted row outside
  production (`registerMayAct`) is unit-tested, because the runner's server must allow counted rows for TEST-PR01/04.

## Files changed

- `packages/app/src/modules/pilot_register/**` (new module), `packages/app/src/modules.ts`,
  `packages/app/vereino-modules.json`.
- `packages/app/scripts/vereino-boot-env.mjs`, `vereino-ephemeral.mjs` and their tests.
- `packages/app/.ai/qa/tests/pilot_register/*`, `_fixtures/pilot-register.ts`,
  `_fixtures/isolation/inventory/pilot_register.json`.
- `AGENTS.md`, `docs/ops/clubs.md`, `packages/app/.env.example`, the spec changelog file, this log.

## Commands and results

- `npx jest src/modules/pilot_register` → 5 suites, all passed, 100 % coverage of `pilot_register/lib`.
- `node --test scripts/__tests__/vereino-boot-env.test.mjs scripts/__tests__/vereino-ephemeral.test.mjs` → 73 passed.
- `yarn db:generate` (throwaway container) → `pilot_register: generated Migration20261201091958_pilot_register.ts`.
- First TEST-PR01 run failed: `auth.users.create` → `Either password or sendInviteEmail is required`; fixed by
  creating the operator user with the platform's invitation.
- First TEST-PR10 run failed: `club_core delete-club` → `club tables not covered: pilot_register_pilots`. Fixed with
  `lib/club-tables.ts` + `registerClubDataContributor` in `di.ts` (rows live in the operator tenant, so export and
  deletion touch none); the lesson `new-tenant-table-joins-the-club-tables-list` was repeated, so it is now an
  `AGENTS.md` rule. TEST-M07 (club export/delete/restore) re-run for the affected area.
- The screenshots showed the platform's "Access denied" toast for the operator: `useStaffPerson`
  (`src/components/use-staff-person.ts`) read `GET /api/people/me` (`people.self`) without `OWN_FORBIDDEN_HEADERS`. It now
  sends the header and treats 403 like 404 (no linked person); TEST-PR04 asserts no unhandled 403 on the operator's pages.
- Final: `yarn verify` → `all 25 step(s) passed`; `yarn guard` → no blocking findings (warning: `AGENTS.md` changed);
  TEST-PR01, TEST-PR02, TEST-PR03, TEST-PR04, TEST-PR10 and TEST-M07 passed locally.

## Open problems / next steps

- Phase 2 (snapshots, tiers), phase 3 (reminders, banner, settings section) are separate stories; phase 4 waits for
  Q-PR09 (owner and lawyer).
- Production setup: `init-operator-scope`, the two env ids, `backfill` (runbook in `docs/ops/clubs.md`).
