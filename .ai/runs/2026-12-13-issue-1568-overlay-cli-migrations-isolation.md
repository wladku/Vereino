# Run: CLI migrations and isolation runner for modules of the overlaid Enterprise package (#1568)

- **Trigger:** cezar run `7be9563b-46f1-446f-98c0-e6829d02e455` (`om-auto-fix-issue`), issue #1568 (owner request
  2026-12-13, labels `enhancement`, `priority-high`, `risk-medium`).
- **Branch:** `feat/issue-1568-overlay-cli-migrations-isolation`.
- **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md` (DD-E11); changelog file
  `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-13-issue-1568-overlay-cli-migrations-isolation.md`.
- **Approval:** the issue (owner) asks for the change, the fixture stub entity with one migration and the upstream report
  draft; no app migration, no new dependency, no new module.

## Goal

A module from the overlaid `@vereino/enterprise` package (fixture: `enterprise_demo`) must be generated, migrated and
rolled back by the CLI like an app module, and the cross-club isolation runner (ISSUE-628) must pick up the package's
inventory and seed. Nothing may change with Enterprise off.

## Findings

- `@open-mercato/cli` 0.10.1 `lib/db/commands.js`: for a non-`@app` module outside the framework monorepo it imports
  `<pkg>/modules/<id>/data/entities` natively (decorators → `SyntaxError: Invalid or unexpected token`) and rewrites the
  migrations path to `<pkg>/dist/modules/<id>/migrations`. Its monorepo mode does the right thing (TypeScript loader,
  `src/modules/<id>/migrations`), but `isMonorepo()` is one flag for the whole repository.
- The CLI bootstrap (`mercato init` after migrating, every module command) imports the same entities natively from the
  generated registry: found when the first ENT-TEST-03 run failed with `Initialization failed: Cannot read properties of
  undefined (reading 'constructor')` / `Invalid or unexpected token` after the overlay module got an entity.
- The CLI has no `db rollback`.

## Decisions

- No `node_modules` patch. `vereino-cli-module-hooks.mjs` (already preloaded into every `yarn mercato` process, #1374)
  resolves the CLI's `lib/db/index.js` to `vereino-cli-db-overlay.mjs`, which runs each original command first for the
  other modules (resolver unchanged) and then for the modules of a source workspace package (real root outside every
  `node_modules`, with `src/modules/<id>`) with a resolver in monorepo mode pointing at `src/modules/<id>`. With no such
  module it calls the original once with the original resolver (Enterprise off: identical behaviour). Greenfield runs
  the original for the others (it drops every table) and then only migrates the package's modules: their migrations
  belong to the package and are never deleted or regenerated.
- The load hook also compiles a `.ts` file outside `node_modules` that has a decorator line with esbuild (legacy
  decorators, no define semantics, as the CLI's own TypeScript loader). Node can never load such a file itself, so no
  file that loads today changes.
- `db rollback --module <id> [--all]` (`yarn db:rollback`), dispatched by `mercato-cli.mjs`, covers app modules and
  source-package modules only (an installed package's migrations are not ours to revert).
- Isolation runner: `VEREINO_ISOLATION_MODULES_ROOT` names a package's `src/modules` (same value as
  `route-isolation:check --modules-root`); its `inventory/*.json` join the app's, its `seed-<key>.ts` (default export =
  seed, optional `check`) run after the app's seeds. The fixture seed is self-contained (structural type, no import of
  the app's fixtures). The runner's app boots with no licence key, so the fixture route is `off` (404); a seed of a
  licensed module needs a server started with a TEST-signed key naming the tenant (ENT-TEST-03 pattern) — not needed
  for the fixture, whose probes are all `exempt`.
- Fixture stub entity `enterprise_demo_markers` has no `tenant_id` (no club data, read by nothing), so it needs no
  club-tables entry. Its generated migration got a hand-written `down()` (the generator writes none for an initial
  migration) so rollback drops the table.

## Steps and evidence

1. Duplicate guard: only this run for 1568. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Overlay shape locally: `cp -R` fixture → `packages/enterprise`, `node scripts/enterprise-overlay.mjs` (lockfile check
   passed with the new `@mikro-orm/*` peers), throwaway PostgreSQL container (random port).
3. `yarn db:migrate` → every module, then `enterprise_demo: no pending migrations` (source mode, entities loaded).
4. `yarn db:generate` → only `enterprise_demo: generated Migration20261213201357_enterprise_demo.ts` (no app noise);
   copied with its snapshot into the fixture, added `down()`.
5. `yarn db:migrate` → `enterprise_demo: 1 migration applied`, table present; `yarn db:rollback --module enterprise_demo`
   → `rolled back Migration20261213201357_enterprise_demo`, table gone; again → `no applied migration to roll back`;
   `yarn db:migrate` → applied again; `yarn db:generate` → no new file. Errors: unknown module, installed-package module
   and missing `--module` each exit 1 with a message. Enterprise off: `yarn db:migrate` lists no `enterprise_demo`.
6. `yarn mercato configs restore-defaults` in the overlay shape failed with `Invalid or unexpected token` until the load
   hook compiled decorated `.ts`; then it passed.
7. Unit tests: `scripts/__tests__/vereino-cli-db-overlay.test.mjs` (new), `vereino-cli-module-hooks.test.mjs`
   (extended): 32 pass, 100 % lines/branches/functions for the three `vereino-cli-*` scripts.
8. Integration in the overlay shape: see the PR body for the ENT-TEST-03 and ISSUE-628 (`enterprise_demo`) results.

## Files changed

- `packages/app/scripts/vereino-cli-db-overlay.mjs` (new), `vereino-cli-module-hooks.mjs`, `mercato-cli.mjs`,
  `scripts/__tests__/vereino-cli-db-overlay.test.mjs` (new), `vereino-cli-module-hooks.test.mjs`.
- `package.json`, `packages/app/package.json`: `db:rollback`.
- `packages/app/.ai/qa/tests/_fixtures/isolation/probe.ts`, `seeds.ts`, `foundation/ISSUE-628-cross-club-isolation.spec.ts`.
- Fixture `packages/app/.ai/qa/fixtures/enterprise-overlay/`: `package.json` (`@mikro-orm/*` peers with the app's
  ranges), `README.md`, `src/modules/enterprise_demo/data/entities.ts`, `migrations/`, isolation `seed-enterprise_demo.ts`.
- `.github/workflows/ci.yml` (job `enterprise-overlay`: PostgreSQL service, CLI migration step, ISSUE-628 step).
- `.ai/specs/2026-11-23-vereino-enterprise-package.md` (*Data Models*), its changelog file, `.ai/upstream/2026-12-13-cli-db-source-workspace-packages.md`.

## Open problems / next steps

- The owner publishes the upstream report; the wrapper and the decorated-`.ts` load hook go away when the CLI decides
  "source or compiled" per package.
- Licensed probes for a real Enterprise module need the runner (or a second server) booted with a TEST key naming the
  test tenant; follow-up when the first real module has club data.
