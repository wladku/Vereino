// The enrolment questions probe (#1471): a QA-only process that boots the app the way the `mercato` CLI does and
// registers, in every container it creates, the question contributor `enrolment.questions.qa_questions` of a fixture
// module (three questions for one section only) and a broken one, `enrolment.questions.qa_broken`, that always throws.
// The running app has no such module, so this process calls the real routes and jobs itself: the contributors'
// registrations apply to their request containers. The fixture module's "table" is a JSON file (`storeFile`), so its
// answers outlive one run of the probe; every row carries the scope it was written in.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/enrolment-questions-probe/probe.mjs '<json>'
//   input: { phase: 'form' | 'review', storeFile, clubSlug, sectionSlug, otherSectionSlug, sectionId, tenantId,
//            organizationId, submissions?: [body], adminToken?, applicationId?, dailyNow? }
//   - `form`: reads the form of both sections (`?locale=pl`), then posts every submission in order;
//   - `review`: reads the application's detail as the administrator, then runs the club's daily job at `dailyNow`.
//   The last stdout line is the JSON result `{ form, otherForm, submits, detail, daily, calls, store }`: `calls` lists
//   the contributors' calls in order, each with its scope and (for `store`) whether it ran inside a transaction; an
//   error body is reduced to its code and field names, never a message or a stack.
import '../app-boot-hooks.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { asValue } from 'awilix'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const MODULE = 'qa_questions'
const BROKEN = 'qa_broken'

const { bootstrapFromAppRoot, compileAppSourceFile } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')
const { commandRegistry } = await import('@open-mercato/shared/lib/commands')

const readStore = () => (fs.existsSync(input.storeFile) ? JSON.parse(fs.readFileSync(input.storeFile, 'utf8')) : {})
const writeStore = (rows) => fs.writeFileSync(input.storeFile, JSON.stringify(rows))
const scopeOf = (scope) => ({ tenantId: scope.tenantId, organizationId: scope.organizationId })

const LABELS = {
  pl: { swims: 'Czy dziecko umie pływać?', level: 'Poziom', notes: 'Coś jeszcze?', none: 'Brak', some: 'Trochę' },
  en: { swims: 'Can the child swim?', level: 'Level', notes: 'Anything else?', none: 'None', some: 'Some' },
}

const calls = []
/** The fixture module: three questions for `sectionId` only, its answers kept in the JSON "table". */
const contributor = {
  async questions(_em, subject) {
    calls.push({
      name: 'questions',
      scope: scopeOf(subject.scope),
      sectionId: subject.sectionId,
      locale: subject.locale,
    })
    if (subject.sectionId !== input.sectionId) return []
    const text = LABELS[subject.locale] ?? LABELS.en
    return [
      { key: 'swims', kind: 'yes_no', label: text.swims, required: true },
      {
        key: 'level',
        kind: 'single_choice',
        label: text.level,
        required: true,
        choices: [
          { value: 'none', label: text.none },
          { value: 'some', label: text.some },
        ],
      },
      { key: 'notes', kind: 'short_text', label: text.notes, required: false },
    ]
  },
  async store(em, subject, answers) {
    calls.push({
      name: 'store',
      scope: scopeOf(subject.scope),
      applicationId: subject.applicationId,
      inTransaction: em.isInTransaction(),
    })
    const rows = readStore()
    rows[subject.applicationId] = { ...scopeOf(subject.scope), answers }
    writeStore(rows)
  },
  async answers(_em, subject) {
    calls.push({ name: 'answers', scope: scopeOf(subject.scope), applicationId: subject.applicationId })
    const row = readStore()[subject.applicationId]
    if (!row || row.tenantId !== subject.scope.tenantId || row.organizationId !== subject.scope.organizationId) {
      return []
    }
    return Object.entries(row.answers).map(([key, value]) => ({
      key,
      label: key,
      answer: typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value),
    }))
  },
  async clear(em, subject) {
    calls.push({
      name: 'clear',
      scope: scopeOf(subject.scope),
      applicationIds: [...subject.applicationIds].sort(),
      inTransaction: em.isInTransaction(),
    })
    const rows = readStore()
    for (const id of subject.applicationIds) {
      const row = rows[id]
      if (row && row.tenantId === subject.scope.tenantId && row.organizationId === subject.scope.organizationId) {
        delete rows[id]
      }
    }
    writeStore(rows)
  },
}
/** A contributor that fails: the form falls back to the other blocks; it never stores or clears anything. */
const broken = {
  async questions() {
    throw new Error('probe failure')
  },
  async store() {},
  async clear() {},
}
di.registerDiRegistrars([
  ...di.getDiRegistrars(),
  (container) => {
    container.register(`enrolment.questions.${MODULE}`, asValue(contributor))
    container.register(`enrolment.questions.${BROKEN}`, asValue(broken))
  },
])

