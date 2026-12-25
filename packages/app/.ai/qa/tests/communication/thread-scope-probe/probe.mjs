// The module thread scope probe (#1860, D-067 PC-8): a QA-only process that boots the app the way the `mercato` CLI
// does and registers, in every container it creates, a thread scope provider `communication.threadScope.qa_scope` —
// which the running app, whose modules register none, cannot. It then calls the real `communication` thread routes in
// this process with each caller's bearer token, so the registration applies to their request containers.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/communication/thread-scope-probe/probe.mjs '<json>'
//   input: {
//     provider: { readers: personId[], posters: personId[], participants: { personId, reasons }[], sectionId },
//     steps: [{ token, method, path, body?, lock? }]
//   }
//   `path` is an `/api/communication/threads…` path; `{thread}` in a path or a body string is the thread id of the first
//   step that answered one, `{message}` the message id of the last step that answered one; `lock: true` sends the
//   `updatedAt` of the last step that answered one in the optimistic-lock header. The provider lets a reader read and
//   a poster read and post (any other person neither), names `participants` and files new threads under `sectionId`.
//   A failing provider (#1997): `provider.participants` is answered as given, whatever it is (an invalid answer too);
//   `provider.throwParticipants: true` makes `participants` throw, and `provider.accessThrows: personId[]` makes
//   `access` throw for those persons.
//   `provider.threadHref` (#1949, optional) adds the provider's `threadHref`: `{ throws: true }` throws, else it
//   returns `returns`, in which a string's `{thread}` and `{scope}` are the thread and the scope id. `drain: true`
//   (#1949) runs the dispatch jobs the steps queued with the real `foundation:dispatch-deliver` worker after the last
//   step, so their e-mails and in-app notices are sent (the queue is private: the running app's workers never see it).
//   The result is the stdout line `PROBE_RESULT <json>`, the JSON `{ steps: [{ status, body }], calls: { access,
//   participants, section, href? } }` (#1949: a marker, since a log line of the app may follow it on stdout).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { asValue } from 'awilix'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const TOKEN = 'communication.threadScope.qa_scope'
const LOCK_HEADER = 'x-om-ext-optimistic-lock-expected-updated-at'

const { bootstrapFromAppRoot, compileAppSourceFile } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
const bootstrapData = await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')
const { commandRegistry } = await import('@open-mercato/shared/lib/commands')

const settings = input.provider ?? {}
const calls = { access: 0, participants: 0, section: 0 }
const provider = {
  type: 'qa_scope',
  async participants(ctx) {
    if (!ctx?.tenantId || !ctx?.organizationId || !ctx?.em) throw new Error('[probe] no trusted context')
    calls.participants += 1
    if (settings.throwParticipants === true) throw new Error('[probe] participants unavailable')
    return settings.participants ?? []
  },
  async access(ctx, caller) {
    if (!ctx?.tenantId || !ctx?.organizationId || !ctx?.em) throw new Error('[probe] no trusted context')
    calls.access += 1
    if ((settings.accessThrows ?? []).includes(caller.personId)) throw new Error('[probe] access unavailable')
    const post = (settings.posters ?? []).includes(caller.personId)
    return { read: post || (settings.readers ?? []).includes(caller.personId), post }
  },
  async sectionSnapshot() {
    calls.section += 1
    return settings.sectionId ?? null
  },
}
if (settings.threadHref) {
  provider.threadHref = (threadId, scopeId) => {
    calls.href = (calls.href ?? 0) + 1
    if (settings.threadHref.throws) throw new Error('[probe] threadHref throws')
    const value = settings.threadHref.returns
    return typeof value === 'string' ? value.replaceAll('{thread}', threadId).replaceAll('{scope}', scopeId) : value
  }
}
di.registerDiRegistrars([
  ...di.getDiRegistrars(),
  (container) => {
    container.register(TOKEN, asValue(provider))
  },
])

// A route bundle may carry its own copy of a module's commands, which the bootstrap already registered: in this process
// a registration replaces the handler of the same id instead of failing as a duplicate.
const register = commandRegistry.register
commandRegistry.register = (handler) => {
  commandRegistry.unregister(handler?.id)
  return register.call(commandRegistry, handler)
}

