// `entity-tables:check` (#1754): no two entity classes of the enabled modules may map to the same database table.
// MikroORM refuses duplicate table names only when it starts (`MetadataError: Duplicate table names are not allowed`),
// so `generate`, `typecheck`, `lint` and `build` stay green while every request of the app, sign-in included, fails.
// That happened on 2026-12-19, when a module moved into the Enterprise package while the old app-level copy of its
// entity was still merged in as an app override (#1750).
//
// Input is the generated entity registry (`.mercato/generated/entities.generated.ts`, written by `yarn generate`):
// it names exactly the entity file of every enabled module the app loads at run time, with app overrides and an
// overlaid package already resolved by the platform generator. Each file is parsed (never imported, so no database
// and no module graph): every exported class decorated with MikroORM's `@Entity` counts, re-exports are followed.
// Its table is the `tableName` (or `collection`) option, else MikroORM's `UnderscoreNamingStrategy` default; a
// `schema` option prefixes it as MikroORM does. Like MikroORM, abstract entities and `schema: '*'` are skipped, and so
// are inheritance children (`discriminatorValue`), which share their root's table.
//
// `--overlay` (the Enterprise overlay build, `scripts/verify.mjs`): also fails when no entity file of the overlaid
// package `@vereino/enterprise` is in the registry, so the check provably ran over that package.
//
// Usage: node scripts/check-entity-tables.mjs [--app <app-root>] [--overlay]
// Exit 0 with the number of entities checked; 1 naming each shared table and every `module → file → class` of it.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { UnderscoreNamingStrategy } from '@mikro-orm/core'
import ts from 'typescript'

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const REGISTRY_FILE = '.mercato/generated/entities.generated.ts'
export const OVERLAY_PACKAGE = '@vereino/enterprise'
const SOURCE_EXTENSIONS = ['.ts', '.tsx']
const NAMING = new UnderscoreNamingStrategy()

/** The default table of an entity class without `tableName`, as MikroORM names it. */
export function defaultTableName(className) {
  return NAMING.classToTableName(className)
}

/** `[{ moduleId, specifier }]` of the generated registry, in registry order. */
export function parseRegistry(source) {
  const specifiers = new Map()
  for (const match of source.matchAll(/^import \* as (\w+) from "([^"]+)";$/gm)) specifiers.set(match[1], match[2])
  const entries = []
  for (const match of source.matchAll(/enhanceEntities\((\w+), "([^"]+)"\)/g)) {
    if (!specifiers.has(match[1])) throw new Error(`${REGISTRY_FILE}: ${match[1]} is used but never imported`)
    entries.push({ moduleId: match[2], specifier: specifiers.get(match[1]) })
  }
  return entries
}

function firstSourceFile(base) {
  const candidates = [...SOURCE_EXTENSIONS.map((ext) => `${base}${ext}`), path.join(base, 'index.ts')]
  return candidates.find((file) => fs.existsSync(file) && fs.statSync(file).isFile()) ?? null
}

/** The package root of a bare specifier, looked up in `node_modules` from `fromDir` upwards. */
function packageRoot(name, dir) {
  const candidate = path.join(dir, 'node_modules', name)
  if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate
  const parent = path.dirname(dir)
  return parent === dir ? null : packageRoot(name, parent)
}

/**
 * The TypeScript source an import specifier names: relative to `fromDir`, `@/` under the app's `src/`, or a package
 * subpath under that package's `src/` (as `@open-mercato/*` and `@vereino/enterprise` ship it) or its root. Null when
 * no source file exists (a package that ships compiled output only cannot be checked, and the caller fails on it).
 */
export function resolveSource(specifier, { fromDir, appRoot }) {
  if (specifier.startsWith('.')) return firstSourceFile(path.resolve(fromDir, specifier))
  if (specifier.startsWith('@/')) return firstSourceFile(path.join(appRoot, 'src', specifier.slice(2)))
  const parts = specifier.split('/')
  const nameLength = specifier.startsWith('@') ? 2 : 1
  const root = packageRoot(parts.slice(0, nameLength).join('/'), fromDir)
  if (root === null) return null
  const subpath = parts.slice(nameLength).join('/')
  return firstSourceFile(path.join(root, 'src', subpath)) ?? firstSourceFile(path.join(root, subpath))
}

