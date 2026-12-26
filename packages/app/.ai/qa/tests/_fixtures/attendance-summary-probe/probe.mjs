// The attendance summary probe (#1646): a QA-only process that boots the app the way the `mercato` CLI does, resolves
// the DI read service `activitiesAttendanceSummary` from a request container and calls `sessions` once per given call,
// each in its own club scope — the way another module would, with the scope of its own request and never one taken
// from the query. One boot serves every call of a test.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/attendance-summary-probe/probe.mjs '<json>'
//   input: { calls: [{ tenantId, organizationId, query: { groupIds, from, to, named? } }] } — the last stdout line is
//   the JSON result `{ registered, results: [{ ok, sessions, status, code }] }`, in the order of the calls.
import '../app-boot-hooks.mjs'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const TOKEN = 'activitiesAttendanceSummary'

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const registered = (await di.createRequestContainer()).hasRegistration(TOKEN)
const results = []
for (const call of input.calls ?? []) {
  const container = await di.createRequestContainer()
  try {
    const sessions = await container
      .resolve(TOKEN)
      .sessions({ tenantId: call.tenantId, organizationId: call.organizationId }, call.query)
    results.push({ ok: true, sessions, status: null, code: null })
  } catch (caught) {
    results.push({
      ok: false,
      sessions: null,
      status: caught?.status ?? null,
      code: caught?.body?.code ?? String(caught?.message ?? caught),
    })
  }
}

process.stdout.write(`\n${JSON.stringify({ registered, results })}\n`, () => process.exit(0))
