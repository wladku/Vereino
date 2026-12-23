// The SZSP dictionary probe (TEST-SZ10, #1306): a QA-only process that boots the app the way the `mercato` CLI does and
// puts a club's SZSP dictionary back to an earlier published default, as a club certified before that default changed
// was seeded. No route deletes entries, so the test cannot build that state through the API. It deletes the club's
// rows of `activities_szsp_event_types` and inserts the given entries, in the club's scope only.
//
// Usage (cwd = packages/app): node .ai/qa/tests/_fixtures/szsp-dictionary-probe/probe.mjs '<json>'
//   input: { tenantId, organizationId, entries: [{ code, label, parentCode, billable, kind, topic, isActive, position }] }
//   the last stdout line is the JSON result `{ inserted }`.
import '../app-boot-hooks.mjs'
import { randomUUID } from 'node:crypto'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!input.tenantId || !input.organizationId || !Array.isArray(input.entries)) {
  throw new Error('[internal] the SZSP dictionary probe needs tenantId, organizationId and entries')
}

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const container = await di.createRequestContainer()
const em = container.resolve('em').fork()
const scope = [input.tenantId, input.organizationId]
let inserted = 0
await em.transactional(async (tx) => {
  await tx.execute('delete from "activities_szsp_event_types" where tenant_id = ? and organization_id = ?', scope)
  const now = new Date()
  for (const item of input.entries) {
    await tx.execute(
      `insert into "activities_szsp_event_types" ("id", "tenant_id", "organization_id", "created_at", "updated_at", "code", "label", "parent_code", "billable", "kind", "topic", "is_active", "position")
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        ...scope,
        now,
        now,
        item.code,
        item.label,
        item.parentCode ?? null,
        item.billable,
        item.kind,
        item.topic ?? null,
        item.isActive ?? true,
        item.position,
      ],
    )
    inserted += 1
  }
})
process.stdout.write(`\n${JSON.stringify({ inserted })}\n`, () => process.exit(0))
