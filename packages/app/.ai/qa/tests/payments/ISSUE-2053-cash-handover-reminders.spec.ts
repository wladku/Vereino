import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { birthDateTurning, calendarDate, call, createClub, createPerson, mercato, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import { chargeOf, createFee, generate, listCharges, periodFromNow, type CodedBody } from '../_fixtures/payments'

// ISSUE-2053 (P35 of the gap analysis round 3; D-042 left the reminder open; owner decision of 2026-12-27: 3 days):
// the daily club job `payments:cash-handover-reminders` reminds the confirmers of a cash handover pending for more
// than three days, once. In KS Victoria coach Rafał holds three KP receipts and sends three handovers: one the
// treasurer Beata confirms, one she rejects, and one that stays pending. The job, run through `payments run-job` with
// `--now`:
// - three days less an hour after the sends: nothing is due, nothing is sent;
// - three days and an hour after: only the pending handover is reminded, to Beata and the club administrator, never
//   to Rafał; the confirmed and the rejected one are never reminded;
// - a day later: the same handover is not reminded again (one dispatch per handover).
// Tenant isolation: a second club with its own pending handover gets nothing from the first club's run, and its own
// run reminds only its own handover.
test.describe.configure({ timeout: 420_000 })

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

type Sent = CodedBody & { id?: string; status?: string }
type Held = CodedBody & { held?: { paymentId: string }[] }
type ReminderRun = CodedBody & {
  now: string
  days: number
  counts: { due: number; reminded: number; skipped: number; failed: number }
}

type Setting = {
  club: Club
  rafal: { personId: string; token: string }
  beata: { personId: string; token: string }
  paymentIds: string[]
}

const reminderKey = (handoverId: string) => `payments:cash-handover:${handoverId}:reminder`

function runReminders(club: Club, now: Date): ReminderRun {
  const result = mercato([
    'payments',
    'run-job',
    '--job',
    'cash-handover-reminders',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--now',
    now.toISOString(),
  ]) as ReminderRun | null
  if (!result) throw new Error('[internal] payments run-job cash-handover-reminders printed no result')
  return result
}

/** The reminder dispatches of the club, by idempotency key (any tenant's key would be counted, so scope is checked). */
async function reminderKeys(club: Club): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ idempotency_key: string }>(
      `select idempotency_key from foundation_dispatches
        where tenant_id = $1 and organization_id = $2 and idempotency_key like 'payments:cash-handover:%:reminder'
        order by idempotency_key`,
      [club.tenant.tenantId, club.tenant.organizationId],
    )
    return rows.map((row) => row.idempotency_key)
  })
}

/** Every dispatch of `key` in any tenant (a reminder must exist only in its own club). */
async function dispatchScopes(key: string): Promise<{ tenantId: string; organizationId: string }[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ tenant_id: string; organization_id: string }>(
      `select tenant_id, organization_id from foundation_dispatches where idempotency_key = $1`,
      [key],
    )
    return rows.map((row) => ({ tenantId: row.tenant_id, organizationId: row.organization_id }))
  })
}

/** The persons the dispatch of `key` reached. */
async function recipients(club: Club, key: string): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ person_id: string | null }>(
      `select distinct r.person_id
         from foundation_dispatches d join foundation_deliveries r on r.dispatch_id = d.id
        where d.tenant_id = $1 and d.organization_id = $2 and d.idempotency_key = $3`,
      [club.tenant.tenantId, club.tenant.organizationId, key],
    )
    return rows.flatMap((row) => (row.person_id ? [row.person_id] : [])).sort()
  })
}

/** A club whose coach Rafał holds three cash payments, and its treasurer Beata. */
async function clubWithHeldCash(request: APIRequestContext, slug: string, count: number): Promise<Setting> {
  const club = await createClub(request, slug)
  const admin = club.adminToken
  const today = calendarDate()
  const since = calendarDate(-120)
  const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
  const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
  const parent = await createPerson(request, admin, {
    firstName: 'Ewa',
    lastName: 'Przypominana',
    birthDate: birthDateTurning(40),
  })
  const children: string[] = []
  for (const firstName of ['Ola', 'Ela', 'Ula'].slice(0, count)) {
    const child = await createPerson(request, admin, {
      firstName,
      lastName: 'Przypominana',
      birthDate: birthDateTurning(9),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: parent,
      wardPersonId: child,
      relation: 'parent',
      isPrimaryPayer: true,
      validFrom: since,
    })
    await addMembership(request, admin, { groupId: zaki, personId: child, role: 'participant', validFrom: since })
    children.push(child)
  }
  const fee = await createFee(request, admin, {
    name: 'Żaki',
    groupId: zaki,
    period: 'monthly',
    amount: 10000,
    dueDay: 28,
    validFrom: since,
  })
  const period = periodFromNow(0)
  expect((await generate(request, admin, period)).status).toBe(200)
  const charges = await listCharges(request, admin, `&period=${period}`)
  const rafal = await signedInStaff(request, club, { firstName: 'Rafał', lastName: 'Trener', role: 'coach' })
  await addMembership(request, admin, { groupId: zaki, personId: rafal.personId, role: 'coach', validFrom: since })
  const beata = await signedInStaff(request, club, { firstName: 'Beata', lastName: 'Skarbnik', role: 'treasurer' })
  for (const child of children) {
    const charge = chargeOf(charges, child, fee)
    const taken = await call<CodedBody>(request, 'POST', '/api/payments/group-charges/cash', rafal.token, {
      data: { groupId: zaki, participantPersonId: child, chargeIds: [charge.id], amount: 10000, paidOn: today },
    })
    expect(taken.status, JSON.stringify(taken.body)).toBe(201)
  }
  const held = await call<Held>(request, 'GET', '/api/payments/my-cash-handovers', rafal.token)
  expect(held.status, JSON.stringify(held.body)).toBe(200)
  const paymentIds = (held.body?.held ?? []).map((payment) => payment.paymentId)
  expect(paymentIds).toHaveLength(count)
  return { club, rafal, beata, paymentIds }
}

