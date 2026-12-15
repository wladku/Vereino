// Node module hooks for every `yarn mercato` process (#1374).
//
// The platform CLI bundles each generated registry with esbuild and leaves every bare package import external
// (`@open-mercato/shared/lib/bootstrap/dynamicLoader`). `bootstrap-registrations.generated.ts` imports the frontend and
// backend route manifests, whose lazy `import()` of the app's own pages (`../../src/modules/<id>/frontend|backend/**`)
// esbuild inlines; the pages' external imports (`@vereino/ui`, `next/navigation`, `@open-mercato/ui/**`) are hoisted to
// the top of the bundle, so plain Node loads them as soon as the registry loads. Two of them fail there:
//   - `@vereino/ui` re-exports `.tsx` components, and Node strips types from `.ts` only
//     (`ERR_UNKNOWN_FILE_EXTENSION ".tsx"`);
//   - packages without an `exports` map are imported by extensionless subpaths such as `next/navigation`, which Node's
//     ESM resolver does not complete (`ERR_MODULE_NOT_FOUND`).
// The loader then logs "Failed to load generated registry, continuing without its entries" and the process runs without
// the notification delivery strategies and channels the registry carries: the worker delivered no notification e-mail.
//
// These hooks change nothing that Node already loads: the resolve hook only retries a failed extensionless bare subpath
// with `.js` (what the bundler and Next resolve it to), and the load hook only compiles `.tsx` files, which Node refuses.
// The overlay sources are the other exception (#1629): a file of the overlaid Enterprise package (`packages/enterprise/`)
// imports the public foundation helpers as `@/modules/foundation`, and the app files it reaches import `./x` without an
// extension and use TypeScript that Node's type stripping refuses. For importers in `packages/enterprise/` and
// `packages/app/src/` (outside `node_modules`) the resolve hook maps `@/` like the app's tsconfig paths and completes
// extensionless paths, and the load hook compiles their `.ts` files; no public CLI command loads such a file natively.
// One more deliberate exception (#1568): the CLI's `lib/db/index.js` resolves to `vereino-cli-db-overlay.mjs`, which runs the
// original db commands unchanged unless a module of an overlaid source package (`@vereino/enterprise`) is enabled.
// `vereino-cli-module-hooks-register.mjs` installs them; `mercato-cli.mjs` imports it, and `NODE_OPTIONS` carries it to
// the processes the CLI spawns (`server start` starts the queue worker and the scheduler with `node <mercato bin>`).
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const INSTALLED = Symbol.for('vereino.cliModuleHooks.installed')
const TSX_FILE = /\.tsx$/
const TS_FILE = /(?<!\.d)\.ts$/
const SCHEME = /^[a-z][a-z0-9+.-]*:/i

/** Whether a specifier names a file inside a package without an extension, such as `next/navigation`. */
export function isExtensionlessBareSubpath(specifier) {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('#')) return false
  if (SCHEME.test(specifier)) return false
  const segments = specifier.split('/')
  const nameLength = specifier.startsWith('@') ? 2 : 1
  if (segments.length <= nameLength) return false
  const last = segments[segments.length - 1]
  return last !== '' && !last.includes('.')
}

/** Resolves like Node; a bare extensionless subpath that Node cannot find is retried with `.js`. */
export function resolveHook(specifier, context, nextResolve) {
  try {
    return nextResolve(specifier, context)
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !isExtensionlessBareSubpath(specifier)) throw error
    try {
      return nextResolve(`${specifier}.js`, context)
    } catch {
      throw error
    }
  }
}

/** The platform CLI's `lib/db/index.js`, which every `db` command and `init` import (`vereino-cli-db-overlay.mjs`). */
export const CLI_DB_INDEX = /\/@open-mercato\/cli\/dist\/lib\/db\/index\.js$/

/** The module that wraps the CLI's db commands for modules of an overlaid source package (#1568). */
export const CLI_DB_OVERLAY_URL = new URL('./vereino-cli-db-overlay.mjs', import.meta.url).href

/** The app package (`packages/app/`), the root of its `@/*` tsconfig paths. */
export const APP_ROOT_URL = new URL('../', import.meta.url).href

/** The overlaid Enterprise package (`packages/enterprise/`; enterprise package spec DD-E02, `scripts/enterprise-overlay.mjs`). */
export const ENTERPRISE_ROOT_URL = new URL('../../enterprise/', import.meta.url).href

