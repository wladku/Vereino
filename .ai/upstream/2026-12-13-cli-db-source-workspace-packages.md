# Upstream report draft: `mercato db` treats a source workspace package as a compiled one outside the framework monorepo

**Status:** filed on 2026-12-18 as https://github.com/open-mercato/open-mercato/issues/13076 (the owner approved the filing).
**Installed version:** `@open-mercato/cli` 0.10.1.

## Summary

An app that is not the framework monorepo (a standalone app, or an app inside its own Yarn workspace) can register a
module from a workspace package that ships TypeScript sources only (`{ id: 'x', from: '@acme/pkg' }`, package in
`packages/pkg` with `src/modules/x`, no `dist`). `yarn mercato generate` and `next build` handle it, but the `db`
commands and the CLI bootstrap do not:

1. `lib/db/commands.js` → `loadModuleEntities`: for a non-`@app` module with `resolver.isMonorepo() === false` it loads
   `<pkg>/modules/x/data/entities` with a native `import()`. Node cannot parse the decorators
   (`SyntaxError: Invalid or unexpected token`), so `db generate` and `db migrate` fail for the whole instance.
2. `lib/db/commands.js` → `getMigrationsPath`: with `isMonorepo() === false` it rewrites `/src/modules/` to
   `/dist/modules/`, so `db generate` writes the migrations into `<pkg>/dist/modules/x/migrations` and `db migrate`
   looks for them there, not next to the sources.
3. The CLI bootstrap (`bootstrapFromAppRoot`, every `mercato <module> <command>` and `mercato init`) imports the same
   entities natively from the generated registry, with the same `SyntaxError`.
4. There is no `db rollback` (the migrator's `down`) for one module.
5. (#1629) The same native import of a source package's modules ignores the app's tsconfig `paths` and TypeScript's
   extensionless paths: a module file that imports an app helper as `@/modules/<id>` (what `next build` resolves through
   `tsconfig.json` `paths`) stops every bootstrapping command (`mercato init`, `auth sync-role-acls`,
   `configs restore-defaults`, `server start`) with `Cannot find package '@/modules'`; the app files it reaches then
   fail on `./x` imports without an extension and on TypeScript that Node's type stripping refuses (parameter
   properties, type-only named imports).

## Reproduction

1. A standalone app with a workspace package `@acme/pkg` (`exports: { "./modules/*": "./src/modules/*.ts" }`) holding a
   module `x` with one decorated entity in `src/modules/x/data/entities.ts`.
2. `src/modules.ts`: `enabledModules.push({ id: 'x', from: '@acme/pkg' })`.
3. `yarn mercato db generate` → `SyntaxError: Invalid or unexpected token`.

## Proposal

- Decide "source or compiled" per package, not per repository: a package whose resolved root lies outside every
  `node_modules` and has `src/modules/<id>` (and no `dist/modules/<id>`) is a source package. For it, load
  entities/encryption maps with the CLI's TypeScript loader (`importWithTypeScriptFile`) and keep migrations in
  `src/modules/<id>/migrations`, exactly as monorepo mode does.
- Let the bootstrap's registry loader compile decorated TypeScript of such packages (or bundle them like `@app` code).
- Add `mercato db rollback --module <id> [--all]` around `migrator.down`.
- Resolve a source package's imports like the app's TypeScript (tsconfig `paths`, extensionless and folder-index
  paths), for example by bundling its module files with the app's tsconfig as the `@app` registry entries are.

## Vereino's workaround (until upstream lands)

`packages/app/scripts/vereino-cli-db-overlay.mjs` (wraps the db commands: the modules of a source package run in
monorepo mode after the others; adds `db rollback`), installed by the resolve and load hooks of
`packages/app/scripts/vereino-cli-module-hooks.mjs` (the load hook compiles a decorated `.ts` file outside
`node_modules` with esbuild). Since #1629 the hooks also resolve `@/` (as the app's tsconfig paths) and complete
extensionless relative paths for files of `packages/enterprise/` and the `packages/app/src/` files they import, and
compile every such `.ts` file with esbuild. All of it goes away when the CLI handles source packages itself.
