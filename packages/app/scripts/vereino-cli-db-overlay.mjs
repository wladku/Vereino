// The `db` commands of `yarn mercato` for modules of an overlaid source package (#1568; enterprise package spec DD-E11).
//
// The platform CLI (`@open-mercato/cli` 0.10, `lib/db/commands.js`) treats every module whose `from` is not `@app` as
// an installed, compiled package whenever the app is not the framework monorepo, which Vereino is not:
//   - it loads the module's `data/entities.ts` with a native `import()` of `<package>/modules/<id>/data/entities`, and
//     Node cannot parse the decorators (`SyntaxError: Invalid or unexpected token`);
//   - it reads and writes the migrations under `<package>/dist/modules/<id>/migrations`.
// A package overlaid into `packages/<name>` (today `@vereino/enterprise`, `scripts/enterprise-overlay.mjs`) is a source
// workspace: TypeScript under `src/modules/<id>`, no `dist`. The CLI's monorepo mode already handles exactly that
// (it compiles the entities with its TypeScript loader and keeps the migrations in `src/modules/<id>/migrations`), so
// this wrapper runs the original commands twice: once for every other module with the resolver unchanged, then for the
// modules of a source workspace package with a resolver that answers "monorepo" and points at `src/modules/<id>`.
// With no such module enabled (Enterprise off) it calls the original command with the original resolver: no change.
//
// `vereino-cli-module-hooks.mjs` puts this file in place of the CLI's `lib/db/index.js` for every `yarn mercato`
// process (`db generate`, `db migrate`, `db greenfield`, and `init`, which migrates); the hook records the original
// URL in `globalThis[ORIGINAL_DB_INDEX]`. `mercato-cli.mjs` adds `db rollback --module <id> [--all]` (no platform
// equivalent): it reverts the last applied migration of one app module or source-package module (every one with
// `--all`). Upstream report: `.ai/upstream/2026-12-13-cli-db-source-workspace-packages.md`.
import fs from 'node:fs'
import path from 'node:path'

export const ORIGINAL_DB_INDEX = Symbol.for('vereino.cliDbOverlay.originalIndexUrl')

/** The default importer of packages, resolved from this app. */
export const importPackage = (specifier) => import(specifier)

const ROLLBACK_USAGE = 'Usage: mercato db rollback --module <id> [--all]'

/**
 * The `src/modules/<id>` directory of a module whose package is a source workspace (its real root lies outside every
 * `node_modules` and holds `src/modules/<id>`), else null. App modules (`@app`) and installed packages give null.
 */
export function sourceModuleBase(entry, resolver, fsImpl = fs) {
  if (!entry.from || entry.from === '@app') return null
  const root = resolver.getPackageRoot(entry.from)
  if (!root || !fsImpl.existsSync(root)) return null
  const realRoot = fsImpl.realpathSync(root)
  if (realRoot.split(/[\\/]/).includes('node_modules')) return null
  const base = path.join(realRoot, 'src', 'modules', entry.id)
  return fsImpl.existsSync(base) ? base : null
}

/** The enabled modules split into those the CLI handles itself and those of a source workspace package. */
export function splitModules(resolver, fsImpl = fs) {
  const platform = []
  const sources = []
  for (const entry of resolver.loadEnabledModules()) {
    const base = sourceModuleBase(entry, resolver, fsImpl)
    if (base) sources.push({ entry, base })
    else platform.push(entry)
  }
  return { platform, sources }
}

/** The resolver limited to the given modules, otherwise unchanged. */
export function limitedResolver(resolver, modules) {
  return { ...resolver, loadEnabledModules: () => modules }
}

/** The resolver for source-package modules: monorepo mode, each module's package base at its `src/modules/<id>`. */
export function sourceResolver(resolver, sources) {
  const bases = new Map(sources.map(({ entry, base }) => [entry.id, base]))
  return {
    ...resolver,
    isMonorepo: () => true,
    loadEnabledModules: () => sources.map(({ entry }) => entry),
    getModulePaths: (entry) => {
      const paths = resolver.getModulePaths(entry)
      return bases.has(entry.id) ? { ...paths, pkgBase: bases.get(entry.id) } : paths
    },
  }
}

/** Imports the CLI's original `lib/db/index.js`, whose URL the resolve hook recorded. */
export async function loadOriginalDbIndex(state = globalThis, importModule = importPackage) {
  const url = state[ORIGINAL_DB_INDEX]
  if (!url) throw new Error('[vereino] the CLI db commands were not loaded through vereino-cli-module-hooks.mjs')
  return importModule(url)
}

/**
 * The wrapped `dbGenerate`, `dbMigrate` and `dbGreenfield`. Greenfield runs the original for every other module (it
 * drops every table), then only migrates the source-package modules: their migrations belong to the package and are
 * never deleted or regenerated here.
 */
