// The groups directory probe (#1648): a QA-only process that boots the app the way the `mercato` CLI does and reads one
// section's groups through the DI read service `groups.directory` (`listGroups(scope, { sectionIds: [sectionId] })`),
// as an optional module that plans a section's groups would. The scope comes only from the input's club, never from a
// group or section row.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/groups-directory-probe/probe.mjs '<json>'
//   input: { tenantId, organizationId, sectionId } — the last stdout line is the JSON result `{ items }`.
import '../app-boot-hooks.mjs'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const container = await di.createRequestContainer()
const scope = { tenantId: input.tenantId, organizationId: input.organizationId }
const items = await container.resolve('groups.directory').listGroups(scope, { sectionIds: [input.sectionId] })

process.stdout.write(`\n${JSON.stringify({ items })}\n`, () => process.exit(0))
