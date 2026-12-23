// The departure contributor probe (#1410): a QA-only process that boots the app the way the `mercato` CLI does and
// registers, in every container it creates, a departure contributor under `people.departure.qa_departure_probe` — a
// module that is not in `DEPARTURE_CONTRIBUTOR_MODULES`, as an optional module enabled only in some builds would. The
// running app has no such module, so this process calls the real departure routes (preview, then confirm) with the
// caller's bearer token, and the registration applies to their request containers.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/departure-contributor-probe/probe.mjs '<json>'
//   input: { token, personIds, lastDay }
//   the last stdout line is the JSON result `{ preview: { status, body }, depart: { status, body }, calls }`: `calls`
//   lists the probe contributor's calls in order (`preview`, `apply`, `afterCommit:<changes>`), each with the persons
//   and last day it was given; an error body is reduced to its code, never a message or a stack.
import '../app-boot-hooks.mjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { asValue } from 'awilix'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const PROBE_MODULE = 'qa_departure_probe'
const PROBE_TOKEN = `people.departure.${PROBE_MODULE}`
const PROBE_RECORD_ID = '00000000-0000-4000-8000-000000001410'
const ROUTES = {
  preview: 'modules/people/api/departures/preview/route.ts',
  depart: 'modules/people/api/departures/route.ts',
}
const URLS = {
  preview: '/api/people/departures/preview',
  depart: '/api/people/departures',
}

const { bootstrapFromAppRoot, compileAppSourceFile } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')
const { commandRegistry } = await import('@open-mercato/shared/lib/commands')

const calls = []
const seen = (name, subject) => ({ name, personIds: [...subject.personIds], lastDay: subject.lastDay })
/** The fixture contributor: one record per leaving person, ended on the last day; it writes nothing. */
const probeContributor = {
  async preview(_em, subject) {
    calls.push(seen('preview', subject))
    return {
      items: subject.personIds.map((personId) => ({
        module: PROBE_MODULE,
        kind: 'probe_record',
        recordId: PROBE_RECORD_ID,
        personId,
        action: 'end',
        until: subject.lastDay,
        label: { name: 'probe' },
      })),
      warnings: [],
      blockers: [],
    }
  },
  async apply(_em, subject) {
    calls.push(seen('apply', subject))
    return {
      snapshot: { probe: true },
      changes: [{ kind: 'probe_record', recordId: PROBE_RECORD_ID, action: 'updated' }],
    }
  },
  async undo(_em, subject) {
    calls.push(seen('undo', subject))
    return []
  },
  async afterCommit(changes, ctx, undo) {
    calls.push({ name: `afterCommit:${changes.length}`, undo, scoped: Boolean(ctx.tenantId && ctx.organizationId) })
  },
  async hasHistory() {
    return false
  },
}
di.registerDiRegistrars([
  ...di.getDiRegistrars(),
  (container) => {
    container.register(PROBE_TOKEN, asValue(probeContributor))
  },
])

// The route bundles carry their own copy of the module's commands, which the bootstrap already registered: in this
// process a registration replaces the handler of the same id instead of failing as a duplicate.
const register = commandRegistry.register
commandRegistry.register = (handler) => {
  commandRegistry.unregister(handler?.id)
  return register.call(commandRegistry, handler)
}

async function call(op, body) {
  const source = path.join(process.cwd(), 'src', ROUTES[op])
  // Under the app root, so the bundle's package imports resolve from the app's `node_modules`.
  const outFile = path.join(
    process.cwd(),
    'node_modules',
    '.cache',
    'vereino-probe',
    `${ROUTES[op].replace(/[\\/.]/g, '_')}.mjs`,
  )
  const handler = await import(
    pathToFileURL(await compileAppSourceFile(source, { appRoot: process.cwd(), outFile })).href
  )
  const response = await handler.POST(
    new Request(`http://localhost${URLS[op]}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${input.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
  const json = await response.json().catch(() => null)
  const ok = response.status >= 200 && response.status < 300
  return { status: response.status, body: ok ? json : { code: json?.code ?? null } }
}

const subject = { personIds: input.personIds, lastDay: input.lastDay }
const preview = await call('preview', subject)
const depart =
  preview.status === 200 ? await call('depart', { ...subject, previewToken: preview.body.previewToken }) : null

process.stdout.write(`\n${JSON.stringify({ preview, depart, calls })}\n`, () => process.exit(0))
