import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCount, getAuthToken } from '../_fixtures/auth'
import { call, mercato, uniqueSuffix } from '../_fixtures/club'
import { confirmPassword, linkFor, startLink } from '../_fixtures/invitation-links'
import {
  createPilotClub,
  deletePilotClubs,
  seedPilot,
  seededCounts,
  writeProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PL05 (pilot club seed spec phase 3, PL-REQ-10, 11, 12, PL-AC-08, PL-AC-09; #968): `seed-pilot` gives a pilot
// club its fees and threads. The previous month's charges are paid except three (never the test parent's children),
// the current month's are open, and both months have their charge generation, so the daily charge job adds nothing and
// the payment invariants report no drift. Each group has two threads by the test coach with follow-ups, and one
// club-wide announcement. Signed in as the test parent (activated with the personal invitation link), the parent reads
// last month paid and this month open, and the five threads unread in the member inbox. The seed notified nobody, and
// a second run changes nothing. Dates are relative to the real date (the anchor of the run).
test.describe.configure({ timeout: 900_000 })

type Seeded = {
  status: string
  anchorDate: string
  groups: { key: string; name: string; id: string }[]
  testCoach: { personId: string }
  testParent: { personId: string }
  testChildren: { name: string; group: string; personId: string }[]
  fees: {
    previousPeriod: string
    currentPeriod: string
    groups: { group: string; monthlyFee: number; feeId: string }[]
    previousPaid: number
    previousUnpaid: number
    currentOpen: number
  }
  unpaidChildren: { name: string; group: string; chargeId: string }[]
  threads: { group: string; subject: string; followUps: number; threadId: string }[]
  announcement: { subject: string; threadId: string }
}
type MyCharge = { id: string; personId: string | null; periodLabel: string | null; status: string; remaining: number }
type MyCharges = { items: MyCharge[]; history: MyCharge[] }
type ThreadItem = { id: string; subject: string; messageCount: number; unread: boolean }

async function chargesOf(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ id: string; period_label: string; status: string; person_id: string }>(
      `select id, period_label, status, person_id from payments_charges
        where organization_id = $1 and deleted_at is null`,
      [organizationId],
    )
    return rows
  })
}

async function threadAuthors(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ author: string | null; dispatch: string | null }>(
      `select m.author_person_id as author, m.dispatch_id as dispatch
         from communication_thread_messages m where m.organization_id = $1
       union all
       select t.author_person_id, null from communication_threads t where t.organization_id = $1`,
      [organizationId],
    )
    return rows
  })
}

