---
title: "An overlaid package module's entities reach plain Node only through the CLI hooks"
modules: ["platform", "foundation"]
areas: ["architecture", "testing"]
topics: ["enterprise-overlay", "cli", "migrations", "decorators", "path-alias"]
---

# An overlaid package module's entities reach plain Node only through the CLI hooks

**Context**: #1568. The overlay fixture's `enterprise_demo` got its first entity. `yarn db:migrate` failed with
`SyntaxError: Invalid or unexpected token`, and after the db commands were fixed `mercato init` (ENT-TEST-03 set-up)
still failed at "Bootstrapping application" with the same error.

**Problem**: Outside the framework monorepo the platform CLI treats every non-`@app` module as compiled: it imports
`<package>/modules/<id>/data/entities` natively (Node cannot parse decorators) and looks for migrations under
`dist/modules/<id>/migrations`. Two separate paths load the entities: the `db` commands and the CLI bootstrap (the
generated registry). Fixing one leaves the other failing, and nothing but an overlay-shape run shows it.

**Rule**: A module from an overlaid source package (`packages/enterprise`) runs its CLI work through
`packages/app/scripts/vereino-cli-db-overlay.mjs` (db commands in source mode, `yarn db:rollback`) and the load hook of
`vereino-cli-module-hooks.mjs` (decorated `.ts` outside `node_modules` compiled with esbuild). After adding or changing
an entity in such a package, prove both paths in the overlay shape: `yarn db:migrate` and `yarn db:generate` against a
throwaway database, and a bootstrapping command (`yarn mercato configs restore-defaults`, or ENT-TEST-03).

**Follow-up (#1629)**: the same native import ignores the app's tsconfig `paths`. An overlaid file that imports
`@/modules/foundation` (the documented way) stopped `init`, `auth sync-role-acls` and `server start` with
`Cannot find package '@/modules'`; resolving `@/` alone was not enough, because the foundation files it reaches import
`./x` without an extension and use parameter properties, which Node's type stripping refuses. The hooks therefore also
complete extensionless relative paths and compile every `.ts` file of `packages/enterprise/` and `packages/app/src/`
with esbuild. A CLI-loaded fixture file (`enterprise_demo/setup.ts`) imports `@/modules/foundation`, and
`yarn test:cli-smoke:vereino` (`init`, `auth sync-role-acls`, `server start` until it serves) proves it in the
`enterprise-overlay` job; a route file is not enough, because only Next loads routes.

**Applies to**: `packages/app/.ai/qa/fixtures/enterprise-overlay/`, the private `@vereino/enterprise` package, CI job
`enterprise-overlay`, `packages/app/scripts/vereino-cli-*.mjs`.