export function createDbCommands({ loadOriginal = loadOriginalDbIndex, fsImpl = fs } = {}) {
  async function twice(name, resolver, options, sourceName = name) {
    const original = await loadOriginal()
    const { platform, sources } = splitModules(resolver, fsImpl)
    if (sources.length === 0) return original[name](resolver, options)
    await original[name](limitedResolver(resolver, platform), options)
    return original[sourceName](sourceResolver(resolver, sources), options)
  }
  return {
    dbGenerate: (resolver, options) => twice('dbGenerate', resolver, options),
    dbMigrate: (resolver, options) => twice('dbMigrate', resolver, options),
    dbGreenfield: (resolver, options) => twice('dbGreenfield', resolver, options, 'dbMigrate'),
  }
}

const commands = createDbCommands()
export const dbGenerate = commands.dbGenerate
export const dbMigrate = commands.dbMigrate
export const dbGreenfield = commands.dbGreenfield

export function parseRollbackArgs(args) {
  const options = { module: null, all: false }
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--all') options.all = true
    else if (argument === '--module' && args[index + 1]) options.module = args[(index += 1)]
    else throw new Error(ROLLBACK_USAGE)
  }
  if (!options.module) throw new Error(ROLLBACK_USAGE)
  return options
}

/** The migrations directory `db rollback` may revert: an app module's or a source-package module's, else an error. */
export function rollbackMigrationsPath(entry, resolver, fsImpl = fs) {
  if (entry.from === '@app') return path.join(resolver.getModulePaths(entry).appBase, 'migrations')
  const base = sourceModuleBase(entry, resolver, fsImpl)
  if (base) return path.join(base, 'migrations')
  throw new Error(
    `${entry.id}: db rollback covers app modules and modules of a source workspace package, not ${entry.from}`,
  )
}

/** The MikroORM options of `db migrate` (`lib/db/commands.js`) for one module's migrations directory and table. */
export function migratorConfig({
  moduleId,
  migrationsPath,
  clientUrl,
  ssl,
  PostgreSqlDriver,
  ReflectMetadataProvider,
}) {
  const tableName = `mikro_orm_migrations_${moduleId.replace(/[^a-z0-9_]/gi, '_')}`
  return {
    driver: PostgreSqlDriver,
    clientUrl,
    metadataProvider: ReflectMetadataProvider,
    entities: [],
    discovery: { warnWhenNoEntities: false },
    migrations: { path: migrationsPath, glob: '!(*.d).{ts,js}', tableName, snapshot: false, dropTables: false },
    pool: { min: 1, max: 3, idleTimeoutMillis: 30_000 },
    driverOptions: ssl ? { ssl } : undefined,
  }
}

/** Opens a MikroORM instance on DATABASE_URL with the packages the CLI uses. */
export async function openMigrator({ moduleId, migrationsPath, env = process.env, importModule = importPackage }) {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
  const [{ MikroORM }, { PostgreSqlDriver }, { ReflectMetadataProvider }, { getSslConfig }] = await Promise.all([
    importModule('@mikro-orm/core'),
    importModule('@mikro-orm/postgresql'),
    importModule('@mikro-orm/decorators/legacy'),
    importModule('@open-mercato/shared/lib/db/ssl'),
  ])
  const config = migratorConfig({
    moduleId,
    migrationsPath,
    clientUrl: env.DATABASE_URL,
    ssl: getSslConfig(),
    PostgreSqlDriver,
    ReflectMetadataProvider,
  })
  return MikroORM.init(config)
}

/**
 * Reverts the last applied migration of one module (every applied one with `all`) and returns the reverted names, the
 * latest first. Throws when the module is not enabled or is not one `db rollback` covers.
 */
export async function dbRollback(
  resolver,
  { module, all },
  { fsImpl = fs, open = openMigrator, log = console.log } = {},
) {
  const entry = resolver.loadEnabledModules().find((candidate) => candidate.id === module)
  if (!entry) throw new Error(`${module}: no such module in src/modules.ts`)
  const migrationsPath = rollbackMigrationsPath(entry, resolver, fsImpl)
  const orm = await open({ moduleId: entry.id, migrationsPath })
  try {
    const executed = (await orm.migrator.getExecuted()).map((migration) => migration.name)
    if (executed.length === 0) {
      log(`${entry.id}: no applied migration to roll back`)
      return []
    }
    const reverted = all ? [...executed].reverse() : [executed[executed.length - 1]]
    await orm.migrator.down(all ? { to: 0 } : undefined)
    for (const name of reverted) log(`${entry.id}: rolled back ${name}`)
    return reverted
  } finally {
    await orm.close(true)
  }
}

/** `mercato db rollback …`: loads the app's `.env` and resolver the way the CLI does; returns the exit code. */
export async function runDbRollbackCli({
  args,
  importModule = importPackage,
  rollback = dbRollback,
  logError = console.error,
}) {
  try {
    const options = parseRollbackArgs(args)
    const { loadAppEnv } = await importModule('@open-mercato/cli/lib/load-env')
    await loadAppEnv()
    const { createResolver } = await importModule('@open-mercato/cli/lib/resolver')
    await rollback(createResolver(), options)
    return 0
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error))
    return 1
  }
}
