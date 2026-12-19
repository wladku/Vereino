// Unit tests for `entity-tables:check` (#1754): two entities of the enabled modules never map to the same table.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  APP_ROOT,
  OVERLAY_PACKAGE,
  REGISTRY_FILE,
  checkEntityTables,
  defaultTableName,
  exportedEntities,
  findDuplicateTables,
  main,
  parseArgs,
  parseRegistry,
  resolveSource,
} from '../check-entity-tables.mjs'

const IMPORT = "import { Entity } from '@mikro-orm/decorators/legacy'\n"

// A throwaway app root holding the given files (relative path -> content).
function makeApp(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'entity-tables-'))
  for (const [relativePath, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relativePath)), { recursive: true })
    fs.writeFileSync(path.join(root, relativePath), content)
  }
  return root
}

// The registry `yarn generate` writes, for `[moduleId, specifier]` pairs.
function registry(entries) {
  const imports = entries.map(([id, spec], n) => `import * as E_${id}_${String(n)} from "${spec}";`)
  const spreads = entries.map(([id], n) => `    ...enhanceEntities(E_${id}_${String(n)}, "${id}")`)
  return `// AUTO-GENERATED\n${imports.join('\n')}\n\nexport const entities = [\n${spreads.join(',\n')}\n  ];\n`
}

function entity(className, options = `{ tableName: '${defaultTableName(className)}' }`) {
  return `@Entity(${options})\nexport class ${className} {}\n`
}

// Entities of one source file, as `className:table`, and its errors.
function entitiesOf(source, extraFiles = {}) {
  const root = makeApp({ 'src/e.ts': source, ...extraFiles })
  const { entities, errors } = exportedEntities(path.join(root, 'src/e.ts'), { appRoot: root })
  return {
    tables: entities.map((e) => `${e.className}:${e.table}`),
    errors: errors.map((e) => e.replace(`${root}/`, '')),
  }
}

function capture() {
  const out = []
  const err = []
  return { out, err, io: { log: (line) => out.push(line), logError: (line) => err.push(line) } }
}

test('defaultTableName follows MikroORM UnderscoreNamingStrategy', () => {
  assert.equal(defaultTableName('PilotRegisterUsageDay'), 'pilot_register_usage_day')
})

test('parseRegistry pairs every module with its import specifier and refuses an unknown import', () => {
  assert.deepEqual(
    parseRegistry(
      registry([
        ['auth', '@open-mercato/core/modules/auth/data/entities'],
        ['people', '../../src/modules/people/data/entities'],
      ]),
    ),
    [
      { moduleId: 'auth', specifier: '@open-mercato/core/modules/auth/data/entities' },
      { moduleId: 'people', specifier: '../../src/modules/people/data/entities' },
    ],
  )
  assert.throws(() => parseRegistry('...enhanceEntities(E_x_0, "x")'), /E_x_0 is used but never imported/)
})

test('resolveSource finds relative, @/ and package sources and returns null for what does not exist', () => {
  const root = makeApp({
    'src/a.ts': '',
    'src/b.tsx': '',
    'src/c/index.ts': '',
    'src/d.ts/keep': '',
    'src/d/index.ts': '',
    'node_modules/@scope/pkg/package.json': '{}',
    'node_modules/@scope/pkg/src/modules/m/data/entities.ts': '',
    'node_modules/plain/package.json': '{}',
    'node_modules/plain/lib/entities.ts': '',
  })
  const options = { fromDir: path.join(root, 'src'), appRoot: root }
  assert.equal(resolveSource('./a', options), path.join(root, 'src/a.ts'))
  assert.equal(resolveSource('./b', options), path.join(root, 'src/b.tsx'))
  assert.equal(resolveSource('@/c', options), path.join(root, 'src/c/index.ts'))
  assert.equal(resolveSource('./d', options), path.join(root, 'src/d/index.ts'))
  assert.equal(
    resolveSource('@scope/pkg/modules/m/data/entities', options),
    path.join(root, 'node_modules/@scope/pkg/src/modules/m/data/entities.ts'),
  )
  assert.equal(resolveSource('plain/lib/entities', options), path.join(root, 'node_modules/plain/lib/entities.ts'))
  assert.equal(resolveSource('./missing', options), null)
  assert.equal(resolveSource('@scope/pkg/modules/missing', options), null)
  assert.equal(resolveSource('@nobody-1754/none/x', options), null)
})

