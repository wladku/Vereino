import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, readNotifications, weekdayOf } from '../_fixtures/activities'
import { attendanceRowsOf, createNotice, readNotice } from '../_fixtures/absence-notices'
import { familyFor, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub, mercato, type Club } from '../_fixtures/club'

// Absence notices spec TEST-AN09 (REQ-AN10, REQ-AN12, J-AN04, Q-AN02, Q-AN06, AC-AN09, AC-AN11; #1421): Kuba is away
// until further notice and his expected return is today; Hania's injury with a note ended 31 days ago (set in the
// database: no route backdates a notice), her illness 5 days ago. The daily job (`activities absence-notices-daily`, the
// club job's return checks and retention) asks the guardian once "is Kuba back?", linking to the notice, and clears
// the category and the note of the 31-day-old notice only — its dates, status and the excused declaration stay. A
// second run the same day changes nothing.
test.describe.configure({ timeout: 360_000 })

const RETURN_CHECK = 'activities.absence_notice_return_check'

type StoredNotice = {
  category: string | null
  note: string | null
  status: string
  ends_on: string | null
  category_cleared_at: Date | null
}

async function storedNotice(club: Club, id: string): Promise<StoredNotice | undefined> {
  return withClient(async (client) => {
    const result = await client.query<StoredNotice>(
      `select category, note, status, to_char(ends_on, 'YYYY-MM-DD') as ends_on, category_cleared_at
         from activities_absence_notices where tenant_id = $1 and id = $2`,
      [club.tenant.tenantId, id],
    )
    return result.rows[0]
  })
}

async function backdate(club: Club, id: string, set: string, values: unknown[]): Promise<void> {
  await withClient((client) =>
    client.query(`update activities_absence_notices set ${set} where tenant_id = $1 and id = $2`, [
      club.tenant.tenantId,
      id,
      ...values,
    ]),
  )
}

function runDaily(club: Club) {
  return mercato([
    'activities',
    'absence-notices-daily',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
  ]) as { counts?: { reminded: number; unreachable: number; cleared: number } }
}

test('TEST-AN09 the daily job asks about the return once and clears the reason after retention', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an09')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN09',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const session = upcoming(series.sessions)[0]
    const guardian = family.guardian.token

    const open = await createNotice(request, guardian, {
      personId: family.elder.personId,
      kind: 'open',
      startsOn: addDays(today, 1),
      expectedReturnOn: addDays(today, 3),
      category: 'illness',
    })
    expect(open.status, JSON.stringify(open.body)).toBe(201)
    const openId = String(open.body?.id)
    await backdate(club, openId, 'starts_on = $3, expected_return_on = $4', [addDays(today, -10), today])

    const old = await createNotice(request, guardian, {
      personId: family.younger.personId,
      kind: 'session',
      occurrenceId: session.id,
      category: 'injury',
      note: 'Skręcona kostka',
    })
    expect(old.status, JSON.stringify(old.body)).toBe(201)
    const oldId = String(old.body?.id)
    await backdate(club, oldId, `status = 'ended', ends_on = $3, closed_at = now() - interval '31 days'`, [
      addDays(today, -31),
    ])

    const recent = await createNotice(request, guardian, {
      personId: family.younger.personId,
      kind: 'range',
      startsOn: addDays(today, 20),
      endsOn: addDays(today, 22),
      category: 'illness',
      note: 'Grypa',
    })
    expect(recent.status, JSON.stringify(recent.body)).toBe(201)
    const recentId = String(recent.body?.id)
    await backdate(club, recentId, `status = 'ended', ends_on = $3, closed_at = now() - interval '5 days'`, [
      addDays(today, -5),
    ])
    const versionBefore = (await readNotice(request, guardian, openId)).body?.updatedAt

    const first = runDaily(club)
    expect(first.counts).toEqual({ reminded: 1, unreachable: 0, cleared: 1 })

    const asked = async () => (await readNotifications(request, guardian)).filter((item) => item.type === RETURN_CHECK)
    await expect.poll(async () => (await asked()).length, { timeout: 30_000 }).toBe(1)
    const [reminder] = await asked()
    expect(reminder.linkHref).toBe(`/club/absence-notices/${openId}`)
    expect(reminder.titleVariables?.firstName).toBe(family.elder.firstName)
    // The reminder is no change of the notice: a form open on the guardian's phone does not turn stale.
    expect((await readNotice(request, guardian, openId)).body?.updatedAt).toBe(versionBefore)

    expect(await storedNotice(club, oldId)).toMatchObject({
      category: null,
      note: null,
      status: 'ended',
      ends_on: addDays(today, -31),
    })
    expect((await storedNotice(club, oldId))?.category_cleared_at).not.toBeNull()
    const cleared = await readNotice(request, guardian, oldId)
    expect(cleared.body).toMatchObject({ category: null, hasNote: false, note: null })
    // The excused declaration stays with the attendance.
    const rows = await attendanceRowsOf(club, family.younger.personId, [session.id])
    expect(rows.get(session.id)).toMatchObject({ declared: 'no', absence_notice_id: oldId })
    const kept = await storedNotice(club, recentId)
    expect(kept?.category).toBe('illness')
    expect(kept?.note).not.toBeNull()
    expect(kept?.category_cleared_at).toBeNull()
    expect((await storedNotice(club, openId))?.category).toBe('illness')

    const second = runDaily(club)
    expect(second.counts).toEqual({ reminded: 0, unreachable: 0, cleared: 0 })
    expect((await asked()).length).toBe(1)
  } finally {
    await club.cleanup()
  }
})
