// The "All clubs" failure probe (guardian account spec TEST-GA07, BR-GA9; #1141): a QA-only process that boots the app
// the way the `mercato` CLI does and wraps one module's contributor `account_links.allClubs.<module>` in every
// container it creates, so that it throws for one club (by tenant) and answers as usual for the others — which the
// running app cannot be made to do. It then calls the real `all/actions` and `all/calendar` routes in this process with
// the caller's bearer token on the caller's club address, so the wrap applies to the per-club containers the routes
// create.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR, VEREINO_CLUB_DOMAIN and VEREINO_ACCOUNT_LINKS set):
//   node .ai/qa/tests/_fixtures/all-clubs-probe/probe.mjs '<json>'
//   input: { token, host, module, failTenantId, calendarQuery }
//   the last stdout line is `{ calls, actions: { status, body }, calendar: { status, body } }`: `calls` counts the
//   wrapped contributor's throws.
import '../app-boot-hooks.mjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { asValue } from 'awilix'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const TOKEN = `account_links.allClubs.${input.module}`
const ROUTES = {
  actions: 'modules/account_links/api/all/actions/route.ts',
  calendar: 'modules/account_links/api/all/calendar/route.ts',
}

const { bootstrapFromAppRoot, compileAppSourceFile } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')
const { commandRegistry } = await import('@open-mercato/shared/lib/commands')

let calls = 0
function failing(original) {
  const throwFor = (subject) => {
    if (subject.scope.tenantId !== input.failTenantId) return false
    calls += 1
    return true
  }
  return {
    async actions(subject) {
      if (throwFor(subject)) throw new Error('[probe] the contributor is down')
      return original?.actions ? original.actions(subject) : []
    },
    async calendar(subject, window) {
      if (throwFor(subject)) throw new Error('[probe] the contributor is down')
      return original?.calendar ? original.calendar(subject, window) : []
    },
  }
}
di.registerDiRegistrars([
  ...di.getDiRegistrars(),
  (container) => {
    const original = container.hasRegistration(TOKEN) ? container.resolve(TOKEN) : null
    container.register(TOKEN, asValue(failing(original)))
  },
])

// The route bundles carry their own copy of the modules' commands, which the bootstrap already registered: in this
// process a registration replaces the handler of the same id instead of failing as a duplicate (as in the occupancy
// provider probe).
const register = commandRegistry.register
commandRegistry.register = (handler) => {
  commandRegistry.unregister(handler?.id)
  return register.call(commandRegistry, handler)
}

async function route(op) {
  const source = path.join(process.cwd(), 'src', ROUTES[op])
  const outFile = path.join(
    process.cwd(),
    'node_modules',
    '.cache',
    'vereino-probe',
    `${ROUTES[op].replace(/[\\/.]/g, '_')}.mjs`,
  )
  return import(pathToFileURL(await compileAppSourceFile(source, { appRoot: process.cwd(), outFile })).href)
}

async function get(op, query = '') {
  const handler = await route(op)
  const response = await handler.GET(
    new Request(`http://${input.host}/api/account_links/all/${op}${query}`, {
      headers: { authorization: `Bearer ${input.token}` },
    }),
  )
  return { status: response.status, body: await response.json().catch(() => null) }
}

const actions = await get('actions')
const calendar = await get('calendar', input.calendarQuery ?? '')
process.stdout.write(`\n${JSON.stringify({ calls, actions, calendar })}\n`, () => process.exit(0))
