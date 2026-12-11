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
// `vereino-cli-module-hooks-register.mjs` installs them; `mercato-cli.mjs` imports it, and `NODE_OPTIONS` carries it to
// the processes the CLI spawns (`server start` starts the queue worker and the scheduler with `node <mercato bin>`).
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const INSTALLED = Symbol.for('vereino.cliModuleHooks.installed')
const TSX_FILE = /\.tsx$/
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

/** A load hook that compiles `.tsx` files with `transformTsx(source, filePath)` and passes every other URL on. */
export function createLoadHook({ transformTsx, readFile }) {
  return function loadHook(url, context, nextLoad) {
    if (!url.startsWith('file:')) return nextLoad(url, context)
    const filePath = fileURLToPath(url)
    if (!TSX_FILE.test(filePath)) return nextLoad(url, context)
    return { format: 'module', source: transformTsx(readFile(filePath), filePath), shortCircuit: true }
  }
}

/** Compiles TSX to ESM with the esbuild the platform's CLI already uses, loaded on the first `.tsx` file only. */
export function createTsxTransform(loadEsbuild) {
  let esbuild = null
  return function transformTsx(source, filePath) {
    esbuild ??= loadEsbuild()
    return esbuild.transformSync(source, {
      loader: 'tsx',
      format: 'esm',
      jsx: 'automatic',
      sourcefile: filePath,
      sourcemap: 'inline',
    }).code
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
    resolve: resolveHook,
    load: createLoadHook({ transformTsx: createTsxTransform(esbuildLoader), readFile }),
  })
  state[INSTALLED] = true
  env.NODE_OPTIONS = withPreload(env.NODE_OPTIONS, preloadUrl)
  return true
}