/** The suffixes tried after an extensionless source path, in the order TypeScript's `bundler` resolution tries them. */
export const SOURCE_SUFFIXES = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx', '/index.js', '/index.mjs']

/** Errors Node raises for a relative path TypeScript would complete (no extension, or a folder with an index). */
const INCOMPLETE_PATH_ERRORS = new Set(['ERR_MODULE_NOT_FOUND', 'ERR_UNSUPPORTED_DIR_IMPORT'])

/** Whether a URL names an existing regular file. */
export function isFileUrl(url) {
  try {
    return fs.statSync(fileURLToPath(url)).isFile()
  } catch {
    return false
  }
}

/** The first file `base` names with one of `SOURCE_SUFFIXES`, as a URL, or null. */
export function completeSourcePath(base, isFile = isFileUrl) {
  const stem = base.replace(/\/$/, '')
  for (const suffix of SOURCE_SUFFIXES) {
    if (isFile(`${stem}${suffix}`)) return `${stem}${suffix}`
  }
  return null
}

/**
 * Whether `parentURL` is a source file the CLI loads natively only in the Enterprise overlay: a file of the overlaid
 * package (`packages/enterprise/`) or a file of `packages/app/src/` that it imports (`@/modules/foundation` and what that
 * imports), never one inside `node_modules`.
 */
export function isOverlaySourceImporter(
  parentURL,
  { appRootUrl = APP_ROOT_URL, enterpriseRootUrl = ENTERPRISE_ROOT_URL } = {},
) {
  if (typeof parentURL !== 'string' || parentURL.includes('/node_modules/')) return false
  return parentURL.startsWith(enterpriseRootUrl) || parentURL.startsWith(new URL('src/', appRootUrl).href)
}

/**
 * Resolution of the app's tsconfig paths and TypeScript's extensionless paths for an overlay source importer
 * (`isOverlaySourceImporter`), which plain Node does not know (#1629):
 *   - `@/.mercato/*` resolves under the app, every other `@/*` under `packages/app/src/`, completed by `SOURCE_SUFFIXES`;
 *   - a relative specifier Node cannot load (no extension, a folder) is retried completed by `SOURCE_SUFFIXES`.
 * Everything else, and every other importer, resolves as before; when no candidate exists Node's own error stands.
 */
export function createSourcePathResolver({
  appRootUrl = APP_ROOT_URL,
  enterpriseRootUrl = ENTERPRISE_ROOT_URL,
  isFile = isFileUrl,
} = {}) {
  return function resolveSourcePath(specifier, context, nextResolve) {
    if (!isOverlaySourceImporter(context.parentURL, { appRootUrl, enterpriseRootUrl })) return null
    if (specifier.startsWith('@/')) {
      const rest = specifier.slice(2)
      const base = new URL(rest, rest.startsWith('.mercato/') ? appRootUrl : new URL('src/', appRootUrl)).href
      const file = completeSourcePath(base, isFile)
      return file ? nextResolve(file, context) : null
    }
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) return null
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (!INCOMPLETE_PATH_ERRORS.has(error?.code)) throw error
      const file = completeSourcePath(new URL(specifier, context.parentURL).href, isFile)
      if (!file) throw error
      return nextResolve(file, context)
    }
  }
}

/**
 * `resolveHook`, the overlay source paths of `createSourcePathResolver` (`sourcePaths` are its options), and the CLI's
 * `lib/db/index.js` resolved to `dbOverlayUrl` for every importer but that module itself; the original URL goes to
 * `state[Symbol.for('vereino.cliDbOverlay.originalIndexUrl')]` for it to import.
 */
export function createResolveHook({ dbOverlayUrl = CLI_DB_OVERLAY_URL, state = globalThis, sourcePaths = {} } = {}) {
  const resolveSourcePath = createSourcePathResolver(sourcePaths)
  return function resolveWithDbOverlay(specifier, context, nextResolve) {
    const sourceFile = resolveSourcePath(specifier, context, nextResolve)
    if (sourceFile) return sourceFile
    const resolved = resolveHook(specifier, context, nextResolve)
    if (!CLI_DB_INDEX.test(resolved.url) || context.parentURL === dbOverlayUrl) return resolved
    state[Symbol.for('vereino.cliDbOverlay.originalIndexUrl')] = resolved.url
    return { url: dbOverlayUrl, shortCircuit: true }
  }
}