test('TEST-PL05 seed-pilot seeds the fees and threads the test parent sees', async ({ request }) => {
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pl05-${suffix}`)
    clubs.push(club)
    const profile = writeProfile(suffix)

    const first = seedPilot(club.slug, profile.path)
    expect(first.exitCode, JSON.stringify(first.output) + first.stderr.slice(-3000)).toBe(0)
    const seeded = first.output as unknown as Seeded
    expect(seeded.status).toBe('seeded')
    const { fees } = seeded
    // The seed itself sent nothing: no cash receipt, announcement or reply reached the test addresses.
    expect(capturedCount(profile.coachEmail)).toBe(0)
    expect(capturedCount(profile.parentEmail)).toBe(0)

    // The summary: the fees of both groups, the previous month paid except three, the current month open.
    expect(fees.currentPeriod).toBe(seeded.anchorDate.slice(0, 7))
    expect(fees.groups.map((entry) => [entry.group, entry.monthlyFee])).toEqual([
      ['Żaki', 120],
      ['Orliki', 150],
    ])
    expect(fees).toMatchObject({ previousPaid: 15, previousUnpaid: 3, currentOpen: 18 })
    expect(seeded.unpaidChildren).toHaveLength(3)
    const testChildNames = seeded.testChildren.map((child) => child.name)
    expect(seeded.unpaidChildren.filter((child) => testChildNames.includes(child.name))).toEqual([])

    // The charges as the payments module holds them.
    const charges = await chargesOf(club.organizationId)
    const of = (period: string, status: string) =>
      charges.filter((charge) => charge.period_label === period && charge.status === status)
    expect(of(fees.previousPeriod, 'paid')).toHaveLength(15)
    expect(
      of(fees.previousPeriod, 'open')
        .map((charge) => charge.id)
        .sort(),
    ).toEqual(seeded.unpaidChildren.map((child) => child.chargeId).sort())
    expect(of(fees.currentPeriod, 'open')).toHaveLength(18)
    expect(charges).toHaveLength(36)

    // The daily charge job finds the current month generated (or before its first automatic month): nothing new.
    const before = await seededCounts(club.organizationId)
    const due = mercato([
      'payments',
      'run-job',
      '--job',
      'generate-charges',
      '--tenant',
      club.tenantId,
      '--org',
      club.organizationId,
    ]) as { outcome: { due: boolean } } | null
    expect(due?.outcome.due).toBe(false)
    // The payment invariants: statuses match the payments, cash receipts numbered without gaps.
    const verified = mercato([
      'payments',
      'run-job',
      '--job',
      'verify-invariants',
      '--tenant',
      club.tenantId,
      '--org',
      club.organizationId,
    ]) as { drift: boolean; counts: { charges: number; receipts: number } } | null
    expect(verified, JSON.stringify(verified)).toMatchObject({ drift: false, counts: { charges: 36 } })
    expect(await seededCounts(club.organizationId)).toEqual(before)

    // The threads: two per group with one and two follow-ups, and the announcement, all by the test coach, no dispatch.
    expect(seeded.threads.map((thread) => [thread.group, thread.followUps])).toEqual([
      ['Żaki', 1],
      ['Żaki', 2],
      ['Orliki', 1],
      ['Orliki', 2],
    ])
    const authors = await threadAuthors(club.organizationId)
    expect(authors).toHaveLength(5 + 11)
    expect(authors.every((row) => row.author === seeded.testCoach.personId && row.dispatch === null)).toBe(true)

    // The test parent, activated by the club's administrator with the personal invitation link (#888).
    const adminPassword = `Vereino-${uniqueSuffix()}-Aa1!`
    const reset = await call(request, 'PUT', '/api/auth/users', superToken, {
      data: { id: club.adminUserId, password: adminPassword },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    const adminToken = await getAuthToken(request, club.adminEmail, adminPassword)
    const started = await startLink(request, await linkFor(request, adminToken, seeded.testParent.personId))
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const parentToken = await getAuthToken(
      request,
      profile.parentEmail,
      await confirmPassword(request, String(started.body?.url)),
    )

    // The parent's payments: this month's two charges open, last month's two paid.
    const mine = await call<MyCharges>(request, 'GET', '/api/payments/my-charges', parentToken)
    expect(mine.status, JSON.stringify(mine.body)).toBe(200)
    const childIds = seeded.testChildren.map((child) => child.personId).sort()
    const open = (mine.body?.items ?? []).filter((item) => item.status === 'open')
    expect(open.map((item) => item.periodLabel)).toEqual([fees.currentPeriod, fees.currentPeriod])
    expect(open.map((item) => item.personId).sort()).toEqual(childIds)
    const paid = (mine.body?.history ?? []).filter((item) => item.periodLabel === fees.previousPeriod)
    expect(paid.map((item) => [item.status, item.remaining])).toEqual([
      ['paid', 0],
      ['paid', 0],
    ])

    // The parent's inbox: the four group threads of the two children's groups and the announcement, all unread.
    const inbox = await call<{ items: ThreadItem[] }>(
      request,
      'GET',
      '/api/communication/threads?as=member&pageSize=50',
      parentToken,
    )
    expect(inbox.status, JSON.stringify(inbox.body)).toBe(200)
    const items = inbox.body?.items ?? []
    const expected = [...seeded.threads.map((thread) => thread.subject), seeded.announcement.subject]
    expect(items.map((item) => item.subject).sort()).toEqual([...expected].sort())
    expect(items.every((item) => item.unread)).toBe(true)
    const counts = new Map(items.map((item) => [item.subject, item.messageCount]))
    for (const thread of seeded.threads) expect(counts.get(thread.subject)).toBe(thread.followUps + 1)
    expect(counts.get(seeded.announcement.subject)).toBe(1)

    // A second run changes nothing.
    const unchanged = await seededCounts(club.organizationId)
    const second = seedPilot(club.slug, profile.path)
    expect(second.exitCode, JSON.stringify(second.output) + second.stderr.slice(-2000)).toBe(0)
    expect(second.output).toMatchObject({ status: 'unchanged' })
    expect(await seededCounts(club.organizationId)).toEqual(unchanged)
    expect(capturedCount(profile.coachEmail)).toBe(0)
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
