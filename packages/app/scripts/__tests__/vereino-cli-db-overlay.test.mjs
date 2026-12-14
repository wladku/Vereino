// Unit tests for the db commands of modules from an overlaid source package (#1568).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  ORIGINAL_DB_INDEX,
  importPackage,
  createDbCommands,
  dbGenerate,
  dbGreenfield,
  dbMigrate,
  dbRollback,
  limitedResolver,
  loadOriginalDbIndex,
  migratorConfig,
  openMigrator,
  parseRollbackArgs,
  rollbackMigrationsPath,
  runDbRollbackCli,
  sourceModuleBase,
  sourceResolver,
  splitModules,
} from '../vereino-cli-db-overlay.mjs'

/** A repository with an app, an installed package under node_modules and a source workspace package. */
function makeRepo() {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'cli-db-overlay-'))
  const app = path.join(root, 'packages', 'app')
  const enterprise = path.join(root, 'packages', 'overlay')
  const installed = path.join(app, 'node_modules', '@open-mercato', 'core')
  fs.mkdirSync(path.join(enterprise, 'src', 'modules', 'enterprise_demo'), { recursive: true })
  fs.mkdirSync(path.join(installed, 'dist', 'modules', 'auth'), { recursive: true })
  fs.mkdirSync(path.join(installed, 'src', 'modules', 'auth'), { recursive: true })
  fs.mkdirSync(path.join(app, 'node_modules', '@acme'), { recursive: true })
  fs.symlinkSync(enterprise, path.join(app, 'node_modules', '@acme', 'overlay'), 'dir')
  return { root, app, enterprise, installed, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) }
}

const MODULES = [
  { id: 'auth', from: '@open-mercato/core' },
  { id: 'people', from: '@app' },
  { id: 'enterprise_demo', from: '@acme/overlay' },
  { id: 'missing', from: '@acme/overlay' },
  { id: 'ghost', from: '@nowhere/pkg' },
  { id: 'bare' },
]

function makeResolver(repo, modules = MODULES) {
  const roots = {
    '@open-mercato/core': repo.installed,
    '@acme/overlay': path.join(repo.app, 'node_modules', '@acme', 'overlay'),
    '@nowhere/pkg': path.join(repo.root, 'gone'),
  }
  return {
    isMonorepo: () => false,
    getAppDir: () => repo.app,
    loadEnabledModules: () => modules,
    getPackageRoot: (from) => roots[from] ?? null,
    getModulePaths: (entry) => ({
      appBase: path.join(repo.app, 'src', 'modules', entry.id),
      pkgBase: path.join(roots[entry.from] ?? repo.root, 'dist', 'modules', entry.id),
    }),
  }
}

test('only a module of a source workspace package has a source base', () => {
  const repo = makeRepo()
  try {
    const resolver = makeResolver(repo)
    const base = (id) =>
      sourceModuleBase(
        MODULES.find((entry) => entry.id === id),
        resolver,
      )
    assert.equal(
      base('enterprise_demo'),
      path.join(fs.realpathSync(repo.enterprise), 'src', 'modules', 'enterprise_demo'),
    )
    assert.equal(base('auth'), null, 'an installed package under node_modules')
    assert.equal(base('people'), null, 'an app module')
    assert.equal(base('bare'), null, 'no from')
    assert.equal(base('missing'), null, 'the package has no src/modules/<id>')
    assert.equal(base('ghost'), null, 'the package root does not exist')
    assert.equal(sourceModuleBase({ id: 'x', from: '@unknown/pkg' }, resolver), null, 'no package root')
  } finally {
    repo.cleanup()
  }
})

test('the modules split into platform and source-package modules; the resolvers follow', () => {
  const repo = makeRepo()
  try {
    const resolver = makeResolver(repo)
    const { platform, sources } = splitModules(resolver)
    assert.deepEqual(
      platform.map((entry) => entry.id),
      ['auth', 'people', 'missing', 'ghost', 'bare'],
    )
    assert.deepEqual(
      sources.map(({ entry }) => entry.id),
      ['enterprise_demo'],
    )
    const limited = limitedResolver(resolver, platform)
    assert.equal(limited.loadEnabledModules(), platform)
    assert.equal(limited.getAppDir(), repo.app)
    const source = sourceResolver(resolver, sources)
    assert.equal(source.isMonorepo(), true)
    assert.deepEqual(source.loadEnabledModules(), [MODULES[2]])
    assert.deepEqual(source.getModulePaths(MODULES[2]), {
      appBase: path.join(repo.app, 'src', 'modules', 'enterprise_demo'),
      pkgBase: sources[0].base,
    })
    assert.deepEqual(source.getModulePaths(MODULES[0]), resolver.getModulePaths(MODULES[0]))
  } finally {
    repo.cleanup()
  }
})

