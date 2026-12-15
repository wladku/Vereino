import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCount, getAuthToken } from '../_fixtures/auth'
import { mercato, uniqueSuffix } from '../_fixtures/club'
import {
  clubToday,
  createPilotClub,
  deletePilotClubs,
  moveClubBack,
  moveFeesBackOneMonth,
  refreshPilot,
  seedPilot,
  seededCounts,
  shiftMonth,
  writeRefreshProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PF04 (pilot club refresh spec phase 2, PF-REQ-08, PF-REQ-09, PF-REQ-10, PF-AC-06; #1608): a refresh gives a
// pilot club this month's fees and a fresh thread per group. The seeded club is moved "four weeks later" (its calendar
// and threads) and "a month later" for the fees: the seed's previous month (paid except three) becomes the month
// before it, the seed's current month (open) becomes the previous month and the current month has no generation. A
// person then wrote a thread to group 2 two days ago. After the refresh the current month is generated once, the
// previous month — fully open — is paid except three persons (never the test parent's children), the month before it
// is as it was, the payment invariants report no drift, group 1 has one new thread by the test coach dated today with
// the group's participants, guardians and coaches, group 2 has none (its thread is recent), and nobody got an e-mail.
// A second refresh writes nothing.
test.describe.configure({ timeout: 900_000 })

type Seeded = {
  groups: { id: string }[]
  testCoach: { personId: string }
  testChildren: { personId: string }[]
  fees: { previousPeriod: string; currentPeriod: string }
}

async function charges(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      id: string
      period_label: string
      status: string
      person_id: string
      generation_id: string | null
      payments: number
    }>(
      `select c.id, c.period_label, c.status, c.person_id, c.generation_id,
              (select count(*)::int from payments_payments p where p.charge_id = c.id and p.deleted_at is null) as payments
         from payments_charges c
        where c.organization_id = $1 and c.deleted_at is null`,
      [organizationId],
    )
    return rows
  })
}

async function payments(organizationId: string, period: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ id: string; paid_on: string; method: string; receipt_number: string | null }>(
      `select p.id, to_char(p.paid_on, 'YYYY-MM-DD') as paid_on, p.method, p.receipt_number
         from payments_payments p join payments_charges c on c.id = p.charge_id
        where p.organization_id = $1 and c.period_label = $2 and p.deleted_at is null
        order by p.id`,
      [organizationId, period],
    )
    return rows
  })
}

async function groupThreads(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      id: string
      group_id: string
      author_person_id: string | null
      created_at: Date
      messages: number
      participants: string[]
    }>(
      `select t.id, t.group_id, t.author_person_id, t.created_at,
              (select count(*)::int from communication_thread_messages m where m.thread_id = t.id) as messages,
              array(select p.person_id::text from communication_thread_participants p where p.thread_id = t.id
                    order by p.person_id) as participants
         from communication_threads t
        where t.organization_id = $1 and t.scope_type = 'group' and t.deleted_at is null
        order by t.created_at`,
      [organizationId],
    )
    return rows
  })
}

