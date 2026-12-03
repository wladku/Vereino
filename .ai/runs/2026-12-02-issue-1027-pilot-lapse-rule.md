# Run: pilot register phase 4 — lapse rule behind an operator switch (#1027)

- **Trigger:** cezar `vereino-issue` run `106f9a7c` on issue #1027 (label `cezar`), after the owner's decision of
  2026-12-02 on #1027 (option A for the API read guard). An earlier run (`c2d378b9`) stopped before code and asked.
- **Spec:** `.ai/specs/implemented/2026-12-01-vereino-pilot-register.md`, phase 4 (REQ-PR12, PR-AC-12; D-048, Q-PR09).
- **Branch:** `feat/issue-1027-pilot-lapse-rule-switch` from `main` at `f8aa814f`.
- **Ask First:** the additive `pilot_register` migration is covered by the module's spec approval and the issue; the
  local patch of `src/app/api/[...slug]/route.ts` by the owner's option A on #1027. The migration was generated with
  `yarn db:generate` (offline, from the module snapshot) and reviewed; it was not applied to any real database. The
  lapse switch stays off in every deployed environment (only the integration runner sets it).

## Steps

1. Duplicate guard (two earlier runs of #1027 were `done`, none queued or running), claim (assignee, `in-progress`,
   `🤖` comment naming this run).
2. Read phase 4 of the spec, the module, `club_core` offboarding (`club_core.clubs.offboard`, export request,
   `delete-club`), the command interceptor contract, the page middleware contract and the API catch-all.
3. (a) Entity columns + migration `Migration20261202092339`; `lib/lapse.ts` (switch, stages, dates, notices, keys,
   allow-lists, `delete-club` commands) with unit tests.
4. (b) Commands `pilot_register.pilots.advance_lapse` and `.mark_lapse_notice_sent`, `services/lapse-notices.ts`,
   templates `pilot_register.pilot_lapse` / `.operator_pilot_lapse` with in-app types; daily job runs both after the
   reminder; operator decisions clear the lapse and withdraw the offboarding notice.
5. (c) Guards: `commands/interceptors.ts` (`pilot_register.lapse-read-only`, `*`), `services/lapse.ts`
   (`restrictedClubOf`, `readOnlyRefusal`, `lapsedApiRefusal`, `lapsedPageRedirect`, `setOffboardingNotice`),
   `di.ts` registers `apiRequestGuard` only while the switch is on, the catch-all patch calls it after authorization,
   `frontend/middleware.ts` + `backend/middleware.ts`, page `/club/lapsed`.
6. (d) club-status lapse fields, banner and settings section, operator list column + filter "Do usunięcia", detail
   section with the `delete-club` commands, CLI `lapse-status`, i18n en/pl, `.env.example`, `docs/ops/clubs.md`,
   `CONTRIBUTING.md` local-patch row, `AGENTS.md` exception entry.
7. TEST-PR09 (integration: switch off and on, every step, guards, message page at 375 px pl, dry run, mark paid,
   another club untouched). The runner sets `VEREINO_PILOT_LAPSE_RULE=on` for the app; the fixtures' `runPilotDaily`
   runs the job with the switch off unless a test turns it on, so TEST-PR06/PR07 keep phase 3 behaviour.
8. Spec status Implemented, moved to `implemented/`, links fixed; changelog file.

## Decisions