test('the original db index is imported from the URL the hook recorded', async () => {
  await assert.rejects(loadOriginalDbIndex({}), /not loaded through vereino-cli-module-hooks/)
  const imported = []
  const original = await loadOriginalDbIndex({ [ORIGINAL_DB_INDEX]: 'file:///cli/db/index.js' }, async (url) => {
    imported.push(url)
    return { url }
  })
  assert.deepEqual(original, { url: 'file:///cli/db/index.js' })
  assert.deepEqual(imported, ['file:///cli/db/index.js'])
  const real = await loadOriginalDbIndex({ [ORIGINAL_DB_INDEX]: 'node:path' })
  assert.equal(typeof real.join, 'function')
})

function recordingOriginal() {
  const calls = []
  const command = (name) => async (resolver, options) => {
    calls.push({
      name,
      ids: resolver.loadEnabledModules().map((entry) => entry.id),
      monorepo: resolver.isMonorepo(),
      options,
    })
    return name
  }
  return {
    calls,
    original: {
      dbGenerate: command('dbGenerate'),
      dbMigrate: command('dbMigrate'),
      dbGreenfield: command('dbGreenfield'),
    },
  }
}

test('with no source-package module each command runs once with the original resolver', async () => {
  const repo = makeRepo()
  try {
    const { calls, original } = recordingOriginal()
    const commands = createDbCommands({ loadOriginal: async () => original })
    const resolver = makeResolver(
      repo,
      MODULES.filter((entry) => entry.id !== 'enterprise_demo'),
    )
    for (const name of ['dbGenerate', 'dbMigrate', 'dbGreenfield']) {
      assert.equal(await commands[name](resolver, { yes: true }), name)
    }
    assert.deepEqual(
      calls.map(({ name, ids, monorepo }) => [name, ids.length, monorepo]),
      [
        ['dbGenerate', 5, false],
        ['dbMigrate', 5, false],
        ['dbGreenfield', 5, false],
      ],
    )
  } finally {
    repo.cleanup()
  }
})

test('source-package modules run after the others, in monorepo mode; greenfield only migrates them', async () => {
  const repo = makeRepo()
  try {
    const { calls, original } = recordingOriginal()
    const commands = createDbCommands({ loadOriginal: async () => original })
    const resolver = makeResolver(repo)
    assert.equal(await commands.dbGenerate(resolver), 'dbGenerate')
    assert.equal(await commands.dbMigrate(resolver), 'dbMigrate')
    assert.equal(await commands.dbGreenfield(resolver, { yes: true }), 'dbMigrate')
    assert.deepEqual(
      calls.map(({ name, ids, monorepo, options }) => [name, ids.join(','), monorepo, options]),
      [
        ['dbGenerate', 'auth,people,missing,ghost,bare', false, undefined],
        ['dbGenerate', 'enterprise_demo', true, undefined],
        ['dbMigrate', 'auth,people,missing,ghost,bare', false, undefined],
        ['dbMigrate', 'enterprise_demo', true, undefined],
        ['dbGreenfield', 'auth,people,missing,ghost,bare', false, { yes: true }],
        ['dbMigrate', 'enterprise_demo', true, { yes: true }],
      ],
    )
  } finally {
    repo.cleanup()
  }
})

