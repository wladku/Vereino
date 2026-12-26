// The extra data export contributor probe (#1409): a QA-only process that boots the app the way the `mercato` CLI
// does and registers, in every container it creates, a contributor `people.dataExport.qa_fixture` for a module that is
// not in `DATA_EXPORT_CONTRIBUTOR_MODULES` — which the running app, whose modules never register such a token, cannot.
// It then calls the real export route (`GET /api/people/persons/{id}/data-export`) in this process with the caller's
// bearer token, so the registration applies to its request container.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/data-export-contributor-probe/probe.mjs '<json>'
//   input: { token, personId, steps: [{ contributor: 'fixture' | 'throwing' }] }
//   the fixture contributor returns one section `qa_fixture_rows` claiming `module: 'people'` (the export must name it
//   `qa_fixture`), one row carrying the subject it was given and a free-text `note` listed in `reviewFields`, and one
//   actor count; the throwing one throws.
//   the last stdout line is the JSON result `{ steps: [{ calls, status, body }] }`: `calls` is how often the contributor
//   ran, `body` the document of a 200, else null (an error body is never echoed).
import '../app-boot-hooks.mjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { asValue } from 'awilix'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const TOKEN = 'people.dataExport.qa_fixture'
const ROUTE = 'modules/people/api/persons/[id]/data-export/route.ts'

const { bootstrapFromAppRoot, compileAppSourceFile } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')
const { commandRegistry } = await import('@open-mercato/shared/lib/commands')

/** The contributor of the current step; the registrar below registers it in every container a route creates. */
let mode = 'fixture'
let calls = 0
const contributor = {
  async export(_em, subject) {
    calls += 1
    if (mode === 'throwing') throw new Error('[probe] the fixture contributor failed')
    return {
      sections: [
        {
          module: 'people',
          table: 'qa_fixture_rows',
          activity: 'A1',
          portable: true,
          reviewFields: ['note'],
          rows: [
            {
              id: `qa-fixture-${subject.personId}`,
              personId: subject.personId,
              tenantId: subject.tenantId,
              organizationId: subject.organizationId,
              note: 'Fixture free text',
              tokenHash: 'never-exported',
            },
          ],
        },
      ],
      actorCounts: [{ module: 'people', table: 'qa_fixture_rows', count: 1 }],
    }
  },
}
di.registerDiRegistrars([
  ...di.getDiRegistrars(),
  (container) => {
    container.register(TOKEN, asValue(contributor))
  },
])

// A route bundle may carry its own copy of a module's commands, which the bootstrap already registered: in this process
// a registration replaces the handler of the same id instead of failing as a duplicate.
const register = commandRegistry.register
commandRegistry.register = (handler) => {
  commandRegistry.unregister(handler?.id)
  return register.call(commandRegistry, handler)
}

const source = path.join(process.cwd(), 'src', ROUTE)
// Under the app root, so the bundle's package imports resolve from the app's `node_modules`.
const outFile = path.join(
  process.cwd(),
  'node_modules',
  '.cache',
  'vereino-probe',
  `${ROUTE.replace(/[\\/.[\]]/g, '_')}.mjs`,
)
const handler = await import(
  pathToFileURL(await compileAppSourceFile(source, { appRoot: process.cwd(), outFile })).href
)

const steps = []
for (const step of input.steps ?? []) {
  mode = step.contributor
  calls = 0
  const response = await handler.GET(
    new Request(`http://localhost/api/people/persons/${input.personId}/data-export`, {
      method: 'GET',
      headers: { authorization: `Bearer ${input.token}` },
    }),
    { params: Promise.resolve({ id: input.personId }) },
  )
  const body = await response.json().catch(() => null)
  steps.push({ calls, status: response.status, body: response.status === 200 ? body : null })
}

process.stdout.write(`\n${JSON.stringify({ steps })}\n`, () => process.exit(0))
