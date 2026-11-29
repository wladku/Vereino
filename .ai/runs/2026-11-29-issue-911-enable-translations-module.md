# Run: enable the platform `translations` module so query_index stops logging entity_translations errors (#911)

- **Trigger:** cezar run `5a636d74` of `om-auto-fix-issue` for issue #911, after the owner decision of 2026-11-29 on
  the issue (option 1: enable `translations` in a separate PR; the module and its migration
  `Migration20260215120000` approved; a Vereino-owned copy of the table not approved).
- **Branch:** `feat/issue-911-enable-translations-module`. No spec: a platform module switch with an owner decision
  recorded on the issue (`direct`).
- **Earlier run:** `1176988a` (2026-11-28) diagnosed the read and stopped for the decision.

## Steps

1. Duplicate guard: no other queued or running run for #911. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the installed module (`@open-mercato/core@0.10.1` `dist/modules/translations`): no `requires`; ACL
   `translations.view|manage|manage_locales` (default `admin: translations.*`, `employee: view, manage`); routes
   `/api/translations/locales` (GET, PUT) and `/api/translations/{entityType}/{entityId}` (GET, PUT, DELETE); the
   settings page `/backend/config/translations`; the CrudForm header widget mounted only on spots of entities with
   registered translatable fields (platform catalog, customers, dictionaries, entities, resources), none of them a
   Vereino form; one migration (the table, 4 indexes, a catalog backfill skipped because `catalog` is off).
3. `src/modules.ts`: `{ id: 'translations', from: '@open-mercato/core' }` after `dictionaries`, with the approval.
4. `club_core/lib/club-offboarding.ts`: `entity_translations` has a `tenant_id` column, so `export-club` and
   `delete-club` would refuse to run (`uncoveredTables`); added it to `PLATFORM_CLUB_TABLES` as `translations`/`data`,
   keyed by tenant. Unit test asserts the entry.
5. `route-isolation:check` covers only Vereino modules (`vereino-modules.json`), so the platform routes need no
   inventory entries; no Vereino code calls them.
6. New integration test `ISSUE-911-query-index-translations` (`platform/`): creates a club, checks the table exists,
   runs `query_index reindex --force` for `people:person` and `auth:user` in the club's scope, checks the index rows,
   the command output and that `indexer_error_logs` has no `query_index:build-index-doc:translations` row
   instance-wide.

## Decisions

- No `translations.*` grant was added to Vereino club roles and no nav override hides the settings page: the owner asked
  to keep the admin routes unused, not removed; the platform's own default features apply.
- `entity_translations` is club `data` (exported and restored), not `derived`: translations are entered by people,
  not rebuilt from other rows.

## Commands and results

- `yarn generate`: all generators completed; `translations` appears in the generated registries.
- `npx jest src/modules/club_core/lib/__tests__/club-offboarding.test.ts`: 36 passed.
- `yarn test:integration:vereino --filter ISSUE-911`: 1 passed (1.2m). The whole run's server log has no
  `entity_translations` error.
- Negative check, module line commented out: the test failed (`Expected: "entity_translations"`, `Received: null`) and
  the server log had 6 `query_index:build-index-doc:translations` errors. Line restored and regenerated.
- `yarn test:integration:vereino --filter TEST-M07`: 2 passed (2.0m; the filter also matches communication's
  TEST-M07). `--filter TEST-M11`: 1 passed (1.2m). Both read the live table catalogue (`uncoveredTables`).
- `yarn verify`, first run: failed at `lint` with 5 errors in the new test (`no-confusing-void-expression`,
  `no-unsafe-member-access` on untyped `pg` rows). Fixed with typed `db.query<…>` calls and a braced callback.
- `yarn verify`, second run: all 24 steps passed.
- `yarn test:integration:vereino --filter ISSUE-911` after the lint fix: 1 passed (1.2m), 0 translations errors in
  the log.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The server log of the ISSUE-911 run still shows `QueryIndexScopeError` on `query_index.delete_one` for `auth:role`
  and `directory:organization` while the test club is cleaned up. Unrelated to `entity_translations`; not part of #911.