test('the module-level commands load the original from the recorded URL', async () => {
  const repo = makeRepo()
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'cli-db-index-'))
  const previous = globalThis[ORIGINAL_DB_INDEX]
  try {
    const index = path.join(dir, 'index.mjs')
    fs.writeFileSync(
      index,
      'export const dbGenerate = async () => "g"\nexport const dbMigrate = async () => "m"\nexport const dbGreenfield = async () => "f"\n',
    )
    globalThis[ORIGINAL_DB_INDEX] = new URL(`file://${index}`).href
    const resolver = makeResolver(repo, [MODULES[0]])
    assert.equal(await dbGenerate(resolver), 'g')
    assert.equal(await dbMigrate(resolver), 'm')
    assert.equal(await dbGreenfield(resolver, { yes: true }), 'f')
  } finally {
    globalThis[ORIGINAL_DB_INDEX] = previous
    fs.rmSync(dir, { recursive: true, force: true })
    repo.cleanup()
  }
})

test('the default importer loads a package', async () => {
  assert.equal(typeof (await importPackage('node:path')).join, 'function')
})

test('rollback arguments name one module, optionally --all', () => {
  assert.deepEqual(parseRollbackArgs(['--module', 'enterprise_demo']), { module: 'enterprise_demo', all: false })
  assert.deepEqual(parseRollbackArgs(['--all', '--module', 'people']), { module: 'people', all: true })
  assert.throws(() => parseRollbackArgs([]), /Usage: mercato db rollback/)
  assert.throws(() => parseRollbackArgs(['--module']), /Usage/)
  assert.throws(() => parseRollbackArgs(['--to', '3']), /Usage/)
})

test('rollback covers app modules and source-package modules only', () => {
  const repo = makeRepo()
  try {
    const resolver = makeResolver(repo)
    assert.equal(
      rollbackMigrationsPath(MODULES[1], resolver),
      path.join(repo.app, 'src', 'modules', 'people', 'migrations'),
    )
    assert.equal(
      rollbackMigrationsPath(MODULES[2], resolver),
      path.join(fs.realpathSync(repo.enterprise), 'src', 'modules', 'enterprise_demo', 'migrations'),
    )
    assert.throws(
      () => rollbackMigrationsPath(MODULES[0], resolver),
      /auth: db rollback covers .* not @open-mercato\/core/,
    )
  } finally {
    repo.cleanup()
  }
})

test('the migrator config matches db migrate, with or without SSL', () => {
  const base = {
    moduleId: 'enterprise-demo',
    migrationsPath: '/m',
    clientUrl: 'postgres://x',
    PostgreSqlDriver: 'D',
    ReflectMetadataProvider: 'R',
  }
  const config = migratorConfig({ ...base, ssl: false })
  assert.equal(config.migrations.tableName, 'mikro_orm_migrations_enterprise_demo')
  assert.equal(config.migrations.path, '/m')
  assert.equal(config.migrations.snapshot, false)
  assert.deepEqual(config.entities, [])
  assert.equal(config.driver, 'D')
  assert.equal(config.metadataProvider, 'R')
  assert.equal(config.driverOptions, undefined)
  assert.deepEqual(migratorConfig({ ...base, ssl: { rejectUnauthorized: false } }).driverOptions, {
    ssl: { rejectUnauthorized: false },
  })
})

test('the migrator opens MikroORM on DATABASE_URL', async () => {
  await assert.rejects(openMigrator({ moduleId: 'm', migrationsPath: '/m', env: {} }), /DATABASE_URL is not set/)
  const modules = {
    '@mikro-orm/core': { MikroORM: { init: async (config) => ({ config }) } },
    '@mikro-orm/postgresql': { PostgreSqlDriver: 'D' },
    '@mikro-orm/decorators/legacy': { ReflectMetadataProvider: 'R' },
    '@open-mercato/shared/lib/db/ssl': { getSslConfig: () => undefined },
  }
  const orm = await openMigrator({
    moduleId: 'm',
    migrationsPath: '/m',
    env: { DATABASE_URL: 'postgres://db' },
    importModule: async (specifier) => modules[specifier],
  })
  assert.equal(orm.config.clientUrl, 'postgres://db')
  assert.equal(orm.config.driver, 'D')
})

function fakeOrm(executed) {
  const state = { downs: [], closed: false }
  return {
    state,
    orm: {
      migrator: {
        getExecuted: async () => executed.map((name) => ({ name })),
        down: async (options) => {
          state.downs.push(options)
        },
      },
      close: async (force) => {
        state.closed = force
      },
    },
  }
}