test('TEST-PF04 seed-pilot --refresh generates this month, pays a fully open month and adds threads', async ({
  request,
}) => {
  test.setTimeout(900_000)
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pf04-${suffix}`)
    clubs.push(club)
    const profile = writeRefreshProfile(suffix)
    const run = seedPilot(club.slug, profile.path)
    expect(run.exitCode, JSON.stringify(run.output) + run.stderr.slice(-3000)).toBe(0)
    const seeded = run.output as unknown as Seeded
    const today = clubToday()
    const current = today.slice(0, 7)
    expect(seeded.fees.currentPeriod).toBe(current)
    const previous = shiftMonth(current, -1)
    const older = shiftMonth(current, -2)
    await moveClubBack(club.organizationId, 28)
    await moveFeesBackOneMonth(club.organizationId, current)

    const [groupOneId, groupTwoId] = seeded.groups.map((group) => group.id)
    const coachId = seeded.testCoach.personId
    // A thread a person wrote to group 2 two days ago: the group has a recent thread and gets no new one.
    const personThreadId = await withClient(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into communication_threads (id, tenant_id, organization_id, created_at, updated_at, scope_type, scope_id,
           group_id, subject, author_person_id, last_message_at)
         values (gen_random_uuid(), $1, $2, now() - interval '2 days', now() - interval '2 days', 'group', $3, $3,
           'Pytanie rodzica', $4, now() - interval '2 days')
         returning id`,
        [club.tenantId, club.organizationId, groupTwoId, coachId],
      )
      return rows[0].id
    })

    const before = await charges(club.organizationId)
    expect(before.filter((charge) => charge.period_label === current)).toEqual([])
    const openPrevious = before.filter((charge) => charge.period_label === previous)
    expect(openPrevious.length).toBeGreaterThan(3)
    expect(openPrevious.every((charge) => charge.payments === 0)).toBe(true)
    const olderPayments = await payments(club.organizationId, older)
    expect(olderPayments.length).toBeGreaterThan(0)
    const threadsBefore = await groupThreads(club.organizationId)

    // A dry run plans the generation, the payments and one thread, and writes nothing.
    const countsBefore = await seededCounts(club.organizationId)
    const dry = refreshPilot([club.slug], { dryRun: true })
    expect(dry.exitCode, JSON.stringify(dry.lines) + dry.stderr.slice(-3000)).toBe(0)
    expect(dry.lines[0].planned).toMatchObject({
      chargeGenerations: 1,
      unpaidPersons: 3,
      threads: 1,
    })
    expect(await seededCounts(club.organizationId)).toEqual(countsBefore)

    const first = refreshPilot([club.slug])
    expect(first.exitCode, JSON.stringify(first.lines) + first.stderr.slice(-3000)).toBe(0)
    expect(first.lines[0]).toMatchObject({ status: 'refreshed', anchorDate: today })

    // Fees: the current month generated once, the previous month paid except three persons, the older month as it was.
    const after = await charges(club.organizationId)
    const generations = await withClient(async (client) => {
      const { rows } = await client.query<{ period: string }>(
        `select period from payments_charge_generations
          where organization_id = $1 and deleted_at is null and undone_at is null order by period`,
        [club.organizationId],
      )
      return rows.map((row) => row.period)
    })
    expect(generations).toEqual([older, previous, current])
    const currentCharges = after.filter((charge) => charge.period_label === current)
    expect(currentCharges.length).toBe(openPrevious.length)
    expect(currentCharges.every((charge) => charge.status === 'open' && charge.payments === 0)).toBe(true)
    const previousAfter = after.filter((charge) => charge.period_label === previous)
    const unpaid = previousAfter.filter((charge) => charge.payments === 0)
    const unpaidPersons = new Set(unpaid.map((charge) => charge.person_id))
    expect(unpaidPersons.size).toBe(3)
    expect(unpaid.every((charge) => charge.status === 'open')).toBe(true)
    const testChildren = seeded.testChildren.map((child) => child.personId)
    expect(testChildren.filter((personId) => unpaidPersons.has(personId))).toEqual([])
    const paid = previousAfter.filter((charge) => charge.payments > 0)
    expect(paid.length).toBe(previousAfter.length - unpaid.length)
    expect(paid.every((charge) => charge.payments === 1 && charge.status === 'paid')).toBe(true)
    for (const payment of await payments(club.organizationId, previous)) {
      expect(payment.paid_on >= `${previous}-01` && payment.paid_on <= `${previous}-10`).toBe(true)
      if (payment.method === 'cash') expect(payment.receipt_number).toMatch(/^KP\/\d{4}\/\d{2}\/\d{3}$/)
    }
    expect(await payments(club.organizationId, older)).toEqual(olderPayments)
    const verified = mercato([
      'payments',
      'run-job',
      '--job',
      'verify-invariants',
      '--tenant',
      club.tenantId,
      '--org',
      club.organizationId,
    ]) as { drift: boolean; counts: { charges: number } } | null
    expect(verified, JSON.stringify(verified)).toMatchObject({ drift: false, counts: { charges: after.length } })

    // Messages: one new thread of group 1 by the test coach, dated today; none for group 2, whose thread is recent.
    const threadsAfter = await groupThreads(club.organizationId)
    const added = threadsAfter.filter((thread) => !threadsBefore.some((old) => old.id === thread.id))
    expect(added.map((thread) => thread.group_id)).toEqual([groupOneId])
    const [thread] = added
    expect(thread.author_person_id).toBe(coachId)
    expect(thread.messages).toBe(1)
    expect(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(thread.created_at)).toBe(today)
    expect(thread.created_at.getTime()).toBeLessThanOrEqual(Date.now())
    // The same audience as the seed's own thread of group 1: its participants, their guardians and its coaches.
    const seededThread = threadsBefore.find(
      (entry) => entry.group_id === groupOneId && entry.author_person_id === coachId,
    )
    expect(thread.participants).toEqual(seededThread?.participants)
    expect(threadsAfter.find((entry) => entry.id === personThreadId)).toMatchObject({ messages: 0 })

    // Nothing is announced.
    expect(capturedCount(profile.coachEmail)).toBe(0)
    expect(capturedCount(profile.parentEmail)).toBe(0)

    // A second refresh the same day writes nothing.
    const counts = await seededCounts(club.organizationId)
    const second = refreshPilot([club.slug])
    expect(second.exitCode, JSON.stringify(second.lines) + second.stderr.slice(-2000)).toBe(0)
    expect(second.lines[0]).toMatchObject({ status: 'unchanged' })
    expect(await seededCounts(club.organizationId)).toEqual(counts)
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
