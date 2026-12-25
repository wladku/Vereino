import { expect, test } from '@playwright/test'
import { addDays, weekdayOf } from '../_fixtures/activities'
import {
  familyFor,
  readAttendanceList,
  saveAttendanceList,
  startNow,
  upcoming,
  weeklySeries,
} from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { clubMilestonesThroughProbe, type ProbeMilestone } from '../_fixtures/club-milestones'
import { createGroup, deleteGroup, getGroup } from '../_fixtures/groups'
import { createFee, generate, getCharge, listCharges, periodFromNow, recordPayment } from '../_fixtures/payments'

// ISSUE-1950 (milestone contract and contributors for a club's first steps): the five DI contributors
// `clubMilestones.<module>` read the real records of club A — a deleted first group, the family fixture's guardianships
// and coaches, a checked-off session and a payment — and answer every key with an instant and its precision only;
// club B, created later with nothing but its administrator, gets its own creation time and no milestone of club A.
// `signInMilestones` names the sign-in milestones of the roles a user holds today, in its own club only.
test.describe.configure({ timeout: 480_000 })

const EXACT = [
  'club_created',
  'first_coach_invited',
  'first_group',
  'first_family',
  'first_session_with_attendance',
  'first_payment',
]
const APPROXIMATE = ['first_admin_signin', 'first_coach_signin']

function flatten(answer: Record<string, Record<string, ProbeMilestone>>): Record<string, ProbeMilestone> {
  return Object.assign({}, ...Object.values(answer)) as Record<string, ProbeMilestone>
}

test('ISSUE-1950 each contributor answers the club milestones from its own records, in the club scope only', async ({
  request,
}) => {
  const startedAt = Date.now()
  const club = await createClub(request, 'issue-1950-a')
  let other: Awaited<ReturnType<typeof createClub>> | null = null
  try {
    const admin = club.adminToken
    const today = calendarDate()

    // A first group, deleted again: a soft-deleted row still counts.
    const firstGroupFrom = Date.now()
    const section = await createStructure(request, admin, 'sections', { name: 'Sekcja próbna' })
    const firstGroup = await createGroup(request, admin, { sectionId: section, name: 'Pierwsza', kind: 'team' })
    const current = await getGroup(request, admin, firstGroup)
    const deleted = await deleteGroup(request, admin, firstGroup, current.body?.updatedAt)
    expect([200, 204], JSON.stringify(deleted.body)).toContain(deleted.status)
    const firstGroupTo = Date.now()

    // Families, coaches, a checked-off session and a payment.
    const family = await familyFor(request, club)
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening 1950',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const session = upcoming(series.sessions)[0]
    const lockToken = await startNow(request, club, session.id)
    const list = await readAttendanceList(request, family.coach.token, session.id)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    const saved = await saveAttendanceList(
      request,
      family.coach.token,
      session.id,
      { entries: [{ personId: family.younger.personId, actual: 'present' }] },
      lockToken,
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    const started = await readAttendanceList(request, family.coach.token, session.id)
    expect(started.status).toBe(200)

    await createFee(request, admin, {
      name: 'Żaki 1950',
      groupId: family.zaki,
      period: 'monthly',
      amount: 12000,
      dueDay: 10,
      validFrom: today,
    })
    const period = periodFromNow(0)
    const generated = await generate(request, admin, period)
    expect([200, 201], JSON.stringify(generated.body)).toContain(generated.status)
    const charges = await listCharges(request, admin, `&period=${period}`)
    expect(charges.length).toBeGreaterThan(0)
    const charge = await getCharge(request, admin, charges[0].id)
    const paymentFrom = Date.now()
    const payment = await recordPayment(request, admin, charge.id, charge.updatedAt, {
      amount: 5000,
      method: 'cash',
      paidOn: today,
    })
    expect(payment.status, JSON.stringify(payment.body)).toBe(201)
    const paymentTo = Date.now()

    // Club B: only its administrator.
    other = await createClub(request, 'issue-1950-b')
    const A = { tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId }
    const B = { tenantId: other.tenant.tenantId, organizationId: other.tenant.organizationId }
    const probe = clubMilestonesThroughProbe({
      clubs: [A, B, { ...A, keys: ['first_group'] }],
      signIns: [
        { ...A, userId: club.adminUserId },
        { ...A, userId: family.coach.userId },
        { ...A, userId: family.guardian.userId },
        { ...B, userId: family.coach.userId },
      ],
    })

    const [a, b, onlyGroup] = probe.milestones
    expect(a.registered).toEqual(['club_core', 'people', 'groups', 'activities', 'payments'])
    const mine = flatten(a.answer)
    expect(Object.keys(mine).sort()).toEqual([...EXACT, ...APPROXIMATE].sort())
    for (const [key, milestone] of Object.entries(mine)) {
      // Only an instant and its precision: no name, no id.
      expect(Object.keys(milestone).sort(), key).toEqual(['at', 'precision'])
      expect(milestone.precision, key).toBe(APPROXIMATE.includes(key) ? 'approximate' : 'exact')
      expect(Date.parse(milestone.at), key).toBeLessThanOrEqual(Date.now())
      // Records of this test, except the session `startNow` moved to a window that began before it (checked below).
      if (key !== 'first_session_with_attendance') {
        expect(Date.parse(milestone.at), key).toBeGreaterThanOrEqual(startedAt - 1_000)
      }
    }
    expect(Date.parse(mine.first_group.at)).toBeGreaterThanOrEqual(firstGroupFrom - 1_000)
    expect(Date.parse(mine.first_group.at)).toBeLessThanOrEqual(firstGroupTo)
    expect(Date.parse(mine.first_payment.at)).toBeGreaterThanOrEqual(paymentFrom - 1_000)
    expect(Date.parse(mine.first_payment.at)).toBeLessThanOrEqual(paymentTo)
    expect(Date.parse(mine.first_session_with_attendance.at)).toBe(
      Date.parse(String(started.body?.occurrence?.startAt)),
    )
    expect(Date.parse(mine.club_created.at)).toBeLessThanOrEqual(Date.parse(mine.first_group.at))
    expect(Date.parse(mine.first_family.at)).toBeGreaterThan(Date.parse(mine.first_group.at))

    // Club B: its own creation, never a milestone of club A.
    const theirs = flatten(b.answer)
    expect(Date.parse(theirs.club_created.at)).toBeGreaterThan(Date.parse(mine.club_created.at))
    for (const key of [
      'first_coach_invited',
      'first_coach_signin',
      'first_group',
      'first_family',
      'first_session_with_attendance',
      'first_payment',
    ]) {
      expect(theirs[key], key).toBeUndefined()
    }
    if (theirs.first_admin_signin) {
      expect(Date.parse(theirs.first_admin_signin.at)).toBeGreaterThanOrEqual(Date.parse(theirs.club_created.at))
    }

    // A contributor answers only the keys asked for.
    expect(flatten(onlyGroup.answer)).toEqual({ first_group: mine.first_group })

    // Sign-in milestones of the roles held today, in the user's own club only.
    expect(probe.signIns).toEqual([['first_admin_signin'], ['first_coach_signin'], [], []])
  } finally {
    if (other) await other.cleanup()
    await club.cleanup()
  }
})
