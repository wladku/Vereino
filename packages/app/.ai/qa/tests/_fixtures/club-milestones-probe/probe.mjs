// The club milestones probe (#1950): a QA-only process that boots the app the way the `mercato` CLI does and asks the
// five DI contributors `clubMilestones.<module>` (`club_core`, `people`, `groups`, `activities`, `payments`) for the
// milestones of each club in the input, and `clubMilestones.people.signInMilestones` for each user in a club, as a
// consumer would (no consumer exists yet). The scope comes only from the input, never from a row.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/club-milestones-probe/probe.mjs '<json>'
//   input: { clubs: [{ tenantId, organizationId, keys? }], signIns: [{ tenantId, organizationId, userId }] } — the last
//   stdout line is the JSON result `{ milestones: [{ registered, answer }], signIns: [keys] }`.
const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const MODULES = ['club_core', 'people', 'groups', 'activities', 'payments']
const ALL_KEYS = [
  'club_created',
  'first_admin_signin',
  'first_coach_invited',
  'first_coach_signin',
  'first_group',
  'first_family',
  'first_session_with_attendance',
  'first_payment',
]

const { bootstrapFromAppRoot } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
await bootstrapFromAppRoot(process.cwd())
const di = await import('@open-mercato/shared/lib/di/container')

const container = await di.createRequestContainer()
const em = container.resolve('em')

const milestones = []
for (const club of input.clubs ?? []) {
  const scope = { tenantId: club.tenantId, organizationId: club.organizationId }
  const registered = MODULES.filter((moduleId) => container.hasRegistration(`clubMilestones.${moduleId}`))
  const answer = {}
  for (const moduleId of registered) {
    const contributor = container.resolve(`clubMilestones.${moduleId}`)
    Object.assign(answer, { [moduleId]: await contributor.earliest(em.fork(), scope, club.keys ?? ALL_KEYS) })
  }
  milestones.push({ registered, answer })
}

const people = container.resolve('clubMilestones.people')
const signIns = []
for (const entry of input.signIns ?? []) {
  const scope = { tenantId: entry.tenantId, organizationId: entry.organizationId }
  signIns.push(await people.signInMilestones(em.fork(), scope, entry.userId))
}

process.stdout.write(`\n${JSON.stringify({ milestones, signIns })}\n`, () => process.exit(0))
