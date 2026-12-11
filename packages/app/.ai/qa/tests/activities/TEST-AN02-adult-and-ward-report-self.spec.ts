import { expect, test } from '@playwright/test'
import { addDays, readNotifications, weekdayOf } from '../_fixtures/activities'
import { attendanceRowsOf, createNotice, listNotices } from '../_fixtures/absence-notices'
import { createPolicy, familyFor, memberAccount, upcoming, weeklySeries } from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { addMembership } from '../_fixtures/groups'

// Absence notices spec TEST-AN02 (REQ-AN02, DD-AN10, Q-AN01; #1420): an adult member of Żaki reports their own illness
// for a range — every covered session holds a final "no" linked to the notice, reported as `self`. Under a group
// policy `guardian_confirm` the 16-year-old with an own account reports his own absence: each covered declaration
// waits for the guardian (`pending_guardian`) and the guardian is asked to confirm. The other family's guardian may not
// report for him (403).
test.describe.configure({ timeout: 300_000 })

test('TEST-AN02 an adult reports for themself (final); a ward with an account follows the declaration policy (pending, guardian asked)', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an02')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const adultId = await createPerson(request, club.adminToken, {
      firstName: 'Ewa',
      lastName: 'Dorosła',
      birthDate: birthDateTurning(30),
    })
    await addMembership(request, club.adminToken, {
      groupId: family.zaki,
      personId: adultId,
      role: 'participant',
      validFrom: addDays(today, -30),
    })
    const adult = await memberAccount(request, club, adultId, 'ewa')
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN02',
      type: 'training',
      weekday: weekdayOf(addDays(today, 3)),
      start: '17:00',
      end: '18:30',
    })
    const startsOn = addDays(today, 1)
    const endsOn = addDays(today, 11)
    const inRange = upcoming(series.sessions)
      .filter((session) => String(session.occurrenceDate) >= startsOn && String(session.occurrenceDate) <= endsOn)
      .map((session) => session.id)
    expect(inRange).toHaveLength(2)

    // The adult: final declarations, reported as `self`.
    const own = await createNotice(request, adult.token, {
      personId: adult.personId,
      kind: 'range',
      startsOn,
      endsOn,
      category: 'illness',
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)
    expect([...(own.body?.coveredSessions ?? [])].sort()).toEqual([...inRange].sort())
    const adultRows = await attendanceRowsOf(club, adult.personId, inRange)
    for (const id of inRange) {
      expect(adultRows.get(id)).toMatchObject({
        declared: 'no',
        declaration_status: 'final',
        source: 'notice',
        absence_notice_id: own.body?.id,
      })
    }
    const adultList = await listNotices(request, adult.token, `personId=${adult.personId}`)
    expect(adultList.status).toBe(200)
    expect(adultList.body?.items?.[0]).toMatchObject({ reportedAs: 'self', category: 'illness', open: true })

    // The ward with an account under `guardian_confirm`: pending declarations, the guardian is asked.
    await createPolicy(request, club.adminToken, {
      scope: 'group',
      groupId: family.zaki,
      minorDeclarationMode: 'guardian_confirm',
      confirmTimeoutHours: 24,
      defaultAfterTimeout: 'declared',
    })
    const ward = await createNotice(request, family.elder.token, {
      personId: family.elder.personId,
      kind: 'range',
      startsOn,
      endsOn,
      category: 'other',
    })
    expect(ward.status, JSON.stringify(ward.body)).toBe(201)
    const wardRows = await attendanceRowsOf(club, family.elder.personId, inRange)
    for (const id of inRange) {
      expect(wardRows.get(id)).toMatchObject({
        declared: 'no',
        declaration_status: 'pending_guardian',
        absence_notice_id: ward.body?.id,
      })
    }
    await expect
      .poll(
        async () =>
          (await readNotifications(request, family.guardian.token, '&type=activities.guardian_confirmation_needed'))
            .length,
        { timeout: 30_000 },
      )
      .toBe(inRange.length)

    // Another family's guardian may not report for the ward.
    const foreign = await createNotice(request, family.other.guardian.token, {
      personId: family.elder.personId,
      kind: 'range',
      startsOn,
      endsOn,
      category: 'injury',
    })
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(403)
  } finally {
    await club.cleanup()
  }
})
