// The TEST-US09 probe (operator usage statistics spec REQ-US13, DD-US12; #1397): a QA-only process that boots the app
// the way the `mercato` CLI does and runs the `pilot_register:weekly-summary` worker with a given payload, the way the
// queue hands it a job (the scheduled-job scope guard decides whether to trust it). Jobs the worker enqueues go to a
// private local queue (`QUEUE_BASE_DIR`, set by the caller), so the running app's workers never send them. A step may
// change environment variables for its run only. The `summary` step reads the summary dispatch of one week through the
// platform's decrypting read and prints the club names and groups it lists (test clubs only; no address, no person).
//
// Usage (cwd = packages/app): node .ai/qa/tests/_fixtures/usage-weekly-probe/probe.mjs '<json>'
//   input: { steps: [{ op: 'run', payload, env? } | { op: 'summary', key, tenantId, organizationId }] }
//   — the last stdout line is the JSON result.
const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
const bootstrapData = await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')
const { findWithDecryption } = await import('@open-mercato/shared/lib/encryption/find')

const worker = bootstrapData.modules
  .flatMap((module) => module.workers ?? [])
  .find((entry) => entry.id === 'pilot_register:weekly-summary')
if (!worker) throw new Error('[internal] the pilot_register:weekly-summary worker is not registered')

async function withEnv(env, run) {
  const saved = {}
  for (const [key, value] of Object.entries(env ?? {})) {
    saved[key] = process.env[key]
    process.env[key] = value
  }
  try {
    return await run()
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

async function runStep(step) {
  switch (step.op) {
    case 'run': {
      await withEnv(step.env, () =>
        worker.handler(
          { id: 'probe-us09', payload: step.payload, createdAt: new Date().toISOString() },
          { jobId: 'probe-us09', attemptNumber: 1, queueName: worker.queue },
        ),
      )
      return { ok: true }
    }
    case 'summary': {
      const container = await di.createRequestContainer()
      const em = container.resolve('em').fork()
      // The metadata listing is a Map or a plain object depending on the MikroORM version.
      const all = em.getMetadata().getAll()
      const metas = all instanceof Map ? [...all.values()] : Object.values(all)
      const entity = metas.find(
        (entry) => (entry.tableName ?? entry.collection) === 'foundation_dispatches' && entry.class,
      )
      if (!entity) throw new Error('[internal] foundation_dispatches has no entity')
      const scope = { tenantId: step.tenantId, organizationId: step.organizationId }
      const rows = await findWithDecryption(em, entity.class, { ...scope, idempotencyKey: step.key }, {}, scope)
      return {
        dispatches: rows.map((row) => {
          const params = JSON.parse(row.params)
          return {
            templateId: row.templateId,
            isoWeek: params.isoWeek,
            lines: params.lines.map((line) => ({
              clubName: line.clubName,
              group: line.group,
              active7d: line.active7d,
              trend: line.trend,
              sessionsHeld: line.sessionsHeld,
              sessionsAttendance: line.sessionsAttendance,
              quiet: line.quietSince !== null,
            })),
          }
        }),
      }
    }
    default:
      throw new Error(`[internal] unknown probe step ${String(step.op)}`)
  }
}

const outputs = []
let failure = null
try {
  for (const step of input.steps ?? []) outputs.push(await runStep(step))
} catch (error) {
  failure = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}
process.stdout.write(`\n${JSON.stringify({ failure, outputs })}\n`, () => process.exit(0))
