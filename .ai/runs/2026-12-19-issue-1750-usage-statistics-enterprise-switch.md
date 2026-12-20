# Run: issue #1750 — `usage_statistics` in the Enterprise switch, usage code out of the public `pilot_register`

- **Trigger:** cezar run `00d86090-ca2f-4674-bb07-a5a434b4415a` (workflow `vereino-issue`, `issue.labeled` `cezar`),
  skill `om-auto-fix-issue`.
- **Issue:** #1750 (filed by the owner; owner decision 2026-12-18 on the operator module ids, D-063 point 4; no new
  dependency, no migration).
- **Branch:** `chore/issue-1750-usage-statistics-enterprise-switch`.
- **Specs:** `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` and
  `.ai/specs/2026-11-23-vereino-enterprise-package.md` (one changelog file each).

## Goal

An overlay build loads the operator usage statistics from the Enterprise module `usage_statistics`; the public
`pilot_register` no longer defines them, so the ORM no longer sees `pilot_register_usage_days` twice
(`MetadataError: Duplicate table names are not allowed`) and an overlay app starts. The public build keeps working
without usage statistics.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1750. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `packages/app/src/modules.ts`: `usage_statistics` from `@vereino/enterprise` inside the `enterprise-switch` block,
   right after `pilot_register`. The public CI fixture package gains a stub module `usage_statistics` (metadata, empty
   catalogs), listed in `ENTERPRISE_MODULE_IDS`, the package description and the README, like `host_venue` (#1700):
   without it the CI job `enterprise-overlay` fails at `yarn generate` (run log of 2026-12-18).
3. Removed from `pilot_register`: the entity `PilotUsageDayRecord`, the table from `lib/club-tables.ts`,
   `commands/usage.ts`, `services/usage.ts`, `lib/usage-{periods,metrics,list,trend}.ts` with their unit tests,
   `components/UsageTable.tsx`, `api/usage/clubs/route.ts`, `backend/operator/usage/*`, the 18 `pilot_register.usage.*`
   and `history.actions.usage` catalogue keys, the usage step of `services/daily.ts` (and `usage` of its result) and
   the worker's problem raise, `usageListQuerySchema` and `recordUsageSchema`, the usage groups of
   `lib/staging-pilot.ts` (`isWatched`, `usageGroup`, `STAGING_PILOT_GROUP`, `UsageGroup`) and the usage client of
   `components/pilot-client.ts`. `lib/usage-trend.ts` is not in the issue's list but was used only by `usage-list.ts`.
   `cli.ts`, `di.ts`, `api/shared.ts`, `lib/error-codes.ts`, `lib/pilot-view.ts` and `components/PilotDetailView.tsx`
   held only the staging pilot mark, which the issue keeps, so they are unchanged.
4. Migration snapshot: `Migration20261210070546_pilot_register` is unchanged; the table `pilot_register_usage_days` is
   removed from `migrations/.snapshot-open-mercato.json`. Otherwise the next public `yarn db:generate` would compare
   the snapshot with the entities and write a migration that drops the table the Enterprise module now owns. The
   snapshot is not a shipped migration and produces no SQL.
5. Tests: deleted TEST-US01…US04, TEST-US08 and `_fixtures/usage.ts`, the usage helpers and the `usage` key of the
   daily result in `_fixtures/pilot-register.ts`, the `/api/pilot_register/usage/clubs` inventory entry and their
   `shard-durations.json` rows. The staging pilot route stays public and lost its 403 test with TEST-US08, so TEST-PR02
   now also probes `POST …/pilots/{id}/staging-pilot`; its inventory entry names TEST-PR02 instead of TEST-US03.
6. Start-up smoke of the overlay check: ENT-TEST-03 (run by the CI job `enterprise-overlay` and the private overlay
   CI) already starts a second server of the overlay build and signs a club administrator in through
   `POST /api/auth/login`, and `yarn test:cli-smoke:vereino --no-build` runs `yarn start` until it serves; no new step
   needed. The public fixture's stub has no entity, so only the private overlay CI can show the duplicate table.
7. `BACKWARD_COMPATIBILITY.md` notes the moved route and page, the removed command, daily step and result key.
8. Not changed (out of scope, other module): the string `pilot_register.usage.record_day` in `club_core`'s
   `access-guards.test.ts` (a command id the interceptor never refuses; it needs no registered command).

## Commands and results

- `yarn verify`: first run failed at `format:check` ("2 unformatted": `data/entities.ts` import list,
  `staging-pilot.test.ts`); after `yarn format`, `yarn verify --from format:check`: "all 21 step(s) passed" (the
  first 6 steps passed in the first run).
- `yarn test:integration:vereino --filter TEST-PR02`: 1 passed (2.3m); `--filter TEST-PR05 --no-build`: 1 passed
  (2.1m); `--filter ISSUE-628 --no-build`: 1 passed (6.6m).
- Overlay shape (CI fixture copied to `packages/enterprise`, `node scripts/enterprise-overlay.mjs --ci`):
  `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn generate` 0 (`usage_statistics` in `enabled-module-ids.generated.ts`);
  `node scripts/enterprise-switch.mjs` "Every Enterprise module packages/app/src/modules.ts registers is in the
  package."; `yarn typecheck` 0; `yarn forbidden-packages:check --overlay` 0;
  `yarn test:integration:vereino --filter ENT-TEST-03` (overlay build, second server start, sign-in): 1 passed (2.4m).
  Public shape restored afterwards (`package.json`, `yarn.lock`, `packages/enterprise`, `packages/node_modules`, trust
  file; `yarn install --immutable`, `yarn generate`).
- `yarn guard`: 10 blocking `test-deleted` findings, all the test files the issue tells the run to remove (TEST-US01…US04,
  TEST-US08, `_fixtures/usage.ts`, the four `usage-*` unit tests of deleted lib files). Explained in the PR; only the
  owner adds `guard-approved`.

## Files changed

- `packages/app/src/modules.ts`
- `packages/app/src/modules/pilot_register/**` (see step 3, 4)
- `packages/app/.ai/qa/fixtures/enterprise-overlay/{README.md,package.json,src/index.ts,src/modules/usage_statistics/**}`
- `packages/app/.ai/qa/tests/pilot_register/TEST-PR02-operator-only.spec.ts`, deleted `TEST-US0{1,2,3,4,8}-*.spec.ts`
- `packages/app/.ai/qa/tests/_fixtures/{pilot-register.ts,isolation/inventory/pilot_register.json}`, deleted `usage.ts`
- `packages/app/.ai/qa/shard-durations.json`
- `BACKWARD_COMPATIBILITY.md`
- `.ai/specs/changelog/2026-12-09-vereino-operator-usage-statistics/2026-12-19-issue-1750-moved-to-enterprise.md`
- `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-19-issue-1750-usage-statistics-switch.md`
- `.ai/lessons/entity-moved-to-another-module-leaves-the-snapshot.md`
- this run log

## Open problems / next steps

- Merge only together with the matching private PR (operator usage module), as the issue says; the PR carries
  `risk-high` + `needs-qa` so the merge train holds it until the owner sets `qa`.
- The "With the Enterprise overlay" acceptance (generate, build, start, sign-in on the private `main`) can be shown
  only by the private overlay CI once its PR merges; this run has no access to the private package.