/** A decorator at the start of a line (`@Entity({`, `@Property(...)`): a file Node's type stripping cannot load. */
export const DECORATOR_LINE = /^[ \t]*@[A-Za-z_$][\w$.]*[ \t]*(\(|$)/m

/**
 * A load hook that compiles `.tsx` files, `.ts` files with decorators outside `node_modules` (the entities of a
 * module from an overlaid source package such as `@vereino/enterprise`, which the CLI imports natively; #1568) and every
 * `.ts` file of the overlay sources (`isOverlaySourceImporter`, `sourcePaths` are its options: the app code they import
 * uses TypeScript that Node's type stripping refuses, such as parameter properties and type-only named imports; #1629), with
 * `transformTsx(source, filePath, loader)`, and passes every other URL on.
 */
export function createLoadHook({ transformTsx, readFile, sourcePaths = {} }) {
  return function loadHook(url, context, nextLoad) {
    if (!url.startsWith('file:')) return nextLoad(url, context)
    const filePath = fileURLToPath(url)
    if (TSX_FILE.test(filePath)) {
      return { format: 'module', source: transformTsx(readFile(filePath), filePath), shortCircuit: true }
    }
    if (!TS_FILE.test(filePath) || filePath.split(/[\\/]/).includes('node_modules')) return nextLoad(url, context)
    const source = readFile(filePath)
    if (!DECORATOR_LINE.test(source) && !isOverlaySourceImporter(url, sourcePaths)) return nextLoad(url, context)
    return { format: 'module', source: transformTsx(source, filePath, 'ts'), shortCircuit: true }
  }
}

/**
 * Compiles TSX (or, with `loader` `ts`, TypeScript with legacy decorators, as the CLI's own TypeScript loader does:
 * `experimentalDecorators`, no `useDefineForClassFields`) to ESM with the esbuild the platform's CLI already uses,
 * loaded on the first file only.
 */
export function createTsxTransform(loadEsbuild) {
  let esbuild = null
  return function transformTsx(source, filePath, loader = 'tsx') {
    esbuild ??= loadEsbuild()
    const options = { format: 'esm', sourcefile: filePath, sourcemap: 'inline' }
    if (loader === 'ts') {
      return esbuild.transformSync(source, {
        ...options,
        loader: 'ts',
        tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
      }).code
    }
    return esbuild.transformSync(source, { ...options, loader: 'tsx', jsx: 'automatic' }).code
  }
}

/** Loads esbuild as resolved from this app (a dependency of `@open-mercato/shared`, which compiles the registries). */
export function loadEsbuild(fromUrl = import.meta.url) {
  return createRequire(fromUrl)('esbuild')
}

/** `NODE_OPTIONS` with `--import=<preloadUrl>` appended once. */
export function withPreload(nodeOptions, preloadUrl) {
  const flag = `--import=${preloadUrl}`
  const current = (nodeOptions ?? '').trim()
  if (current.split(/\s+/).includes(flag)) return current
  return current ? `${current} ${flag}` : flag
}

/** The module that installs the hooks; preloaded with `--import` into every `mercato` process. */
export const CLI_MODULE_HOOKS_PRELOAD_URL = new URL('./vereino-cli-module-hooks-register.mjs', import.meta.url).href

/**
 * The environment entries that preload the hooks into a `mercato` process started with plain `node <mercato bin>`
 * rather than `mercato-cli.mjs`: the `yarn dev` runtime (`dev-runtime.mjs`, `dev.mjs`) spawns the CLI that way (#1412).
 */
export function cliModuleHooksEnv(env, preloadUrl = CLI_MODULE_HOOKS_PRELOAD_URL) {
  return { NODE_OPTIONS: withPreload(env.NODE_OPTIONS, preloadUrl) }
}

/**
 * Registers the hooks once per process and hands them to child processes through `NODE_OPTIONS`.
 * Returns false when this Node has no synchronous `registerHooks` (before 22.15) or the hooks are already in place.
 */
export function installCliModuleHooks({
  registerHooks,
  env,
  preloadUrl,
  readFile,
  esbuildLoader = loadEsbuild,
  state = globalThis,
}) {
  if (typeof registerHooks !== 'function' || state[INSTALLED]) return false
  registerHooks({
    resolve: createResolveHook({ state }),
    load: createLoadHook({ transformTsx: createTsxTransform(esbuildLoader), readFile }),
  })
  state[INSTALLED] = true
  env.NODE_OPTIONS = withPreload(env.NODE_OPTIONS, preloadUrl)
  return true
}