function literalText(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : undefined
}

function hasModifier(node, kind) {
  return (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind)
}

/** Local names bound to MikroORM's `Entity` decorator (named, aliased) and namespaces for `@orm.Entity()`. */
function entityDecoratorBindings(sourceFile) {
  const named = new Set()
  const namespaces = new Set()
  for (const node of sourceFile.statements) {
    if (!ts.isImportDeclaration(node) || !node.moduleSpecifier.text.startsWith('@mikro-orm/')) continue
    const bindings = node.importClause?.namedBindings
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text)
    else if (bindings) {
      for (const element of bindings.elements) {
        if ((element.propertyName ?? element.name).text === 'Entity') named.add(element.name.text)
      }
    }
  }
  return { named, namespaces }
}

/** The `@Entity(...)` call of a class, or undefined when it has none. */
function entityDecoratorCall(node, { named, namespaces }) {
  for (const decorator of ts.getDecorators(node) ?? []) {
    const call = decorator.expression
    if (!ts.isCallExpression(call)) continue
    const callee = call.expression
    if (ts.isIdentifier(callee) && named.has(callee.text)) return call
    if (
      ts.isPropertyAccessExpression(callee)
      && callee.name.text === 'Entity'
      && ts.isIdentifier(callee.expression)
      && namespaces.has(callee.expression.text)
    ) {
      return call
    }
  }
  return undefined
}

/**
 * The table an entity maps to, from its `@Entity(...)` call: `{ table }`, `{ skip: reason }` for an entity MikroORM
 * gives no table of its own, or `{ error }` when an option is not a literal this check can read.
 */
export function entityTable(className, call) {
  const [options] = call.arguments
  if (options === undefined) return { table: defaultTableName(className) }
  if (!ts.isObjectLiteralExpression(options)) return { error: 'its @Entity options are not an object literal' }
  const values = {}
  for (const property of options.properties) {
    if (!ts.isPropertyAssignment(property) || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) {
      continue
    }
    values[property.name.text] = property.initializer
  }
  if (values.abstract?.kind === ts.SyntaxKind.TrueKeyword) return { skip: 'abstract' }
  if (values.discriminatorValue !== undefined) return { skip: 'inheritance child' }
  const read = (key) => (values[key] === undefined ? { value: undefined } : { value: literalText(values[key]), key })
  const name = values.tableName !== undefined ? read('tableName') : read('collection')
  const schema = read('schema')
  for (const option of [name, schema]) {
    if (option.key !== undefined && option.value === undefined) return { error: `its ${option.key} is not a string literal` }
  }
  if (schema.value === '*') return { skip: "schema '*'" }
  const table = name.value ?? defaultTableName(className)
  return { table: schema.value === undefined ? table : `${schema.value}.${table}` }
}

/**
 * Every entity class a source file exports, following re-exports: `[{ className, file, table }]`; errors for what
 * cannot be read. `seen` keeps a re-export cycle finite.
 */
export function exportedEntities(file, { appRoot, seen = new Set() }) {
  const result = { entities: [], errors: [] }
  if (seen.has(file)) return result
  seen.add(file)
  const sourceFile = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const bindings = entityDecoratorBindings(sourceFile)
  const localExports = new Set()
  const classes = []
  for (const node of sourceFile.statements) {
    if (ts.isClassDeclaration(node)) {
      if (hasModifier(node, ts.SyntaxKind.ExportKeyword) && node.name) localExports.add(node.name.text)
      if (node.name) classes.push(node)
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      if (node.moduleSpecifier === undefined) {
        for (const element of node.exportClause.elements) localExports.add((element.propertyName ?? element.name).text)
        continue
      }
      if (node.exportClause !== undefined && ts.isNamespaceExport(node.exportClause)) continue
      const target = resolveSource(node.moduleSpecifier.text, { fromDir: path.dirname(file), appRoot })
      if (target === null) {
        result.errors.push(`${file}: cannot find the source of the re-export '${node.moduleSpecifier.text}'`)
        continue
      }
      const reexported = exportedEntities(target, { appRoot, seen })
      const names = node.exportClause?.elements.map((element) => (element.propertyName ?? element.name).text)
      result.entities.push(...reexported.entities.filter((entity) => !names || names.includes(entity.className)))
      result.errors.push(...reexported.errors)
    }
  }
  for (const node of classes) {
    const call = entityDecoratorCall(node, bindings)
    if (call === undefined || !localExports.has(node.name.text)) continue
    const outcome = entityTable(node.name.text, call)
    if (outcome.error) result.errors.push(`${file}: entity ${node.name.text}: ${outcome.error}`)
    else if (outcome.table) result.entities.push({ className: node.name.text, file, table: outcome.table })
  }
  return result
}

