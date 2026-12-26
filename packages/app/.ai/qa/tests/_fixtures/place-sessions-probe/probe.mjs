// The place sessions probe (#1781): a QA-only process that boots the app the way the `mercato` CLI does and reads the
// sessions on a set of places through the DI read service `activities.placeSessions`
// (`plannedSessions(scope, placeIds, window, undefined, options)`), as an optional module (facilities, an Enterprise
// module) does. The scope comes only from the input's club, never from a session or place row.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/place-sessions-probe/probe.mjs '<json>'
//   input: { tenantId, organizationId, placeIds, start, end, include? } — `include` absent means the default read (no
//   options argument at all); the last stdout line is the JSON result `{ items }` (dates as ISO strings).
import '../app-boot-hooks.mjs'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const container = await di.createRequestContainer()
const scope = { tenantId: input.tenantId, organizationId: input.organizationId }
const window = { start: new Date(input.start), end: new Date(input.end) }
const service = container.resolve('activities.placeSessions')
const items = Array.isArray(input.include)
  ? await service.plannedSessions(scope, input.placeIds, window, undefined, { include: input.include })
  : await service.plannedSessions(scope, input.placeIds, window)

process.stdout.write(`\n${JSON.stringify({ items })}\n`, () => process.exit(0))
