// Unit tests for the check of the registered Enterprise modules against the overlaid package (#1729): a missing module
// fails the build with its name, `--skip-missing` drops its line from `modules.ts`, `--warn-only` only annotates.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  ENTERPRISE_DIR,
  MODULES_FILE,
  SWITCH_END,
  SWITCH_START,
  dropModules,
  hasModule,
  main,
  parseArgs,
  switchEntries,
} from '../../../../scripts/enterprise-switch.mjs'
import { ENTERPRISE_PACKAGE } from '../../../../scripts/check-forbidden-packages.mjs'

const MODULES = [
  "enabledModules.push({ id: 'duties', from: '@app' })",
  SWITCH_START,
  'if (parseBooleanWithDefault(process.env.NEXT_PUBLIC_VEREINO_ENTERPRISE, false)) {',
  `  enabledModules.push({ id: 'skills', from: '${ENTERPRISE_PACKAGE}' })`,
  `  enabledModules.push({ id: 'host_venue', from: '${ENTERPRISE_PACKAGE}' })`,
  '  // Replaces the public `pilot_register`.',
  `  enabledModules.push({ id: 'pilot_register', from: '${ENTERPRISE_PACKAGE}' })`,
  '}',
  SWITCH_END,
  '',
].join('\n')

function tree({ modules = MODULES, packageModules = ['skills', 'pilot_register'], withPackage = true } = {}) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'enterprise-switch-'))
  fs.mkdirSync(path.join(rootDir, path.dirname(MODULES_FILE)), { recursive: true })
  fs.writeFileSync(path.join(rootDir, MODULES_FILE), modules)
  const enterpriseDir = path.join(rootDir, ENTERPRISE_DIR)
  if (withPackage) {
    fs.mkdirSync(enterpriseDir, { recursive: true })
    fs.writeFileSync(
      path.join(enterpriseDir, 'package.json'),
      `${JSON.stringify({ name: ENTERPRISE_PACKAGE, private: true })}\n`,
    )
    for (const id of packageModules) {
      fs.mkdirSync(path.join(enterpriseDir, 'src', 'modules', id), { recursive: true })
      fs.writeFileSync(path.join(enterpriseDir, 'src', 'modules', id, 'index.ts'), 'export {}\n')
    }
  }
  return { rootDir, enterpriseDir }
}

