# Run: issue #2129 — integration runs with tenant ids known before the app starts

- **Trigger:** cezar `vereino-issue` run `6cd28edc-2c9d-49d0-af8e-d2aa75e18981`, skill `om-auto-fix-issue`.
- **Issue:** #2129 (owner decision of 2026-12-30), enhancement, risk-low. No spec (test tooling only; `direct` route).
- **Branch:** `feat/issue-2129-fixed-tenant-ids-for-integration-runs`.

## Goal

`scripts/vereino-ephemeral.mjs test|start` takes `VEREINO_OPERATOR_TENANT_ID` / `VEREINO_OPERATOR_ORGANIZATION_ID` from
the environment when set (random otherwise), and the cross-club isolation guard (ISSUE-628) takes a fixed tenant id for
its first club from a new variable, so an overlaid package can prepare configuration naming those ids.

## Steps and decisions

1. Duplicate guard: no other queued/running run for 2129. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Runner (`packages/app/scripts/vereino-ephemeral.mjs`): `fixedIdFrom`, `fixedIdsFromEnv`, `FIXED_ID_VARIABLES`.
   `runEphemeral` reads them first, before PostgreSQL, Vault or the build start, so an invalid id costs nothing; the
   environment is a dependency (`deps.env`) so the unit tests do not read the developer's shell.
   - New variable name `VEREINO_IT_ISOLATION_TENANT_ID` (the `VEREINO_IT_` prefix of the other runner-only variables).
   - An isolation tenant equal to the operator tenant is refused too: a club in the operator tenant would break the
     pilot register's checks and the guard alike.
   - Values are trimmed and lower-cased, as `pilot_register/lib/operator-scope.ts` reads the operator ids.
3. Fixture: the platform's `POST /api/directory/tenants` always draws its own id (`directory.tenants.create` calls
   `randomUUID()`; the schema has no `id`), and no platform CLI takes one. So `createIsolatedTenant` (`_fixtures/tenant.ts`)
   with `tenantId` writes the `tenants` row directly (`withClient`, as `action-log-rows.ts` already does) and creates the
   tenant's data-encryption key through the platform KMS when missing, as `training library-init` does; the encryption
   maps come from the `entities seed-encryption` step `createClub` already runs. A soft-deleted row of an earlier attempt
   (a Playwright retry in the same database) is revived, keeping its key. Alternative rejected: an app CLI taking a
   tenant id — the issue asks that no application code reads the new variable, and it would be a new contract.
4. `createClub` passes the option on; `createFirstClub` (`_fixtures/isolation/seed.ts`) reads the variable through
   `firstClubTenantId`. Club B is a second organization of the same tenant, so it shares the fixed id.
5. Documented next to the runner (its header), in `packages/app/.env.example` and in `BACKWARD_COMPATIBILITY.md`
   (additive variable).

## Files changed

- `packages/app/scripts/vereino-ephemeral.mjs`, `packages/app/scripts/__tests__/vereino-ephemeral.test.mjs`
- `packages/app/.ai/qa/tests/_fixtures/tenant.ts`, `_fixtures/club.ts`, `_fixtures/isolation/seed.ts`
- `packages/app/.env.example`, `BACKWARD_COMPATIBILITY.md`, this log

## Commands and results

- `node --test --experimental-test-module-mocks --experimental-test-coverage --test-coverage-include=scripts/vereino-ephemeral.mjs scripts/__tests__/vereino-ephemeral.test.mjs`
  → 49 tests, 49 pass; `vereino-ephemeral.mjs` 100 % lines, branches, functions.
- `VEREINO_OPERATOR_TENANT_ID=not-a-uuid node scripts/vereino-ephemeral.mjs test --no-build` →
  `VEREINO_OPERATOR_TENANT_ID must be a UUID (got "not-a-uuid"); leave it unset for a random id`, exit 1, no container started.
- `VEREINO_IT_ISOLATION_TENANT_ID=3c4d5e6f-… VEREINO_OPERATOR_TENANT_ID=4d5e6f7a-… VEREINO_OPERATOR_ORGANIZATION_ID=5e6f7a8b-… yarn test:integration:vereino --filter ISSUE-628`
  → `1 passed (19.4m)`, exit 0; the app log shows the KMS storing the DEK for `3c4d5e6f-7a8b-4c3d-8e4f-5a6b7c8d9e0f` and
  the seed running under that tenant. The run without the variables is the unchanged path CI runs on this PR.
- `yarn verify` → first run failed at `format:check` (`packages/app/scripts/__tests__/vereino-ephemeral.test.mjs is not
  formatted`); after `prettier --write`, `yarn verify --from format:check` → `all 21 step(s) passed`. The steps before it
  (generate, typecheck, typecheck:qa, lint, secrets) passed in the first run; lint printed two warnings in untouched files
  (`packages/core/src/club-url.ts`, `packages/ui/src/member/error-summary-model.ts`).
- `yarn guard` → no blocking findings.
- Final full `yarn verify` → `all 28 step(s) passed`.

## Open problems / next steps

- None for this issue. No lesson: nothing went wrong that a future agent would repeat.