test('rollback reverts the last applied migration, or every one with --all', async () => {
  const repo = makeRepo()
  try {
    const resolver = makeResolver(repo)
    const lines = []
    const one = fakeOrm(['M1', 'M2'])
    const opened = []
    const open = async (options) => {
      opened.push(options)
      return one.orm
    }
    assert.deepEqual(
      await dbRollback(resolver, { module: 'enterprise_demo', all: false }, { open, log: (line) => lines.push(line) }),
      ['M2'],
    )
    assert.deepEqual(one.state.downs, [undefined])
    assert.equal(one.state.closed, true)
    assert.equal(opened[0].moduleId, 'enterprise_demo')
    assert.match(opened[0].migrationsPath, /enterprise_demo[\\/]migrations$/)
    const all = fakeOrm(['M1', 'M2'])
    assert.deepEqual(
      await dbRollback(
        resolver,
        { module: 'people', all: true },
        { open: async () => all.orm, log: (line) => lines.push(line) },
      ),
      ['M2', 'M1'],
    )
    assert.deepEqual(all.state.downs, [{ to: 0 }])
    const none = fakeOrm([])
    assert.deepEqual(
      await dbRollback(
        resolver,
        { module: 'people', all: false },
        { open: async () => none.orm, log: (line) => lines.push(line) },
      ),
      [],
    )
    assert.deepEqual(none.state.downs, [])
    assert.equal(none.state.closed, true)
    assert.deepEqual(lines, [
      'enterprise_demo: rolled back M2',
      'people: rolled back M2',
      'people: rolled back M1',
      'people: no applied migration to roll back',
    ])
    await assert.rejects(dbRollback(resolver, { module: 'nope', all: false }, { open }), /nope: no such module/)
  } finally {
    repo.cleanup()
  }
})

test('rollback uses the real migrator opener and logger by default', async () => {
  const repo = makeRepo()
  const previous = process.env.DATABASE_URL
  try {
    delete process.env.DATABASE_URL
    await assert.rejects(dbRollback(makeResolver(repo), { module: 'people', all: false }), /DATABASE_URL is not set/)
    const original = console.log
    const lines = []
    console.log = (line) => lines.push(line)
    try {
      const none = fakeOrm([])
      await dbRollback(makeResolver(repo), { module: 'people', all: false }, { open: async () => none.orm })
    } finally {
      console.log = original
    }
    assert.deepEqual(lines, ['people: no applied migration to roll back'])
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previous
    repo.cleanup()
  }
})

test('the rollback CLI loads the env and resolver, and maps failures to exit 1', async () => {
  const steps = []
  const importModule = async (specifier) => {
    if (specifier === '@open-mercato/cli/lib/load-env') return { loadAppEnv: async () => steps.push('env') }
    return { createResolver: () => 'resolver' }
  }
  const rollback = async (resolver, options) => steps.push([resolver, options])
  assert.equal(await runDbRollbackCli({ args: ['--module', 'people'], importModule, rollback }), 0)
  assert.deepEqual(steps, ['env', ['resolver', { module: 'people', all: false }]])
  const errors = []
  assert.equal(await runDbRollbackCli({ args: [], importModule, rollback, logError: (line) => errors.push(line) }), 1)
  assert.match(errors[0], /Usage/)
  const failing = async () => {
    throw 'plain failure'
  }
  assert.equal(
    await runDbRollbackCli({
      args: ['--module', 'x'],
      importModule,
      rollback: failing,
      logError: (line) => errors.push(line),
    }),
    1,
  )
  assert.equal(errors[1], 'plain failure')
  const original = console.error
  const logged = []
  console.error = (line) => logged.push(line)
  try {
    assert.equal(await runDbRollbackCli({ args: [] }), 1)
  } finally {
    console.error = original
  }
  assert.match(logged[0], /Usage/)
})

test('the rollback CLI default importer and rollback reach the real CLI modules', async () => {
  const previous = process.env.DATABASE_URL
  const errors = []
  try {
    process.env.DATABASE_URL = ''
    assert.equal(
      await runDbRollbackCli({ args: ['--module', 'no_such_module'], logError: (line) => errors.push(line) }),
      1,
    )
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previous
  }
  assert.match(errors[0], /no_such_module: no such module in src\/modules\.ts/)
})