function run(args) {
  const out = []
  const err = []
  const code = main({ args, log: (line) => out.push(line), logError: (line) => err.push(line) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

test('parseArgs: defaults, root, Enterprise directory and the two modes', () => {
  const defaults = parseArgs([])
  assert.equal(defaults.mode, 'check')
  assert.equal(defaults.enterpriseDir, path.join(process.cwd(), ENTERPRISE_DIR))
  const rooted = parseArgs(['--root', 'x', '--skip-missing'])
  assert.equal(rooted.rootDir, path.resolve('x'))
  assert.equal(rooted.enterpriseDir, path.join(path.resolve('x'), ENTERPRISE_DIR))
  assert.equal(rooted.mode, 'skip')
  const warn = parseArgs(['--enterprise-dir', 'ctx/enterprise', '--warn-only'])
  assert.equal(warn.enterpriseDir, path.resolve('ctx/enterprise'))
  assert.equal(warn.mode, 'warn')
  assert.throws(() => parseArgs(['--skip-missing', '--warn-only']), /Usage/)
  assert.throws(() => parseArgs(['--root']), /Usage/)
  assert.throws(() => parseArgs(['--enterprise-dir']), /Usage/)
  assert.throws(() => parseArgs(['--nope']), /Usage/)
})

test('switchEntries: the ids of the block, other lines null; null without both markers in order', () => {
  const ids = switchEntries(MODULES).map((entry) => entry.id)
  assert.deepEqual(ids, [null, 'skills', 'host_venue', null, 'pilot_register', null])
  assert.equal(switchEntries('no markers\n'), null)
  assert.equal(switchEntries(`${SWITCH_END}\n${SWITCH_START}\n`), null)
})

test('hasModule: true only with src/modules/<id>/index.ts', () => {
  const { enterpriseDir } = tree()
  assert.equal(hasModule(enterpriseDir, 'skills'), true)
  assert.equal(hasModule(enterpriseDir, 'host_venue'), false)
})

test('dropModules: removes only the switch lines of the given ids', () => {
  const dropped = dropModules(MODULES, ['host_venue'])
  assert.doesNotMatch(dropped, /host_venue/)
  assert.match(dropped, /id: 'skills'/)
  assert.match(dropped, /id: 'pilot_register'/)
  assert.match(dropped, /id: 'duties'/)
  assert.equal(dropped.split('\n').length, MODULES.split('\n').length - 1)
})

test('main: every registered module present exits 0 and leaves modules.ts alone', () => {
  const { rootDir } = tree({ packageModules: ['skills', 'host_venue', 'pilot_register'] })
  const result = run(['--root', rootDir])
  assert.equal(result.code, 0)
  assert.match(result.out, /Every Enterprise module/)
  assert.equal(fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8'), MODULES)
})

test('main: a missing module fails the default check with its name', () => {
  const { rootDir } = tree()
  const result = run(['--root', rootDir])
  assert.equal(result.code, 1)
  assert.match(result.err, /no module host_venue/)
  assert.match(result.err, /ENTERPRISE_SKIP_MISSING_MODULES=true/)
  assert.equal(fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8'), MODULES)
})

test('main: --skip-missing drops the missing module and warns', () => {
  const { rootDir } = tree()
  const result = run(['--root', rootDir, '--skip-missing'])
  assert.equal(result.code, 0)
  assert.match(result.out, /Warning: built without the Enterprise module\(s\) host_venue/)
  const after = fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8')
  assert.doesNotMatch(after, /host_venue/)
  assert.match(after, /id: 'skills'/)
})

test('main: --warn-only annotates and writes nothing, with a package outside the root', () => {
  const { rootDir } = tree({ withPackage: false })
  const { enterpriseDir } = tree()
  const result = run(['--root', rootDir, '--enterprise-dir', enterpriseDir, '--warn-only'])
  assert.equal(result.code, 0)
  assert.match(result.out, /^::warning title=Enterprise modules left out::.*host_venue/)
  assert.equal(fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8'), MODULES)
})

test('main: no switch block or no package fails with the reason', () => {
  const noBlock = tree({ modules: "enabledModules.push({ id: 'duties', from: '@app' })\n" })
  const blockResult = run(['--root', noBlock.rootDir])
  assert.equal(blockResult.code, 1)
  assert.match(blockResult.err, /has no \/\/ enterprise-switch:start/)
  const noPackage = tree({ withPackage: false })
  const packageResult = run(['--root', noPackage.rootDir])
  assert.equal(packageResult.code, 1)
  assert.match(packageResult.err, /no Enterprise package/)
})

test('the real modules.ts registers operator_crm in its switch block, and the CI fixture ships every registered id (#1822)', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../../../..')
  const fixture = path.join(repoRoot, 'packages/app/.ai/qa/fixtures/enterprise-overlay')
  const source = fs.readFileSync(path.join(repoRoot, MODULES_FILE), 'utf8')
  const ids = switchEntries(source)
    .map((entry) => entry.id)
    .filter(Boolean)
  assert.ok(ids.includes('operator_crm'))
  assert.equal(source.match(/id: 'operator_crm'/g)?.length, 1)
  assert.deepEqual(
    ids.filter((id) => !hasModule(fixture, id)),
    [],
  )
})

test('the real modules.ts registers municipality_view once; a package without it follows the #1729 rules (#1892)', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../../../..')
  const source = fs.readFileSync(path.join(repoRoot, MODULES_FILE), 'utf8')
  const ids = switchEntries(source)
    .map((entry) => entry.id)
    .filter(Boolean)
  assert.ok(ids.includes('municipality_view'))
  assert.equal(source.match(/id: 'municipality_view'/g)?.length, 1)
  assert.ok(hasModule(path.join(repoRoot, 'packages/app/.ai/qa/fixtures/enterprise-overlay'), 'municipality_view'))

  // A private package that does not have the module yet: the check names it, --skip-missing drops only its line.
  const packageModules = ids.filter((id) => id !== 'municipality_view')
  const { rootDir } = tree({ modules: source, packageModules })
  const failed = run(['--root', rootDir])
  assert.equal(failed.code, 1)
  assert.match(failed.err, /no module municipality_view\b/)
  assert.equal(fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8'), source)
  const skipped = run(['--root', rootDir, '--skip-missing'])
  assert.equal(skipped.code, 0)
  const after = fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8')
  assert.doesNotMatch(after, /municipality_view/)
  assert.deepEqual(
    switchEntries(after)
      .map((entry) => entry.id)
      .filter(Boolean),
    packageModules,
  )
})

test('the real modules.ts registers venue_partner once; a package without it follows the #1729 rules (#2123)', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../../../..')
  const source = fs.readFileSync(path.join(repoRoot, MODULES_FILE), 'utf8')
  const ids = switchEntries(source)
    .map((entry) => entry.id)
    .filter(Boolean)
  assert.ok(ids.includes('venue_partner'))
  assert.equal(source.match(/id: 'venue_partner'/g)?.length, 1)
  assert.ok(hasModule(path.join(repoRoot, 'packages/app/.ai/qa/fixtures/enterprise-overlay'), 'venue_partner'))

  // A private package that does not have the module yet: the check names it, --skip-missing drops only its line.
  const packageModules = ids.filter((id) => id !== 'venue_partner')
  const { rootDir } = tree({ modules: source, packageModules })
  const failed = run(['--root', rootDir])
  assert.equal(failed.code, 1)
  assert.match(failed.err, /no module venue_partner\b/)
  assert.equal(fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8'), source)
  const skipped = run(['--root', rootDir, '--skip-missing'])
  assert.equal(skipped.code, 0)
  const after = fs.readFileSync(path.join(rootDir, MODULES_FILE), 'utf8')
  assert.doesNotMatch(after, /venue_partner/)
  assert.deepEqual(
    switchEntries(after)
      .map((entry) => entry.id)
      .filter(Boolean),
    packageModules,
  )
})
