// The payments hand-over probe (#1718): a QA-only process that boots the app the way the `mercato` CLI does and runs
// `payments.orders.hand_over` in the context a worker or subscriber passes to a command (foundation
// `jobCommandContext`: no session, the system actor, the job's organization) — no route builds such a context.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/payments-hand-over-probe/probe.mjs '<json>'
//   input: { tenantId, organizationId, calls: { id, groupId, confirmUnpaid? }[] } — each call runs in the job context
//   of that scope; the last stdout line is the JSON result `{ results: { ok, status, code, unpaid }[] }`.
import '../app-boot-hooks.mjs'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const container = await di.createRequestContainer()
const commandBus = container.resolve('commandBus')
const jobContext = {
  container,
  auth: null,
  organizationScope: {
    selectedId: input.organizationId,
    filterIds: [input.organizationId],
    allowedIds: [input.organizationId],
    tenantId: input.tenantId,
  },
  selectedOrganizationId: input.organizationId,
  organizationIds: [input.organizationId],
  systemActor: true,
}

const results = []
for (const call of input.calls ?? []) {
  try {
    const done = await commandBus.execute('payments.orders.hand_over', { input: call, ctx: jobContext })
    results.push({ ok: true, status: 200, code: null, unpaid: done.result.remaining > 0 })
  } catch (caught) {
    results.push({
      ok: false,
      status: caught?.status ?? null,
      code: caught?.body?.code ?? String(caught?.message ?? caught),
      unpaid: null,
    })
  }
}
process.stdout.write(`\n${JSON.stringify({ results })}\n`, () => process.exit(0))