test('exportedEntities reads tableName, collection, schema and the default name', () => {
  const source =
    IMPORT +
    entity('Plain') +
    entity('Templated', '{ tableName: `templated_rows` }') +
    entity('Quoted', "{ 'tableName': 'quoted_rows' }") +
    entity('Collected', "{ collection: 'collected_rows' }") +
    entity('Schemed', "{ tableName: 'rows', schema: 'audit' }") +
    entity('DefaultNamed', "{ schema: 'audit' }") +
    entity('NoOptions', '') +
    entity('Ignored', "{ ['tableName']: 'computed', ...rest, tableName, abstract: false }")
  assert.deepEqual(entitiesOf(source), {
    tables: [
      'Plain:plain',
      'Templated:templated_rows',
      'Quoted:quoted_rows',
      'Collected:collected_rows',
      'Schemed:audit.rows',
      'DefaultNamed:audit.default_named',
      'NoOptions:no_options',
      'Ignored:ignored',
    ],
    errors: [],
  })
})

test('exportedEntities skips entities MikroORM gives no table of their own', () => {
  const source =
    IMPORT +
    entity('Base', "{ tableName: 'base', abstract: true }") +
    entity('Child', "{ tableName: 'base', discriminatorValue: 'child' }") +
    entity('Everywhere', "{ tableName: 'x', schema: '*' }")
  assert.deepEqual(entitiesOf(source), { tables: [], errors: [] })
})

test('exportedEntities reports options it cannot read', () => {
  const source =
    IMPORT +
    entity('NotObject', 'OPTIONS') +
    entity('ConstTable', '{ tableName: TABLE }') +
    entity('ConstSchema', "{ tableName: 't', schema: SCHEMA }")
  assert.deepEqual(entitiesOf(source).errors, [
    'src/e.ts: entity NotObject: its @Entity options are not an object literal',
    'src/e.ts: entity ConstTable: its tableName is not a string literal',
    'src/e.ts: entity ConstSchema: its schema is not a string literal',
  ])
})

test('exportedEntities counts only exported classes decorated with MikroORM Entity', () => {
  const source = [
    "import '@mikro-orm/core'",
    "import orm from '@mikro-orm/core'",
    "import * as mo from '@mikro-orm/core'",
    "import { Entity as OrmEntity, Property } from '@mikro-orm/decorators/legacy'",
    "import { Entity } from 'other-library'",
    'const x = 1',
    "@OrmEntity({ tableName: 'aliased' })\nexport class Aliased {}",
    "@mo.Entity({ tableName: 'namespaced' })\nexport class Namespaced {}",
    "@Entity({ tableName: 'foreign' })\nexport class Foreign {}",
    '@mo.Property()\n@x.mo.Entity()\n@other.Entity()\n@Sealed\nexport class Undecorated {}',
    "@OrmEntity({ tableName: 'hidden' })\nclass Hidden {}",
    "@OrmEntity({ tableName: 'listed' })\nclass Listed {}",
    "@OrmEntity({ tableName: 'renamed' })\nclass Renamed {}",
    'export { Listed, Renamed as Other }',
    'export type { Hidden }',
    'export class Helper {}',
    'export default class {}',
  ].join('\n')
  assert.deepEqual(entitiesOf(source), {
    tables: ['Aliased:aliased', 'Namespaced:namespaced', 'Listed:listed', 'Renamed:renamed'],
    errors: [],
  })
})

test('exportedEntities follows re-exports, filters named ones and stops on a cycle', () => {
  const source = [
    "export * from './all'",
    "export { Picked } from './some'",
    "export * as ns from './ns'",
    "export * from './missing'",
    "export * from './e'",
  ].join('\n')
  const result = entitiesOf(source, {
    'src/all.ts': IMPORT + entity('FromAll') + "export * from './e'\n",
    'src/some.ts': IMPORT + entity('Picked') + entity('Left'),
    'src/ns.ts': IMPORT + entity('Namespaced'),
  })
  assert.deepEqual(result, {
    tables: ['FromAll:from_all', 'Picked:picked'],
    errors: ["src/e.ts: cannot find the source of the re-export './missing'"],
  })
})

test('findDuplicateTables groups every definition of a shared table', () => {
  const a = { moduleId: 'a', file: 'a.ts', className: 'A', table: 't' }
  const b = { moduleId: 'b', file: 'b.ts', className: 'B', table: 't' }
  const c = { moduleId: 'c', file: 'c.ts', className: 'C', table: 'u' }
  assert.deepEqual(findDuplicateTables([a, b, c]), [{ table: 't', definitions: [a, b] }])
})

test('checkEntityTables needs the generated registry and the source of every registered file', () => {
  assert.deepEqual(checkEntityTables(makeApp({})), {
    entities: [],
    errors: [`${REGISTRY_FILE} is missing: run yarn generate first`],
    overlayFiles: 0,
  })
  const root = makeApp({ [REGISTRY_FILE]: registry([['gone', '../../src/modules/gone/data/entities']]) })
  assert.deepEqual(checkEntityTables(root).errors, [
    "module gone: cannot find the TypeScript source of '../../src/modules/gone/data/entities'",
  ])
})

