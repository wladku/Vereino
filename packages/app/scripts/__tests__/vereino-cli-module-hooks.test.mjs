// Unit tests for the CLI module hooks that let plain Node load the generated bootstrap registry (#1374).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import {
  CLI_DB_OVERLAY_URL,
  CLI_MODULE_HOOKS_PRELOAD_URL,
  createResolveHook,
  cliModuleHooksEnv,
  createLoadHook,
  createTsxTransform,
  installCliModuleHooks,
  isExtensionlessBareSubpath,
  loadEsbuild,
  resolveHook,
  withPreload,
} from '../vereino-cli-module-hooks.mjs'

const notFound = (specifier) =>
  Object.assign(new Error(`Cannot find module ${specifier}`), { code: 'ERR_MODULE_NOT_FOUND' })

test('only bare package subpaths without an extension are retried', () => {
  assert.equal(isExtensionlessBareSubpath('next/navigation'), true)
  assert.equal(isExtensionlessBareSubpath('@open-mercato/ui/backend/DataTable'), true)
  assert.equal(isExtensionlessBareSubpath('next'), false)
  assert.equal(isExtensionlessBareSubpath('@vereino/ui'), false)
  assert.equal(isExtensionlessBareSubpath('@scope/'), false)
  assert.equal(isExtensionlessBareSubpath('next/'), false)
  assert.equal(isExtensionlessBareSubpath('next/navigation.js'), false)
  assert.equal(isExtensionlessBareSubpath('./page'), false)
  assert.equal(isExtensionlessBareSubpath('../page'), false)
  assert.equal(isExtensionlessBareSubpath('/abs/page'), false)
  assert.equal(isExtensionlessBareSubpath('#tsx/admin/audience-picker'), false)
  assert.equal(isExtensionlessBareSubpath('node:fs/promises'), false)
  assert.equal(isExtensionlessBareSubpath('file:///app/page'), false)
})

test('the resolve hook passes a resolvable specifier through unchanged', () => {
  const calls = []
  const result = resolveHook('react', { parentURL: 'file:///a.mjs' }, (specifier, context) => {
    calls.push([specifier, context.parentURL])
    return { url: 'file:///react.js' }
  })
  assert.deepEqual(result, { url: 'file:///react.js' })
  assert.deepEqual(calls, [['react', 'file:///a.mjs']])
})

test('an extensionless bare subpath Node cannot find is retried with .js', () => {
  const seen = []
  const result = resolveHook('next/navigation', {}, (specifier) => {
    seen.push(specifier)
    if (specifier === 'next/navigation') throw notFound(specifier)
    return { url: `file:///node_modules/${specifier}` }
  })
  assert.deepEqual(result, { url: 'file:///node_modules/next/navigation.js' })
  assert.deepEqual(seen, ['next/navigation', 'next/navigation.js'])
})

test('the original error stands when the .js retry fails too', () => {
  const original = notFound('missing/sub')
  assert.throws(
    () =>
      resolveHook('missing/sub', {}, (specifier) => {
        throw specifier === 'missing/sub' ? original : notFound(specifier)
      }),
    (error) => error === original,
  )
})

test('other resolution errors and other specifiers are not retried', () => {
  const other = Object.assign(new Error('bad'), { code: 'ERR_INVALID_MODULE_SPECIFIER' })
  let calls = 0
  assert.throws(
    () =>
      resolveHook('next/navigation', {}, () => {
        calls += 1
        throw other
      }),
    (error) => error === other,
  )
  assert.equal(calls, 1)
  const relative = notFound('./page')
  assert.throws(
    () =>
      resolveHook('./page', {}, () => {
        calls += 1
        throw relative
      }),
    (error) => error === relative,
  )
  assert.equal(calls, 2)
  assert.throws(
    () =>
      resolveHook('x/y', {}, () => {
        throw null
      }),
    (error) => error === null,
  )
})

test('the load hook compiles .tsx files and passes every other URL on', () => {
  const transformed = []
  const load = createLoadHook({
    transformTsx: (source, filePath) => {
      transformed.push([source, filePath])
      return `compiled:${source}`
    },
    readFile: (filePath) => `source of ${path.basename(filePath)}`,
  })
  const next = (url) => ({ passedOn: url })
  const tsxUrl = pathToFileURL(path.join(os.tmpdir(), 'audience-picker.tsx')).href
  assert.deepEqual(load(tsxUrl, {}, next), {
    format: 'module',
    source: 'compiled:source of audience-picker.tsx',
    shortCircuit: true,
  })
  assert.equal(transformed.length, 1)
  assert.equal(path.basename(transformed[0][1]), 'audience-picker.tsx')
  const tsUrl = pathToFileURL(path.join(os.tmpdir(), 'model.ts')).href
  assert.deepEqual(load(tsUrl, {}, next), { passedOn: tsUrl })
  assert.deepEqual(load('node:fs', {}, next), { passedOn: 'node:fs' })
  assert.equal(transformed.length, 1)
})