/** Tables defined by more than one entity: `[{ table, definitions: [{ moduleId, file, className }] }]`. */
export function findDuplicateTables(entities) {
  const byTable = new Map()
  for (const entity of entities) byTable.set(entity.table, [...(byTable.get(entity.table) ?? []), entity])
  return [...byTable.entries()]
    .filter(([, definitions]) => definitions.length > 1)
    .map(([table, definitions]) => ({ table, definitions }))
}

/** `{ entities, errors, overlayFiles }` for the registry of an app root. */
export function checkEntityTables(appRoot) {
  const registry = path.join(appRoot, REGISTRY_FILE)
  if (!fs.existsSync(registry)) return { entities: [], errors: [`${REGISTRY_FILE} is missing: run yarn generate first`], overlayFiles: 0 }
  const fromDir = path.dirname(registry)
  const entities = []
  const errors = []
  let overlayFiles = 0
  for (const { moduleId, specifier } of parseRegistry(fs.readFileSync(registry, 'utf8'))) {
    if (specifier.startsWith(`${OVERLAY_PACKAGE}/`)) overlayFiles += 1
    const file = resolveSource(specifier, { fromDir, appRoot })
    if (file === null) {
      errors.push(`module ${moduleId}: cannot find the TypeScript source of '${specifier}'`)
      continue
    }
    const found = exportedEntities(file, { appRoot })
    entities.push(...found.entities.map((entity) => ({ ...entity, moduleId })))
    errors.push(...found.errors.map((error) => `module ${moduleId}: ${error}`))
  }
  return { entities, errors, overlayFiles }
}

// `[--app <app-root>] [--overlay]` in any order; the app root defaults to this script's app.
export function parseArgs(args) {
  const usage = 'Usage: check-entity-tables.mjs [--app <app-root>] [--overlay]'
  const options = { appRoot: APP_ROOT, overlay: false }
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--overlay') options.overlay = true
    else if (args[index] === '--app' && index + 1 < args.length) options.appRoot = path.resolve(args[(index += 1)])
    else throw new Error(usage)
  }
  return options
}

export function main({ args, log, logError }) {
  const { appRoot, overlay } = parseArgs(args)
  const { entities, errors, overlayFiles } = checkEntityTables(appRoot)
  if (overlay && overlayFiles === 0) errors.push(`--overlay: the registry holds no entity file of ${OVERLAY_PACKAGE}`)
  const relative = (file) => path.relative(appRoot, file)
  for (const { table, definitions } of findDuplicateTables(entities)) {
    errors.push(
      `table ${table} is defined ${String(definitions.length)} times (MikroORM refuses to start):\n`
        + definitions.map((d) => `    ${d.moduleId} → ${relative(d.file)} → ${d.className}`).join('\n'),
    )
  }
  for (const error of errors) logError(`- ${error}`)
  if (errors.length > 0) return 1
  log(
    `entity-tables:check: ${String(entities.length)} entities checked, every table name is unique`
      + (overlay ? ` (overlay: ${String(overlayFiles)} entity file(s) of ${OVERLAY_PACKAGE})` : ''),
  )
  return 0
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main({ args: process.argv.slice(2), log: console.log, logError: console.error })
}