// Two modules of the app and one of an installed package, as `yarn generate` registers them.
function fixtureApp({ peopleSource, overlay = false, override = false }) {
  const pkg = '@open-mercato/core/modules/auth/data/entities'
  const entries = [
    ['auth', override ? '../../src/modules/auth/data/entities' : pkg],
    ['people', '../../src/modules/people/data/entities'],
  ]
  if (overlay) entries.push(['usage', `${OVERLAY_PACKAGE}/modules/usage/data/entities`])
  return makeApp({
    [REGISTRY_FILE]: registry(entries),
    'node_modules/@open-mercato/core/package.json': '{}',
    'node_modules/@open-mercato/core/src/modules/auth/data/entities.ts':
      IMPORT + entity('User', "{ tableName: 'users' }"),
    'src/modules/auth/data/entities.ts': IMPORT + entity('AppUser', "{ tableName: 'users' }"),
    'src/modules/people/data/entities.ts': peopleSource,
    [`node_modules/${OVERLAY_PACKAGE}/package.json`]: '{}',
    [`node_modules/${OVERLAY_PACKAGE}/src/modules/usage/data/entities.ts`]:
      IMPORT + entity('UsageDay', "{ tableName: 'usage_days' }"),
  })
}

test('main passes when every table is unique, an app override replacing the package entity included', () => {
  const { out, err, io } = capture()
  const people = IMPORT + entity('Person', "{ tableName: 'people' }")
  assert.equal(main({ args: ['--app', fixtureApp({ peopleSource: people, override: true })], ...io }), 0)
  assert.equal(main({ args: ['--overlay', '--app', fixtureApp({ peopleSource: people, overlay: true })], ...io }), 0)
  assert.deepEqual(err, [])
  assert.deepEqual(out, [
    'entity-tables:check: 2 entities checked, every table name is unique',
    `entity-tables:check: 3 entities checked, every table name is unique (overlay: 1 entity file(s) of ${OVERLAY_PACKAGE})`,
  ])
})

test('main fails naming every module, file and class of a shared table (#1750)', () => {
  const { out, err, io } = capture()
  const people =
    IMPORT + entity('Person', "{ tableName: 'people' }") + entity('StaleUsageDay', "{ tableName: 'usage_days' }")
  assert.equal(main({ args: ['--app', fixtureApp({ peopleSource: people, overlay: true })], ...io }), 1)
  assert.deepEqual(out, [])
  assert.deepEqual(err, [
    '- table usage_days is defined 2 times (MikroORM refuses to start):\n' +
      '    people → src/modules/people/data/entities.ts → StaleUsageDay\n' +
      `    usage → node_modules/${OVERLAY_PACKAGE}/src/modules/usage/data/entities.ts → UsageDay`,
  ])
})

test('main fails when two default table names collide', () => {
  const { err, io } = capture()
  const people = IMPORT + entity('UsageDay', '') + entity('Usage_Day', "{ tableName: 'usage_day' }")
  assert.equal(main({ args: ['--app', fixtureApp({ peopleSource: people })], ...io }), 1)
  assert.match(err[0], /table usage_day is defined 2 times/)
})

test('main reports an entity whose table it cannot read with its module', () => {
  const { err, io } = capture()
  assert.equal(
    main({ args: ['--app', fixtureApp({ peopleSource: IMPORT + entity('Person', '{ tableName: TABLE }') })], ...io }),
    1,
  )
  assert.equal(err.length, 1)
  assert.match(
    err[0],
    /^- module people: .*src\/modules\/people\/data\/entities\.ts: entity Person: its tableName is not a string literal$/,
  )
})

test('main with --overlay fails when the overlaid package has no entity file in the registry', () => {
  const { err, io } = capture()
  assert.equal(main({ args: ['--app', fixtureApp({ peopleSource: '' }), '--overlay'], ...io }), 1)
  assert.deepEqual(err, [`- --overlay: the registry holds no entity file of ${OVERLAY_PACKAGE}`])
})

test('parseArgs defaults to this app and refuses unknown or incomplete arguments', () => {
  assert.deepEqual(parseArgs([]), { appRoot: APP_ROOT, overlay: false })
  assert.deepEqual(parseArgs(['--overlay', '--app', 'x']), { appRoot: path.resolve('x'), overlay: true })
  assert.throws(() => parseArgs(['--app']), /Usage: check-entity-tables.mjs/)
  assert.throws(() => parseArgs(['--nope']), /Usage/)
})