- **Guard scope.** The restricted club of a caller is the counted live register row of the caller's tenant (one club =
  one tenant) in `read_only` or `due_for_deletion`. The command interceptor refuses only commands with a user (session
  or API key): club jobs (the export worker, the lapse step's own `club_core.clubs.offboard`) and the operator's shell
  (`delete-club`) must run. Sessionless token routes carry no scope in the interceptor context and are not covered.
- **Allow-lists.** Commands: `pilot_register.*`, `club_core.clubs.export_request`, the actor's own `auth.users.update`.
  API paths for users without `club_admin`: `/auth/*` and `/foundation/profile*`. Pages: `/club/lapsed` only.
- **Switch read.** `apiRequestGuard` is registered only while the switch is on; the catch-all reads its presence once
  per process, so with the switch off no request pays for a container. Every guard also re-checks the switch and
  `registerMayAct` (production or the runner's allow flag).
- **Clearing.** Any operator decision that leaves `no_decision` clears the lapse; a restricting lapse's offboarding
  notice is withdrawn, except for `end` (the club is leaving). An undo does not restore a cleared lapse.
- **Grace never retroactive.** A club past its end when the switch is turned on starts its 14 days that day.

## Files changed

- `packages/app/src/modules/pilot_register/**` (entity, migration, lib, services, commands, interceptors, middleware,
  page, widgets, components, i18n, CLI, unit tests)
- `packages/app/src/app/api/[...slug]/route.ts` (local patch), `packages/app/.env.example`,
  `packages/app/scripts/vereino-ephemeral.mjs` (+ test), `packages/app/.ai/qa/tests/_fixtures/pilot-register.ts`,
  `packages/app/.ai/qa/tests/pilot_register/TEST-PR09-lapse-rule.spec.ts`
- `AGENTS.md`, `CONTRIBUTING.md`, `docs/ops/clubs.md`, the spec (moved), its changelog file, this log.

## Commands and results

- `npx jest src/modules/pilot_register --coverage` → 12 suites, 100 % lines/branches/functions of `pilot_register/lib`.
- `yarn db:generate` → `pilot_register: generated Migration20261202092339_pilot_register.ts` (six nullable columns,
  one index; every other module "no changes").
- `yarn typecheck` → passed.
- `yarn test:integration:vereino --filter TEST-PR09`: first run failed in the test's own setup —
  `Error: [internal] no 1-month start ends -210–-200 days after 2026-12-02` (`startEndingIn` searches a narrow
  window); fixed with a fixed start 230 days back → 1 passed (40.5 s). Screenshots checked: `/club/lapsed` at 375 px
  in Polish, the administrator's panel with the read-only banner under the offboarding notice and the lapse rows in
  the settings section.
- `--filter TEST-PR06` → 1 passed; `--filter TEST-PR07` → 1 passed (switch off for the job: phase 3 behaviour).
- `yarn verify`: failed at `typecheck:qa` (`'notice' is possibly 'null'` in TEST-PR09), then `lint`
  (`no-unnecessary-type-assertion` in `commands/interceptors.ts`), then `ds:check` (`[arbitrary-tailwind]` on the
  lapsed page); each fixed and resumed; final full run → `all 25 step(s) passed`.
- `yarn guard` → no blocking findings (warning: `AGENTS.md` changed — the exception entry for the lapse guards).

## Open problems / next steps

- The switch stays off until the owner's lawyer consultation (Q-PR09); turning it on is the operator's act
  (`docs/ops/clubs.md`).
- Sessionless token routes of a read-only club (public sign-up, declaration and order links) are not refused by the
  guards; the owner may want a follow-up if the lawyer requires it.

## Follow-up run: CI shard 6 red on PR #1068 (2026-12-02)

- **Trigger**: cezar `vereino-pr` run for PR #1068 — required check `integration (shard 6/9)` failed; worked on a
  detached HEAD at `origin/feat/issue-1027-pilot-lapse-rule-switch` (`main` already merged in, nothing to merge).
- **Failure (verbatim)**: TEST-PR09 and TEST-O14, both at `club_core delete-club --dry-run`:
  `{"status":"refused","reason":"tables_not_covered","uncovered":["qa_probe_single_links","qa_probe_until_expiry_links"],"missing":[]}`.
- **Root cause**: the TEST-F07 token-link probe (`_fixtures/token-link-probe/probe.mjs`) creates two `tenant_id`
  tables and never dropped them. The shard runs in one worker in file order; TEST-PR09 (new in this PR) changed the
  shard split, so TEST-F07 (#26 in shard 6) now ran before two `delete-club` tests. Not a product bug.
- **Fix**: the probe drops both tables when its run ends and reports `leftTables`; TEST-F07 asserts it is empty.
  Lesson `new-tenant-table-joins-the-club-tables-list` extended (test-only tables).
- **Checks**: `yarn test:integration:vereino --filter TEST-F07` → 1 passed; `--filter TEST-PR09` → 1 passed; `yarn typecheck:qa` → exit 0;
  `yarn qa-texts:check` → 0 problems; `yarn lessons:check` → valid.
