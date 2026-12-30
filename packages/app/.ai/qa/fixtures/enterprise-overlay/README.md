# `@vereino/enterprise` — public CI fixture

A minimal stand-in, licensed like the core (FSL-1.1-ALv2), for the private Vereino Enterprise package (enterprise package spec
`.ai/specs/2026-11-23-vereino-enterprise-package.md`, DD-E11). The CI job `enterprise-overlay` copies this folder to
`packages/enterprise` and runs `node scripts/enterprise-overlay.mjs --ci`, so public CI proves the overlay build without
access to the private repository. The private repository starts as a copy of this folder (phase 2).

- One module, `enterprise_demo`: `GET /api/enterprise_demo/state` answers the licence state of the caller's tenant
  (404 when `off`), `POST` is the demo write (409 when `read_only`), and `/backend/enterprise-demo` shows the state.
- A schema-only stub entity `enterprise_demo_markers` (`data/entities.ts`, no tenant, read by nothing) and its migration
  (`migrations/`), so the CI job proves `yarn db:migrate`, `yarn db:generate` (nothing new) and
  `yarn db:rollback --module enterprise_demo` for a module of this package (#1568). Regenerate both in the overlay shape
  with `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn db:generate` against a throwaway database, then copy them back here.
- Isolation fixtures under `.ai/qa/tests/_fixtures/isolation/`: `inventory/enterprise_demo.json` (read by
  `route-isolation:check --modules-root`) and `seed-enterprise_demo.ts` (loaded by ISSUE-628 with
  `VEREINO_ISOLATION_MODULES_ROOT=../enterprise/src/modules`; default export = the module seed, optional `check`).
- A stub integration spec `.ai/qa/tests/enterprise_demo/ENT-TEST-06-package-spec.spec.ts` (#2121): the overlay copies
  each module's `.ai/qa/tests/<module id>/` into the app's QA tests, so the app's discovery runs the package's specs
  (`yarn test:integration:vereino --filter <module id>`), and their relative imports of the app's shared helpers
  (`../_fixtures/…`) resolve from there.
- Stub modules `equipment` and `grant_settlement` (#1567), `skills` (#1598), `pilot_register` (#1601),
  `staff_checks` (#1600), `host_venue` (#1700), `usage_statistics` (#1750), `operator_crm` (#1822), `municipality_view` (#1892) and `venue_partner` (#2123): `index.ts` with `metadata` and empty catalogs only, so the overlay build resolves the ids
  `src/modules.ts` registers for the private package's real modules. In an overlay build `pilot_register` comes from
  this package instead of the public module.
- No third-party dependency of its own: every import is a `peerDependency` with exactly the app's range, so the overlay
  install resolves nothing the public lockfile does not already lock (DD-E02). The overlay links `packages/node_modules`
  to the app's, so the imports resolve to the app's single copies of React, zod and `@open-mercato/*`.
- `exports` maps `./modules/*` to `.ts`/`.tsx` sources (and `./modules/*.json` to the catalogs), because the platform
  generator imports `@vereino/enterprise/modules/<id>/<file>` without an extension.
- The folder is excluded from the app's `tsconfig.json` and Jest; it is compiled only in the overlay shape.