async function sendHandover(request: APIRequestContext, setting: Setting, paymentIds: string[]): Promise<string> {
  const sent = await call<Sent>(request, 'POST', '/api/payments/my-cash-handovers', setting.rafal.token, {
    data: { paymentIds },
  })
  expect(sent.status, JSON.stringify(sent.body)).toBe(201)
  expect(sent.body?.status).toBe('pending')
  return String(sent.body?.id)
}

async function decide(
  request: APIRequestContext,
  setting: Setting,
  id: string,
  kind: 'confirm' | 'reject',
  data: Record<string, unknown> = {},
) {
  const decided = await call<Sent>(request, 'POST', `/api/payments/cash-handovers/${id}/${kind}`, setting.beata.token, {
    data,
  })
  expect(decided.status, JSON.stringify(decided.body)).toBe(200)
}

test('ISSUE-2053 a cash handover pending for more than three days is reminded to its confirmers once', async ({
  request,
}) => {
  test.setTimeout(420_000)
  const settings: Setting[] = []
  try {
    const victoria = await clubWithHeldCash(request, 'issue-2053-a', 3)
    settings.push(victoria)
    const other = await clubWithHeldCash(request, 'issue-2053-b', 1)
    settings.push(other)
    const [p1, p2, p3] = victoria.paymentIds

    const sentAt = Date.now()
    const confirmed = await sendHandover(request, victoria, [p1])
    await decide(request, victoria, confirmed, 'confirm')
    const rejected = await sendHandover(request, victoria, [p2])
    await decide(request, victoria, rejected, 'reject', { reason: 'Brakuje 10 zł' })
    const pending = await sendHandover(request, victoria, [p3])
    const otherPending = await sendHandover(request, other, other.paymentIds)

    // --- Not yet: three days less an hour after the sends, nothing is due ---
    const early = runReminders(victoria.club, new Date(sentAt + 3 * DAY_MS - HOUR_MS))
    expect(early.days).toBe(3)
    expect(early.counts).toEqual({ due: 0, reminded: 0, skipped: 0, failed: 0 })
    expect(await reminderKeys(victoria.club)).toEqual([])

    // --- Three days and an hour later: only the pending handover, to the confirmers, never to the collector ---
    const due = runReminders(victoria.club, new Date(sentAt + 3 * DAY_MS + HOUR_MS))
    expect(due.counts).toEqual({ due: 1, reminded: 1, skipped: 0, failed: 0 })
    expect(await reminderKeys(victoria.club)).toEqual([reminderKey(pending)])
    await expect
      .poll(() => recipients(victoria.club, reminderKey(pending)))
      .toEqual(expect.arrayContaining([victoria.beata.personId, victoria.club.adminPersonId]))
    expect(await recipients(victoria.club, reminderKey(pending))).not.toContain(victoria.rafal.personId)
    expect(await dispatchScopes(reminderKey(confirmed))).toEqual([])
    expect(await dispatchScopes(reminderKey(rejected))).toEqual([])

    // --- A day later: the same handover is not reminded again ---
    const again = runReminders(victoria.club, new Date(sentAt + 4 * DAY_MS + HOUR_MS))
    expect(again.counts).toEqual({ due: 1, reminded: 0, skipped: 1, failed: 0 })
    expect(await reminderKeys(victoria.club)).toEqual([reminderKey(pending)])
    expect(await dispatchScopes(reminderKey(pending))).toEqual([
      { tenantId: victoria.club.tenant.tenantId, organizationId: victoria.club.tenant.organizationId },
    ])

    // --- Tenant isolation: the first club's runs reached nothing of the other club; its own run only its own ---
    expect(await dispatchScopes(reminderKey(otherPending))).toEqual([])
    expect(await reminderKeys(other.club)).toEqual([])
    const otherRun = runReminders(other.club, new Date(sentAt + 3 * DAY_MS + HOUR_MS))
    expect(otherRun.counts).toEqual({ due: 1, reminded: 1, skipped: 0, failed: 0 })
    expect(await reminderKeys(other.club)).toEqual([reminderKey(otherPending)])
    await expect.poll(() => recipients(other.club, reminderKey(otherPending))).toContain(other.beata.personId)
    expect(await reminderKeys(victoria.club)).toEqual([reminderKey(pending)])
  } finally {
    for (const setting of settings.reverse()) await setting.club.cleanup()
  }
})