const ROUTES = [
  { pattern: /^\/api\/communication\/threads$/, file: 'route.ts', params: [] },
  { pattern: /^\/api\/communication\/threads\/([^/]+)$/, file: '[id]/route.ts', params: ['id'] },
  { pattern: /^\/api\/communication\/threads\/([^/]+)\/replies$/, file: '[id]/replies/route.ts', params: ['id'] },
  { pattern: /^\/api\/communication\/threads\/([^/]+)\/read$/, file: '[id]/read/route.ts', params: ['id'] },
  { pattern: /^\/api\/communication\/threads\/([^/]+)\/case$/, file: '[id]/case/route.ts', params: ['id'] },
  { pattern: /^\/api\/communication\/threads\/([^/]+)\/deliveries$/, file: '[id]/deliveries/route.ts', params: ['id'] },
  {
    pattern: /^\/api\/communication\/threads\/([^/]+)\/messages\/([^/]+)$/,
    file: '[id]/messages/[messageId]/route.ts',
    params: ['id', 'messageId'],
  },
]

const handlers = new Map()
async function handlerOf(file) {
  if (handlers.has(file)) return handlers.get(file)
  const source = path.join(process.cwd(), 'src', 'modules', 'communication', 'api', 'threads', file)
  // Under the app root, so the bundle's package imports resolve from the app's `node_modules`.
  const outFile = path.join(
    process.cwd(),
    'node_modules',
    '.cache',
    'vereino-probe',
    `communication_threads_${file.replace(/[\\/.[\]]/g, '_')}.mjs`,
  )
  const handler = await import(
    pathToFileURL(await compileAppSourceFile(source, { appRoot: process.cwd(), outFile })).href
  )
  handlers.set(file, handler)
  return handler
}

let thread = null
let message = null
let version = null
const fill = (value) =>
  typeof value === 'string'
    ? value.replaceAll('{thread}', thread ?? 'none').replaceAll('{message}', message ?? 'none')
    : value

const steps = []
for (const step of input.steps ?? []) {
  const url = new URL(fill(step.path), 'http://localhost')
  const route = ROUTES.find((candidate) => candidate.pattern.test(url.pathname))
  if (!route) throw new Error(`[probe] no route for ${url.pathname}`)
  const match = url.pathname.match(route.pattern)
  const params = Object.fromEntries(route.params.map((name, index) => [name, match[index + 1]]))
  const body =
    step.body === undefined
      ? undefined
      : JSON.stringify(Object.fromEntries(Object.entries(step.body).map(([key, value]) => [key, fill(value)])))
  const headers = { authorization: `Bearer ${step.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }
  if (step.lock && version) headers[LOCK_HEADER] = version
  const handler = await handlerOf(route.file)
  const response = await handler[step.method](new Request(url, { method: step.method, headers, body }), {
    params: Promise.resolve(params),
  })
  const answer = await response.json().catch(() => null)
  if (answer?.threadId && !thread) thread = answer.threadId
  if (answer?.messageId) message = answer.messageId
  if (answer?.updatedAt) version = answer.updatedAt
  steps.push({ status: response.status, body: answer })
}

if (input.drain) {
  const foundation = bootstrapData.modules.find((module) => module.id === 'foundation')
  const deliver = foundation?.workers?.find((worker) => worker.id === 'foundation:dispatch-deliver')
  if (!deliver) throw new Error('[internal] the foundation dispatch worker is not registered')
  const queueFile = path.join(process.env.QUEUE_BASE_DIR, 'foundation-dispatch', 'queue.json')
  for (let round = 0; round < 20 && fs.existsSync(queueFile); round += 1) {
    const jobs = JSON.parse(fs.readFileSync(queueFile, 'utf8') || '[]')
    if (jobs.length === 0) break
    fs.writeFileSync(queueFile, '[]')
    for (const job of jobs) {
      await deliver.handler(
        { id: job.id, payload: job.payload, createdAt: job.createdAt },
        { jobId: job.id, attemptNumber: 1, queueName: 'foundation-dispatch' },
      )
    }
  }
}

process.stdout.write(`\nPROBE_RESULT ${JSON.stringify({ steps, calls })}\n`, () => process.exit(0))
