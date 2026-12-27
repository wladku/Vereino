// The tenant deny probe (#1744): a QA-only process that boots the app the way the `mercato` CLI does and registers
// fixture entries of the generic deny seams of the foundation (`registerTenantPrefixDeny`, `registerFeatureDeny`),
// which the running app — where no optional package registers any — cannot. It then
//   - calls the real API catch-all (`src/app/api/[...slug]/route.ts`) in this process with each caller's bearer token,
//     with a fixture `apiRequestGuard` registered in every container (it answers 403 to a request carrying
//     `x-qa-guard: on`), so the order "prefix deny, then the route's checks, then the guard" is observable;
//   - runs the foundation's own CLI commands (`acl-deny status`, `sync-role-acls-if-changed --force`) and the
//     `club_core create-club` command in this process, so the feature deny strips the fixture tenant's ACLs.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/tenant-deny-probe/probe.mjs '<json>'
//   input: { steps: [ ... ] }, one of
//     { op: 'prefixDeny', allowedTenantId }                 registers the fixture prefix entries (see `PREFIX_ENTRIES`)
//     { op: 'api', path, token, guard? }                    GET through the catch-all: `{ status }`
//     { op: 'featureDeny', feature, tenantIds }             registers the fixture feature deny for those tenants only
//     { op: 'featureDenyTenants', tenantIds?, exceptTenantIds? }  changes the tenants it applies to: the listed ones, or
//                                                           every tenant but the listed ones (a club created next)
//     { op: 'cli', module, args }                           runs a CLI command here: `{ lines }` (its JSON stdout lines)
//     { op: 'sql', sql, params }                            a read for the assertions: `{ rows }`
//   the last stdout line is the JSON result `{ outputs }`.
import '../app-boot-hooks.mjs'
import fs from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { asValue } from 'awilix'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot, compileAppSourceFile } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
const bootstrapData = await bootstrapFromAppRoot(process.cwd())
// As the `mercato` bin does: the commands this probe runs (and `auth sync-role-acls` they call) read the CLI registry.
const { registerCliModules } = await import('@open-mercato/shared/modules/registry')
registerCliModules(bootstrapData.modules)
const di = await import('@open-mercato/shared/lib/di/container')
const { commandRegistry } = await import('@open-mercato/shared/lib/commands')

// The bundles carry their own copy of the modules' commands, which the bootstrap already registered: in this process a
// registration replaces the handler of the same id instead of failing as a duplicate (as in the other probes).
const register = commandRegistry.register
commandRegistry.register = (handler) => {
  commandRegistry.unregister(handler?.id)
  return register.call(commandRegistry, handler)
}
// The API catch-all bootstraps again when it loads: its command loaders are the ones the probe's bootstrap registered,
// so a loader whose key is already registered is skipped instead of failing as a duplicate.
const registerLoaders = commandRegistry.registerLoaders
commandRegistry.registerLoaders = (loaders) => {
  const fresh = (loaders ?? []).filter(
    (loader) => !loader.key || !commandRegistry.fallbackLoadersByModule?.get(loader.moduleId)?.has(loader.key),
  )
  return registerLoaders.call(commandRegistry, fresh)
}

async function load(relative) {
  const source = path.join(process.cwd(), 'src', relative)
  // Under the app root, so the bundle's package imports resolve from the app's `node_modules`.
  const outFile = path.join(
    process.cwd(),
    'node_modules',
    '.cache',
    'vereino-probe',
    `tenant-deny-${relative.replace(/[\\/.[\]]/g, '_')}.mjs`,
  )
  return import(pathToFileURL(await compileAppSourceFile(source, { appRoot: process.cwd(), outFile })).href)
}

// The registry lives on `globalThis`, so this copy of the library and the copies inside the bundles share it.
const deny = await load('modules/foundation/lib/tenant-deny.ts')
let catchAll = null

function addGuardRegistrar() {
  di.registerDiRegistrars([
    ...di.getDiRegistrars(),
    (container) => {
      container.register(
        'apiRequestGuard',
        asValue(async ({ request }) =>
          request.headers.get('x-qa-guard') === 'on'
            ? new Response(JSON.stringify({ error: 'qa guard' }), { status: 403 })
            : null,
        ),
      )
    },
  ])
}

