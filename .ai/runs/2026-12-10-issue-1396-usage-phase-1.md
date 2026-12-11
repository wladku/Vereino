# Run: #1396 — operator usage statistics, phase 1 (E45-S02)

- **Trigger:** cezar `vereino-issue` run `52b94ae0-a254-4329-9d17-cf51b518bc6b`, 2026-12-10, skill `om-auto-fix-issue` (label `cezar` on #1396).
- **Spec:** `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` (Ready), *Implementation Phases → Phase 1*. Ask First items (new table and columns with their migration in the operator scope, AGENTS.md wording Q-US03, platform charts Q-US13) are approved in the spec's *Resolved Questions*.
- **Branch:** `feat/issue-1396-daily-counts-staging-pilots`.
- **Duplicate guard:** no other queued or running run for #1396.

## Steps

1. Claimed the issue (assignee, `in-progress`, 🤖 comment naming this run).
2. Contract in `@vereino/core` (`usage-metrics.ts`): the 25 catalogue keys, rolling and event sets, each source module's own keys, the contributor type and its DI token.
3. Delegated the four contributors to one subagent (disjoint files): `people` (sign-ins and accounts by role through `roleHolderIdsOn`, guardianships, `groups.directory`, the new `foundation` helper `activeAccountSignIns`; pure fold in `people/lib/usage-signins.ts`), `activities`, `communication` (role classes in `communication/lib/usage-roles.ts`) and `payments`; `groups.directory` gained `participantIdsOn`. Reviewed the result; changed sessions from the slot date to `start_at` within the club day ("sessions starting on the day").
4. `pilot_register`: entity `PilotUsageDayRecord` (append-only) and `staging_pilot`, `staging_pilot_since`; migration generated offline (`yarn db:generate`), its `down()` drop of the table added by hand; table added to `PILOT_REGISTER_CLUB_TABLES`.
5. Pure libraries with 100 % unit coverage: `usage-metrics.ts` (run plan per day and module, club day bounds, validation of a contributor's answer), `usage-periods.ts`, `usage-trend.ts`, `staging-pilot.ts`, `usage-list.ts`; a static check that no `pilot_register` file imports another module's entities (`services/__tests__/no-foreign-entities.test.ts`; `lib/` forbids `node:fs`).
6. Command `pilot_register.usage.record_day`, run last and isolated in the daily job; a failed contributor is returned as `usage.problem` and the worker raises it as the job's problem after the earlier steps.
7. Command `pilot_register.pilots.set_staging_pilot` + `POST /api/pilot_register/pilots/{id}/staging-pilot`; `GET /api/pilot_register/usage/clubs`; page `/backend/operator/usage` (menu "Operator › Usage"); the staging pilot action in the register's action dialog (the dialog now uses `RequiredMark`, `RequiredNote`, `ErrorSummary`, `FieldErrorMessage`, keeping its test ids) and the "Staging pilot" tag in the register list and detail; i18n en/pl; isolation inventory; AGENTS.md exception wording.
8. Integration tests TEST-US01, US02, US03, US04 (list part), US08 with the fixture `_fixtures/usage.ts`.

## Decisions

- **Per-module catch-up.** The plan asks a module for a catch-up day only when one of its event keys has no row that day, so a switched-off module is never asked and a failed one is retried next night; the contract carries `USAGE_MODULE_METRICS` and a value for a key another module owns is dropped.
- **Readings of the catalogue** (also in the spec changelog file): `.any` = every active user of the club; `staff_days_since_signin` counts to the recorded day, clamped at 0; payments exclude reversing, reversed and overpayment rows; the list reads the last 60 club days.
- **Quiet flag, comparison, detail page, weekly summary, backfill** stay in phases 2 and 3; the list's API has no `quiet` filter yet.
- **Production refusal** of the mark is proven by the unit test of `stagingPilotRefusal`; the runner's server is not production and cannot be switched per test.
- **Module switched off** (TEST-US02's second half) cannot be produced at run time by the runner; covered by the plan's unit tests and `hasRegistration`.

## Commands and results

- `yarn workspace @vereino/core test` — 100 % coverage.
- `npx jest src/modules/pilot_register src/modules/people/lib src/modules/communication/lib` — 53 suites, 641 tests passed; `pilot_register/lib` 100 % lines/branches/functions.
- `yarn typecheck`, `tsc -p .ai/qa/tests` — clean.
- `yarn lint` — first run: 8 errors in new files (`Number()`/`String()` no-ops, non-null assertions, `node:fs` in `lib/__tests__`, a variable named `module`); fixed.
- `yarn test:integration:vereino --filter <id>`, one id per run: TEST-US08 1 passed; TEST-US03 1 passed; TEST-US01 and TEST-US02 first failed (`yarn mercato pilot_register backfill exited 1 … VEREINO_OPERATOR_* is not configured`: the fixture did not run `init-operator-scope`; fixed in `_fixtures/usage.ts`), then 1 passed each; TEST-US04 first failed (`horizontal scroll at 375 px … Received: 469`: the page wrapper was a `grid` whose auto track grew to the table's width; then `page wider than 375 px by 217 px`: the trend's `sr-only` text, absolutely positioned, escaped the table's scroll container), fixed (block wrapper, `relative` on the trend) and then 1 passed.
- `yarn verify`: see the PR body.

## Files changed

`packages/core/src/usage-metrics.ts` (+ test, index); `packages/app/src/modules/pilot_register/**` (entities, migration, snapshot, libs + tests, services `usage.ts`, `register.ts`, `daily.ts`, commands `usage.ts`, `pilots.ts`, routes, page, components, i18n, validators, worker); contributors in `people`, `activities`, `communication`, `payments` (+ their `di.ts`); `groups/services/group-directory.ts`, `groups/di.ts`; `foundation/services/accounts.ts`, `foundation/index.ts`; `AGENTS.md`; QA tests and fixtures; spec changelog file; this log.

## Next steps

- Phase 2 (#E45-S03): club detail, comparison, quiet e-mails and weekly summary; phase 3: `usage-backfill` and retention.
- After deploy on staging: mark opatkowianka, ks-ola, gwiazda, ks-kacper, olek and proswim as staging pilots.