test('the CLI db index resolves to the overlay wrapper for every importer but the wrapper (#1568)', () => {
  const state = {}
  const hook = createResolveHook({ dbOverlayUrl: 'file:///scripts/overlay.mjs', state })
  const index = 'file:///repo/node_modules/@open-mercato/cli/dist/lib/db/index.js'
  const next = () => ({ url: index })
  assert.deepEqual(
    hook('./lib/db/index.js', { parentURL: 'file:///repo/node_modules/@open-mercato/cli/dist/mercato.js' }, next),
    {
      url: 'file:///scripts/overlay.mjs',
      shortCircuit: true,
    },
  )
  assert.equal(state[Symbol.for('vereino.cliDbOverlay.originalIndexUrl')], index)
  assert.deepEqual(hook(index, { parentURL: 'file:///scripts/overlay.mjs' }, next), { url: index })
  assert.deepEqual(
    hook('react', {}, () => ({ url: 'file:///react.js' })),
    { url: 'file:///react.js' },
  )
  assert.equal(path.basename(new URL(CLI_DB_OVERLAY_URL).pathname), 'vereino-cli-db-overlay.mjs')
  const fallback = createResolveHook()
  assert.deepEqual(
    fallback('react', {}, () => ({ url: 'file:///react.js' })),
    { url: 'file:///react.js' },
  )
})

test('the load hook compiles a .ts file with decorators outside node_modules, and only that (#1568)', () => {
  const transformed = []
  const sources = {
    'entities.ts': "import { Entity } from 'x'\n@Entity({ tableName: 't' })\nexport class T {}\n",
    'plain.ts': '/**\n * @param x a value\n */\nexport const email = "a@b.c"\n',
    'types.d.ts': '@Entity()\n',
  }
  const load = createLoadHook({
    transformTsx: (source, filePath, loader) => {
      transformed.push([path.basename(filePath), loader])
      return `compiled:${loader}`
    },
    readFile: (filePath) => sources[path.basename(filePath)] ?? '@Decorated()\n',
  })
  const next = (url) => ({ passedOn: url })
  const url = (...parts) => pathToFileURL(path.join(os.tmpdir(), ...parts)).href
  assert.deepEqual(load(url('enterprise', 'entities.ts'), {}, next), {
    format: 'module',
    source: 'compiled:ts',
    shortCircuit: true,
  })
  assert.deepEqual(load(url('plain.ts'), {}, next), { passedOn: url('plain.ts') })
  assert.deepEqual(load(url('types.d.ts'), {}, next), { passedOn: url('types.d.ts') })
  assert.deepEqual(load(url('node_modules', 'pkg', 'entities.ts'), {}, next), {
    passedOn: url('node_modules', 'pkg', 'entities.ts'),
  })
  assert.deepEqual(transformed, [['entities.ts', 'ts']])
})

