# Run — #1754 entity-tables:check: fail when two entities map to the same table

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`, 2026-12-19T15:03Z); skill `om-auto-fix-issue` with the repo-local override.
- **Issue / spec:** #1754 (owner-filed chore; no spec: an isolated gate check, `direct` route). Context: #1750.
- **Branch:** `chore/issue-1754-entity-tables-check-duplicate-table` (cezar worktree).
- **Goal:** a fast `yarn verify` step that fails when two entity classes of the enabled modules map to the same table, which MikroORM otherwise refuses only at start-up.

## Steps

1. Duplicate guard: no other queued or running run for #1754. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Ran `yarn generate` and read `.mercato/generated/entities.generated.ts` and the platform generator (`@open-mercato/cli` `module-entities.ts`): the registry imports exactly one entity file per enabled module, the app override (`src/modules/<id>/data/entities.ts`) replacing the package file, so it is the right input. Read MikroORM 7.2.5 `MetadataValidator.validateDiscovered` for the exact duplicate rule (skips abstract, embeddable, non-root and `schema: '*'`; key = schema + table name).
3. Wrote `packages/app/scripts/check-entity-tables.mjs`: parses the registry, resolves each specifier to its TypeScript source (relative, `@/`, or a package's `src/`), parses it with the TypeScript compiler API (already a dependency), takes every exported class decorated with a `@mikro-orm/*` `Entity` (named, aliased or namespace import; local export lists and re-exports followed), reads `tableName`/`collection`/`schema` literals or MikroORM's `UnderscoreNamingStrategy` default, skips `abstract`, `discriminatorValue` and `schema: '*'`, and fails on any table defined twice with `module → file → class`. A non-literal option or an unresolvable file fails closed. `--overlay` also requires an entity file of the overlaid Enterprise package in the registry.
4. Unit tests `packages/app/scripts/__tests__/check-entity-tables.test.mjs` (16 tests; the #1750 shape, an app override that replaces the package entity, default-name collisions, overlay).
5. Wiring: `entity-tables:check` scripts (root delegates to `@vereino/app`), a `scripts/verify.mjs` step after `typecheck` with `overlayArgs: ['--overlay']`, `verify.test.mjs`, and `yarn entity-tables:check --overlay` in the CI job `enterprise-overlay` after `forbidden-packages:check --overlay`.
6. Docs: `CODE_REVIEW.md` gate list (was stale at 23 steps; now the 29 of `yarn verify --list`), `BACKWARD_COMPATIBILITY.md` (additive step and CLI), lesson `duplicate-entity-tables-fail-only-at-orm-start`, upstream draft `.ai/upstream/2026-12-19-generator-duplicate-entity-table-names.md`.

## Decisions

- Static parse instead of importing the entities: no database, no module graph, no decorator runtime; 0.24 s for 181 entities. The issue asks for MikroORM's naming strategy, so the default name comes from `@mikro-orm/core` `UnderscoreNamingStrategy` (the project configures no other).
- Step placed after `typecheck` (the issue's scope bullet), so a type error is reported first.
- Inheritance children are recognised by `discriminatorValue` (they share the root's table); no entity uses inheritance today.
- Upstream: the generator warns on duplicate class names (#5448) but not table names, checked on upstream `main` `48868b828`; drafted an issue (status `draft`, owner approves filing).

## Commands and results

- `yarn generate` — ok. `node scripts/check-entity-tables.mjs` — `181 entities checked, every table name is unique`; a grep count of `@Entity` in the 34 registered files also gives 181.
- `node --test --experimental-test-coverage --test-coverage-include=scripts/check-entity-tables.mjs scripts/__tests__/check-entity-tables.test.mjs` — 16/16 pass, 100 % lines, branches, functions (first run: 99.37 % branches / 96.30 % functions — the `for (;;)` walk-up and an untested error mapping; rewrote the walk-up as recursion and added a test).
- Overlay proof (as the `enterprise-overlay` CI job): copied the fixture to `packages/enterprise`, `node scripts/enterprise-overlay.mjs --ci`, `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn generate`, `yarn entity-tables:check --overlay` — `210 entities checked … (overlay: 1 entity file(s) of the Enterprise package)`. With the fixture's table renamed to `people_persons`: exit 1, `table people_persons is defined 2 times (MikroORM refuses to start): people → src/modules/people/data/entities.ts → Person / enterprise_demo → node_modules/…/enterprise_demo/data/entities.ts → EnterpriseDemoMarker`. Reverted (`git checkout` of the manifest and lockfile, removed the copy, the `packages/node_modules` link and the trust file, `yarn install`, `yarn generate`).
- `yarn lessons:check` — valid.
- `yarn verify` and `yarn guard`: see *Results*.

## Results

- `yarn verify` — first run failed at `format:check`: `packages/app/scripts/__tests__/check-entity-tables.test.mjs is not formatted (run yarn format)`; ran `yarn format`, `yarn verify --from format:check` — all 21 remaining steps passed (`entity-tables:check` had passed in 1 s: 181 entities; `test:scripts` reports `check-entity-tables.mjs` at 100 / 100 / 100).
- `yarn guard` — no blocking findings; warnings: `ci.yml` and `scripts/verify.mjs` are agent rule files (expected: the new step and the overlay CI line).
- No integration test: the change adds no route, command, page or `.ai/qa/tests` spec.

## Open problems / next steps

- The owner decides whether to file the upstream draft.
