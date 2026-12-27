// The payments kit orders probe (#1647): a QA-only process that boots the app the way the `mercato` CLI does and
// calls the generic DI read service `payments.kitOrders` directly, the way an optional module resolves it — the
// service has no route of its own. Each call carries a club scope and a raw input.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/payments-kit-orders-probe/probe.mjs '<json>'
//   input: { calls: { scope: { tenantId, organizationId }, input: unknown }[] } — the last stdout line is the JSON
//   result `{ registered, results: KitOrdersResult[] }`.
import '../app-boot-hooks.mjs'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const container = await di.createRequestContainer()
const registered = container.hasRegistration('payments.kitOrders')
const service = container.resolve('payments.kitOrders')
const results = []
for (const call of input.calls ?? []) results.push(await service.listForHandOver(call.scope, call.input))
process.stdout.write(`\n${JSON.stringify({ registered, results })}\n`, () => process.exit(0))