test('the TypeScript transform compiles legacy decorators without define semantics', () => {
  const transform = createTsxTransform(() => loadEsbuild())
  const code = transform(
    "const Entity = (o: object) => (c: unknown) => c\n@Entity({ tableName: 't' })\nexport class T { label!: string; n: number = 1 }\n",
    '/x/entities.ts',
    'ts',
  )
  assert.match(code, /__decorateClass|__decorate/)
  assert.doesNotMatch(code, /@Entity/)
  assert.doesNotMatch(code, /__publicField\(this, "label"/)
  assert.match(code, /sourceMappingURL=data:/)
})

test('the TSX transform loads esbuild once and emits ESM with the automatic JSX runtime', () => {
  let loads = 0
  const transform = createTsxTransform(() => {
    loads += 1
    return loadEsbuild()
  })
  const first = transform('export const A = (p: { n: number }) => <b>{p.n}</b>\n', '/x/a.tsx')
  const second = transform('export const B = 1 as number\n', '/x/b.tsx')
  assert.equal(loads, 1)
  assert.match(first, /from "react\/jsx-runtime"/)
  assert.match(first, /export \{\s*A\s*\}/)
  assert.doesNotMatch(first, /: \{ n: number \}/)
  assert.match(first, /sourceMappingURL=data:/)
  assert.match(second, /const B = 1/)
})

test('esbuild resolves from the app by default and from a given URL', () => {
  assert.equal(typeof loadEsbuild().transformSync, 'function')
  assert.equal(typeof loadEsbuild(import.meta.url).transformSync, 'function')
})

test('the preload is appended to NODE_OPTIONS once', () => {
  assert.equal(withPreload(undefined, 'file:///h.mjs'), '--import=file:///h.mjs')
  assert.equal(withPreload('  ', 'file:///h.mjs'), '--import=file:///h.mjs')
  assert.equal(
    withPreload('--max-old-space-size=4096', 'file:///h.mjs'),
    '--max-old-space-size=4096 --import=file:///h.mjs',
  )
  assert.equal(
    withPreload('--import=file:///h.mjs --enable-source-maps', 'file:///h.mjs'),
    '--import=file:///h.mjs --enable-source-maps',
  )
})

test('the dev runtime env preloads the register module next to the hooks once (#1412)', () => {
  const registerPath = path.join(import.meta.dirname, '..', 'vereino-cli-module-hooks-register.mjs')
  assert.equal(CLI_MODULE_HOOKS_PRELOAD_URL, pathToFileURL(registerPath).href)
  assert.ok(fs.existsSync(registerPath))
  assert.deepEqual(cliModuleHooksEnv({}), { NODE_OPTIONS: `--import=${CLI_MODULE_HOOKS_PRELOAD_URL}` })
  assert.deepEqual(cliModuleHooksEnv({ NODE_OPTIONS: '--max-old-space-size=4096' }, 'file:///h.mjs'), {
    NODE_OPTIONS: '--max-old-space-size=4096 --import=file:///h.mjs',
  })
  const preloaded = cliModuleHooksEnv({})
  assert.deepEqual(cliModuleHooksEnv(preloaded), preloaded)
})

test('install registers both hooks once and passes the preload to child processes', () => {
  const registered = []
  const state = {}
  const env = { NODE_OPTIONS: '--enable-source-maps' }
  const options = {
    registerHooks: (hooks) => registered.push(hooks),
    env,
    preloadUrl: 'file:///register.mjs',
    readFile: () => 'export const X = <i />',
    esbuildLoader: () => loadEsbuild(),
    state,
  }
  assert.equal(installCliModuleHooks(options), true)
  assert.equal(installCliModuleHooks(options), false)
  assert.equal(registered.length, 1)
  assert.equal(registered[0].resolve.name, 'resolveWithDbOverlay')
  const passed = registered[0].resolve('react', {}, () => ({ url: 'file:///react.js' }))
  assert.deepEqual(passed, { url: 'file:///react.js' })
  registered[0].resolve('./lib/db/index.js', {}, () => ({ url: 'file:///n/@open-mercato/cli/dist/lib/db/index.js' }))
  assert.equal(
    state[Symbol.for('vereino.cliDbOverlay.originalIndexUrl')],
    'file:///n/@open-mercato/cli/dist/lib/db/index.js',
  )
  assert.equal(env.NODE_OPTIONS, '--enable-source-maps --import=file:///register.mjs')
  const loaded = registered[0].load('file:///c.tsx', {}, () => assert.fail('not passed on'))
  assert.match(loaded.source, /jsx-runtime/)
})

test('install does nothing on a Node without registerHooks', () => {
  const env = {}
  assert.equal(installCliModuleHooks({ registerHooks: undefined, env, preloadUrl: 'file:///r.mjs', state: {} }), false)
  assert.deepEqual(env, {})
})

test('install defaults to the app esbuild and the global install marker', () => {
  const registered = []
  const marker = Symbol.for('vereino.cliModuleHooks.installed')
  const before = globalThis[marker]
  const env = {}
  try {
    delete globalThis[marker]
    assert.equal(
      installCliModuleHooks({
        registerHooks: (hooks) => registered.push(hooks),
        env,
        preloadUrl: 'file:///r.mjs',
        readFile: () => '<a />',
      }),
      true,
    )
    assert.equal(globalThis[marker], true)
    assert.match(registered[0].load('file:///d.tsx', {}, () => null).source, /jsx/)
  } finally {
    if (before === undefined) delete globalThis[marker]
    else globalThis[marker] = before
  }
})

test('the register module installs the hooks so this process can import a .tsx file', async () => {
  const savedOptions = process.env.NODE_OPTIONS
  const dir = fs.mkdtempSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'cli-hooks-'))
  try {
    await import('../vereino-cli-module-hooks-register.mjs')
    assert.match(process.env.NODE_OPTIONS, /--import=file:.*vereino-cli-module-hooks-register\.mjs/)
    const file = path.join(dir, 'widget.tsx')
    fs.writeFileSync(file, 'export const size: number = 2\nexport const el = <span />\n')
    const mod = await import(pathToFileURL(file).href)
    assert.equal(mod.size, 2)
    assert.equal(typeof mod.el, 'object')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
    if (savedOptions === undefined) delete process.env.NODE_OPTIONS
    else process.env.NODE_OPTIONS = savedOptions
  }
})