// The bundles carry their own copy of the module's commands, which the bootstrap already registered: in this process a
// registration replaces the handler of the same id instead of failing as a duplicate.
const register = commandRegistry.register
commandRegistry.register = (handler) => {
  commandRegistry.unregister(handler?.id)
  return register.call(commandRegistry, handler)
}

async function compiled(relative) {
  const source = path.join(process.cwd(), 'src', relative)
  // Under the app root, so the bundle's package imports resolve from the app's `node_modules`.
  const outFile = path.join(
    process.cwd(),
    'node_modules',
    '.cache',
    'vereino-probe',
    `${relative.replace(/[\\/.[\]]/g, '_')}.mjs`,
  )
  return import(pathToFileURL(await compileAppSourceFile(source, { appRoot: process.cwd(), outFile })).href)
}

function reduced(status, json) {
  if (status >= 200 && status < 300) return json
  return { code: json?.code ?? null, fields: Object.keys(json?.fieldErrors ?? {}).sort() }
}

async function route(relative, method, url, params, { body, token } = {}) {
  const handler = await compiled(relative)
  const headers = { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.71' }
  if (token) headers.authorization = `Bearer ${token}`
  const response = await handler[method](
    new Request(`http://localhost${url}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }),
    { params: Promise.resolve(params) },
  )
  const json = await response.json().catch(() => null)
  return { status: response.status, body: reduced(response.status, json) }
}

const FORM = 'modules/enrolment/api/public/[clubSlug]/sections/[sectionSlug]/form/route.ts'
const SUBMIT = 'modules/enrolment/api/public/[clubSlug]/sections/[sectionSlug]/applications/route.ts'
const DETAIL = 'modules/enrolment/api/applications/[id]/route.ts'
const publicUrl = (sectionSlug, tail) =>
  `/api/enrolment/public/${encodeURIComponent(input.clubSlug)}/sections/${encodeURIComponent(sectionSlug)}/${tail}`

const result = { calls }
if (input.phase === 'form') {
  const params = { clubSlug: input.clubSlug, sectionSlug: input.sectionSlug }
  result.form = await route(FORM, 'GET', publicUrl(input.sectionSlug, 'form?locale=pl'), params)
  result.otherForm = await route(FORM, 'GET', publicUrl(input.otherSectionSlug, 'form?locale=pl'), {
    clubSlug: input.clubSlug,
    sectionSlug: input.otherSectionSlug,
  })
  result.submits = []
  for (const body of input.submissions ?? []) {
    result.submits.push(await route(SUBMIT, 'POST', publicUrl(input.sectionSlug, 'applications'), params, { body }))
  }
} else if (input.phase === 'review') {
  result.detail = await route(
    DETAIL,
    'GET',
    `/api/enrolment/applications/${input.applicationId}`,
    {
      id: input.applicationId,
    },
    { token: input.adminToken },
  )
  const cli = (await compiled('modules/enrolment/cli.ts')).default
  const daily = cli.find((entry) => entry.command === 'daily')
  const write = process.stdout.write.bind(process.stdout)
  let printed = ''
  process.stdout.write = (chunk, ...rest) => {
    printed += String(chunk)
    return typeof rest.at(-1) === 'function' ? (rest.at(-1)(), true) : true
  }
  try {
    await daily.run(['--tenant', input.tenantId, '--org', input.organizationId, '--now', input.dailyNow])
  } finally {
    process.stdout.write = write
  }
  result.daily = JSON.parse(printed.trim().split(/\r?\n/).pop() ?? 'null')
}
result.store = readStore()

process.stdout.write(`\n${JSON.stringify(result)}\n`, () => process.exit(0))
