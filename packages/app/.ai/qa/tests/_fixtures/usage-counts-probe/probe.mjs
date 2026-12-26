// The usage counts probe (#1951): a QA-only process that boots the app the way the `mercato` CLI does and asks every
// registered `clubUsageCounts.<module>` contributor for the counts of one club day, the way the usage statistics' daily
// club job does. The scope comes only from the input, as the club's own job passes it.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/usage-counts-probe/probe.mjs '<json>'
//   input: { runs: [{ tenantId, organizationId, day, timeZone, from, to, rolling }] } — the last stdout line is the
//   JSON result `{ results: [{ <module>: counts | null }] }` (null: the module registers no contributor).
const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const MODULES = ['people', 'activities', 'communication', 'payments', 'groups', 'facilities']

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const results = []
for (const run of input.runs ?? []) {
  const container = await di.createRequestContainer()
  const em = container.resolve('em')
  const scope = { tenantId: run.tenantId, organizationId: run.organizationId }
  const request = {
    day: run.day,
    timeZone: run.timeZone,
    from: new Date(run.from),
    to: new Date(run.to),
    runAt: new Date(),
    rolling: run.rolling,
  }
  const counts = {}
  for (const moduleId of MODULES) {
    const token = `clubUsageCounts.${moduleId}`
    counts[moduleId] = container.hasRegistration(token)
      ? await container.resolve(token).count(em.fork(), scope, request)
      : null
  }
  results.push(counts)
}

process.stdout.write(`\n${JSON.stringify({ results })}\n`, () => process.exit(0))
