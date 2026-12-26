// The club access state probe (#1953): a QA-only process that boots the app the way the `mercato` CLI does and runs
// `club_core.access_state.set` in the context a writer's club job passes to it (foundation `jobCommandContext`: no
// session, the system actor, the club's organization) — no route sets a club's access state, and no writer sends every
// value the command accepts yet (a `payment_overdue` restriction).
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/access-state-probe/probe.mjs '<json>'
//   input: { tenantId, organizationId, input } — `input` is the command's input (`source`, `state`, `notify`); the last
//   stdout line is the JSON result `{ ok, changed, notices, status, code }`.
const payload = JSON.parse(process.argv[2] ?? '{}')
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
    selectedId: payload.organizationId,
    filterIds: [payload.organizationId],
    allowedIds: [payload.organizationId],
    tenantId: payload.tenantId,
  },
  selectedOrganizationId: payload.organizationId,
  organizationIds: [payload.organizationId],
  systemActor: true,
}

let result
try {
  const done = await commandBus.execute('club_core.access_state.set', { input: payload.input, ctx: jobContext })
  result = {
    ok: true,
    changed: done.result.changed,
    notices: done.result.notices.map((notice) => ({ kind: notice.kind, recipients: notice.recipients })),
    status: 200,
    code: null,
  }
} catch (caught) {
  result = {
    ok: false,
    changed: null,
    notices: [],
    status: caught?.status ?? null,
    code: caught?.body?.code ?? String(caught?.message ?? caught),
  }
}
process.stdout.write(`\n${JSON.stringify(result)}\n`, () => process.exit(0))
