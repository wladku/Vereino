// The collector seams probe (ISSUE-1860; D-067 PC-5, PC-6, PC-7): a QA-only process that boots the app the way the
// `mercato` CLI does and calls the generic DI seams directly in a club's scope, the way a consuming module would —
// they have no route of their own:
//
//   { op: 'collect', calls: [<payments.externalCollections.record input>, …] }
//     → { outcomes: [{ ok: true, result } | { ok: false, status, code }] } — the calls run concurrently, each from its
//       own request container, so they race on the charge's row lock;
//   { op: 'charges', groupIds, period } → { items }: `payments.chargesOfGroups.chargesOfGroups`;
//   { op: 'names', groupIds, onDate } → { names }: `groups.activeParticipantNames.activeParticipantNames`;
//   { op: 'stored', paymentIds } → { rows }: the raw collector columns, to check the label is encrypted at rest.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/collector-seams-probe/probe.mjs
// '<json>' with { tenantId, organizationId, op, … }; the last stdout line is the JSON result.
import '../app-boot-hooks.mjs'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const scope = { tenantId: input.tenantId, organizationId: input.organizationId }

let result
if (input.op === 'collect') {
  const containers = await Promise.all(input.calls.map(() => di.createRequestContainer()))
  const settled = await Promise.allSettled(
    input.calls.map((call, index) => containers[index].resolve('payments.externalCollections').record(scope, call)),
  )
  result = {
    outcomes: settled.map((outcome) =>
      outcome.status === 'fulfilled'
        ? { ok: true, result: outcome.value }
        : {
            ok: false,
            status: outcome.reason?.status ?? null,
            code: outcome.reason?.body?.code ?? outcome.reason?.code ?? null,
            message: outcome.reason?.status ? null : String(outcome.reason?.message ?? outcome.reason),
          },
    ),
  }
} else if (input.op === 'charges') {
  const container = await di.createRequestContainer()
  const items = await container.resolve('payments.chargesOfGroups').chargesOfGroups(scope, input.groupIds, input.period)
  result = { items }
} else if (input.op === 'names') {
  const container = await di.createRequestContainer()
  const names = await container
    .resolve('groups.activeParticipantNames')
    .activeParticipantNames(scope, input.groupIds, input.onDate)
  result = { names }
} else if (input.op === 'stored') {
  const container = await di.createRequestContainer()
  const rows = await container
    .resolve('em')
    .fork()
    .getConnection()
    .execute(
      `select id, collector_type, collector_id, collector_label, origin, receipt_number, collected_by_person_id,
              reverses_payment_id
         from payments_payments where tenant_id = ? and organization_id = ? and id = any(?::uuid[])`,
      [scope.tenantId, scope.organizationId, `{${input.paymentIds.join(',')}}`],
    )
  result = { rows }
} else {
  throw new Error(`[internal] unknown probe op ${String(input.op)}`)
}

process.stdout.write(`\n${JSON.stringify(result)}\n`, () => process.exit(0))