// The catch-all bundle leaves two things to plain Node that only a Next.js build resolves: the bare `next/*` entries
// and subpaths (the package has no `exports` map) and the workspace packages (`@vereino/*`), which ship TypeScript sources. Installed
// only before the catch-all is loaded, after the bootstrap, in this thread: `next/*` maps to its file, a workspace
// `.ts`/`.tsx` file (with its extensionless relative imports) is transpiled by esbuild on load, and a stylesheet is empty.
function installCatchAllHooks() {
  const esbuild = createRequire(path.join(process.cwd(), 'package.json'))('esbuild')
  const workspaceRoot = path.resolve(process.cwd(), '..')
  const isWorkspaceSource = (file) =>
    file.startsWith(workspaceRoot) && !file.includes(`${path.sep}node_modules${path.sep}`)
  registerHooks({
    resolve(specifier, context, next) {
      if (/^next\/[a-z-]+$/.test(specifier)) return next(`${specifier}.js`, context)
      const parent = context.parentURL?.startsWith('file:') ? fileURLToPath(context.parentURL) : null
      if (parent && isWorkspaceSource(parent) && specifier.startsWith('.') && !path.extname(specifier)) {
        const base = path.resolve(path.dirname(parent), specifier)
        for (const candidate of [
          `${base}.ts`,
          `${base}.tsx`,
          path.join(base, 'index.ts'),
          path.join(base, 'index.tsx'),
        ]) {
          if (fs.existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true }
        }
      }
      return next(specifier, context)
    },
    load(url, context, next) {
      // Stylesheets mean nothing on the server path the probe calls.
      if (/\.css$/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }
      if (url.startsWith('file:') && /\.tsx?$/.test(url)) {
        const file = fileURLToPath(url)
        if (isWorkspaceSource(file)) {
          const { code } = esbuild.transformSync(fs.readFileSync(file, 'utf8'), {
            loader: file.endsWith('.tsx') ? 'tsx' : 'ts',
            format: 'esm',
            jsx: 'automatic',
            sourcefile: file,
          })
          return { format: 'module', source: code, shortCircuit: true }
        }
      }
      return next(url, context)
    },
  })
}

let featureTenants = new Set()
let featureExcept = null

async function captureStdout(run) {
  const lines = []
  const write = process.stdout.write.bind(process.stdout)
  process.stdout.write = (chunk, ...rest) => {
    lines.push(...String(chunk).split(/\r?\n/).filter(Boolean))
    const callback = rest.find((item) => typeof item === 'function')
    if (callback) callback()
    return true
  }
  try {
    await run()
  } finally {
    process.stdout.write = write
  }
  return lines
}

const CLI_FILES = { foundation: 'modules/foundation/cli.ts', club_core: 'modules/club_core/cli.ts' }

async function runStep(step) {
  switch (step.op) {
    case 'prefixDeny': {
      // Two entries that compose: the first closes a whole module's API and panel pages to every tenant but one, the
      // second closes one sub-prefix to everybody.
      deny.registerTenantPrefixDeny({
        id: 'qa_fixture.module',
        apiPrefixes: ['/api/people'],
        pagePrefixes: ['/backend/people'],
        allows: async ({ auth, container }) => Boolean(container) && auth?.tenantId === step.allowedTenantId,
      })
      deny.registerTenantPrefixDeny({
        id: 'qa_fixture.closed',
        apiPrefixes: ['/api/people/role-assignments'],
        pagePrefixes: [],
        allows: async () => false,
      })
      return { registered: deny.tenantPrefixDenies().map((entry) => entry.id) }
    }
    case 'api': {
      if (!catchAll) {
        installCatchAllHooks()
        catchAll = await load('app/api/[...slug]/route.ts')
        // After the bundle's own bootstrap, so its registrar list does not replace the fixture guard.
        addGuardRegistrar()
      }
      const url = `http://localhost${step.path}`
      const headers = { authorization: `Bearer ${step.token}` }
      if (step.guard) headers['x-qa-guard'] = 'on'
      const slug = new URL(url).pathname.replace(/^\/api\//, '').split('/')
      // A `NextRequest`, as Next.js hands the route: the 0.11.0 catch-all's admission reads `nextUrl` and `cookies` (#1930).
      const { NextRequest } = await import('next/server.js')
      const response = await catchAll.GET(new NextRequest(url, { method: 'GET', headers }), {
        params: Promise.resolve({ slug }),
      })
      return { status: response.status }
    }
    case 'featureDeny': {
      featureTenants = new Set(step.tenantIds)
      featureExcept = null
      deny.registerFeatureDeny({
        id: 'qa_fixture.features',
        features: [step.feature],
        appliesToTenant: async (tenantId) =>
          featureExcept ? !featureExcept.has(tenantId) : featureTenants.has(tenantId),
      })
      return { registered: deny.featureDenies().map((entry) => entry.id) }
    }
    case 'featureDenyTenants': {
      featureTenants = new Set(step.tenantIds ?? [])
      featureExcept = step.exceptTenantIds ? new Set(step.exceptTenantIds) : null
      return { tenants: [...featureTenants] }
    }
    case 'cli': {
      const commands = (await load(CLI_FILES[step.module])).default
      const command = commands.find((entry) => entry.command === step.args[0])
      if (!command) throw new Error(`[probe] no command ${step.module} ${step.args[0]}`)
      const lines = await captureStdout(() => command.run(step.args.slice(1)))
      // Open Mercato 0.11.0 writes its pino log records (`{"level":30,"time":…,"msg":…}`) to stdout too: keep the
      // command's own JSON lines only.
      const parsed = lines.filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
      return { lines: parsed.filter((line) => !(typeof line.level === 'number' && 'msg' in line && 'time' in line)) }
    }
    case 'sql': {
      const container = await di.createRequestContainer()
      return {
        rows: await container
          .resolve('em')
          .fork()
          .execute(step.sql, step.params ?? []),
      }
    }
    default:
      throw new Error(`[probe] unknown step ${step.op}`)
  }
}

const outputs = []
for (const step of input.steps ?? []) outputs.push(await runStep(step))
process.stdout.write(`\n${JSON.stringify({ outputs })}\n`, () => process.exit(0))
