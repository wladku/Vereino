import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { certifyClub, markPlanned, mondayOf, runSzspPlanningReminders, szspList } from '../_fixtures/szsp'

// SZSP copy view spec TEST-SZ03 (REQ-SZ04, DD-SZ10, Q-SZ03; #1020): a green club whose school team Żaki has unplanned
// sessions in a coming week, and a pool group (another section) with sessions too. On the Saturday before that week the
// daily `activities:szsp-planning-reminders` job sends one digest, in the app and by e-mail, to the team's coach and to
// the academy's coordinator — nobody of the pool — and a second run sends nothing. Before the Saturday nothing is due;
// for a week whose sessions are all marked as planned nothing is sent.
test.describe.configure({ timeout: 360_000 })

/** The channels each person got for the dispatches whose key starts with `prefix`. */
async function deliveries(club: Club, prefix: string): Promise<Map<string, string[]>> {
  return withClient(async (client) => {
    const rows = await client.query<{ person_id: string | null; channel: string }>(
      `select r.person_id, r.channel
         from foundation_dispatches d join foundation_deliveries r on r.dispatch_id = d.id
        where d.tenant_id = $1 and d.organization_id = $2 and d.idempotency_key like $3`,
      [club.tenant.tenantId, club.tenant.organizationId, `${prefix}%`],
    )
    const result = new Map<string, string[]>()
    for (const row of rows.rows) {
      if (!row.person_id) continue
      result.set(row.person_id, [...(result.get(row.person_id) ?? []), row.channel].sort())
    }
    return result
  })
}

async function sessionOn(
  request: APIRequestContext,
  club: Club,
  token: string,
  data: { groupId: string; placeId: string; coachPersonId: string; startsOn: string; name: string },
): Promise<string> {
  const activity = await createActivity(request, token, {
    ...data,
    type: 'training',
    startTime: '17:00',
    endTime: '18:00',
  })
  const session = (await sessionsOf(request, club, activity.id)).at(0)
  if (!session) throw new Error(`[test] activity ${activity.id} has no session`)
  return session.id
}

test('TEST-SZ03 SZSP planning digest: once per recipient and period, school teams only, none once planned', async ({
  request,
}) => {
  const club = await createClub(request, 'test-sz03')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    await certifyClub(request, club, 'green', [family.academy])
    const week = addDays(mondayOf(calendarDate()), 14)
    const saturday = addDays(week, -2)
    for (const offset of [0, 3]) {
      await sessionOn(request, club, admin, {
        groupId: family.zaki,
        placeId: family.pitch,
        coachPersonId: family.coach.personId,
        startsOn: addDays(week, offset),
        name: `Trening SZ03 ${String(offset)}`,
      })
    }
    await sessionOn(request, club, admin, {
      groupId: family.poolGroup,
      placeId: family.poolPlace,
      coachPersonId: family.instructor.personId,
      startsOn: addDays(week, 1),
      name: 'Basen SZ03',
    })

    // Friday: not in the reminder window yet.
    expect(runSzspPlanningReminders(club, addDays(saturday, -1)).counts).toMatchObject({ reminded: 0, failed: 0 })

    // Saturday: the coach and the academy coordinator, once each, in the app and by e-mail.
    const first = runSzspPlanningReminders(club, saturday)
    expect(first.counts).toMatchObject({ teams: 1, unplanned: 2, reminded: 2, failed: 0 })
    const sent = await deliveries(club, 'szsp-plan:')
    expect([...sent.keys()].sort()).toEqual([family.academyCoordinator.personId, family.coach.personId].sort())
    expect(sent.get(family.coach.personId)).toEqual(['email', 'in_app'])
    expect(sent.get(family.academyCoordinator.personId)).toEqual(['email', 'in_app'])
    expect(await deliveries(club, `szsp-plan:${family.coach.personId}:${week}`)).toHaveProperty('size', 1)

    // A second run on Sunday (still before the deadline) sends nothing new.
    expect(runSzspPlanningReminders(club, addDays(saturday, 1)).counts).toMatchObject({ reminded: 0, failed: 0 })
    expect((await deliveries(club, 'szsp-plan:')).size).toBe(2)

    // The week after: its only session is marked as planned, so its Saturday sends nothing.
    const nextWeek = addDays(week, 7)
    await sessionOn(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(nextWeek, 2),
      name: 'Trening SZ03 później',
    })
    const query = { groupId: family.zaki, from: nextWeek, to: addDays(nextWeek, 6) }
    const list = await szspList(request, family.coach.token, query)
    expect(list.items).toHaveLength(1)
    const marked = await markPlanned(request, family.coach.token, true, [
      { occurrenceId: list.items[0].occurrenceId, fingerprint: list.items[0].plannedFingerprint },
    ])
    expect(marked.status, JSON.stringify(marked.body)).toBe(200)
    const later = runSzspPlanningReminders(club, addDays(nextWeek, -2))
    expect(later.counts).toMatchObject({ teams: 1, unplanned: 0, reminded: 0, failed: 0 })
    expect(await deliveries(club, `szsp-plan:${family.coach.personId}:${nextWeek}`)).toHaveProperty('size', 0)
  } finally {
    await club.cleanup()
  }
})
