import { expect, test } from '@playwright/test'
import { addDays, getOccurrence, moveOccurrence, weekdayOf, zoneInstant } from '../_fixtures/activities'
import { attendanceRowsOf, createNotice } from '../_fixtures/absence-notices'
import { familyFor, oneOff, startNow, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { addMembership } from '../_fixtures/groups'

// Absence notices spec TEST-AN03 (REQ-AN04, AC-AN03; #1420): the other family's guardian reports an injury of Staś
// (Żaki) from today for three weeks. A Żaki session in the range that has already started is skipped and counted. The
// notice follows the sessions afterwards: a one-off training added in the range is covered; Staś joins the pool group
// and its sessions in the range are covered; a covered session moved out of the range gets its declaration back; a
// session moved into the range is covered. Each follow-up comes from a subscriber, so the test waits for it.
test.describe.configure({ timeout: 360_000 })

type Rows = Awaited<ReturnType<typeof attendanceRowsOf>>

test('TEST-AN03 coverage follows new, moved and newly joined sessions; started sessions are skipped', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an03')
  try {
    const family = await familyFor(request, club)
    const coordinator = family.academyCoordinator.token
    const child = family.other.child.personId
    const today = calendarDate()
    const endsOn = addDays(today, 20)
    const series = await weeklySeries(request, club, coordinator, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN03',
      type: 'training',
      weekday: weekdayOf(addDays(today, 3)),
      start: '17:00',
      end: '18:30',
    })
    const [started, s1, s2, s3] = upcoming(series.sessions)
    // The first session has started (it keeps its slot date; it starts today, inside the range).
    await startNow(request, club, started.id, { sameDay: true })

    const notice = await createNotice(request, family.other.guardian.token, {
      personId: child,
      kind: 'range',
      startsOn: today,
      endsOn,
      category: 'injury',
      note: 'Skręcona kostka',
    })
    expect(notice.status, JSON.stringify(notice.body)).toBe(201)
    const noticeId = String(notice.body?.id)
    expect(notice.body?.skippedStarted).toBe(1)
    expect([...(notice.body?.coveredSessions ?? [])].sort()).toEqual([s1.id, s2.id].sort())
    expect((await attendanceRowsOf(club, child, [started.id])).get(started.id)).toBeUndefined()

    const covered = (rows: Rows, id: string) => rows.get(id)?.absence_notice_id === noticeId
    const waitCovered = (id: string, expected: boolean) =>
      expect
        .poll(async () => covered(await attendanceRowsOf(club, child, [id]), id), { timeout: 60_000 })
        .toBe(expected)

    // A one-off training added in the range.
    const extra = await oneOff(request, club, coordinator, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening dodatkowy AN03',
      type: 'training',
      weekday: weekdayOf(addDays(today, 5)),
      fromDaysAhead: 5,
      start: '16:00',
      end: '17:00',
    })
    await waitCovered(extra.session.id, true)

    // Staś joins the pool group: its sessions in the range are covered.
    const pool = await weeklySeries(request, club, family.poolCoordinator.token, {
      groupId: family.poolGroup,
      placeId: family.poolPlace,
      name: 'Basen AN03',
      type: 'training',
      weekday: weekdayOf(addDays(today, 4)),
      start: '18:00',
      end: '19:00',
    })
    const poolInRange = upcoming(pool.sessions).filter((session) => String(session.occurrenceDate) <= endsOn)
    expect(poolInRange.length).toBeGreaterThanOrEqual(2)
    await addMembership(request, club.adminToken, {
      groupId: family.poolGroup,
      personId: child,
      role: 'participant',
      validFrom: today,
    })
    for (const session of poolInRange) await waitCovered(session.id, true)

    // A covered session moved out of the range goes back to no answer; one moved into it is covered.
    const outDate = addDays(endsOn, 2)
    const before = await getOccurrence(request, coordinator, s2.id)
    const out = await moveOccurrence(
      request,
      coordinator,
      s2.id,
      { startAt: zoneInstant(outDate, '17:00'), endAt: zoneInstant(outDate, '18:30') },
      before.body?.updatedAt,
    )
    expect(out.status, JSON.stringify(out.body)).toBe(200)
    await waitCovered(s2.id, false)
    expect((await attendanceRowsOf(club, child, [s2.id])).get(s2.id)).toMatchObject({
      declared: 'unknown',
      absence_notice_id: null,
    })
    const inDate = addDays(endsOn, -1)
    const later = await getOccurrence(request, coordinator, s3.id)
    const into = await moveOccurrence(
      request,
      coordinator,
      s3.id,
      { startAt: zoneInstant(inDate, '17:00'), endAt: zoneInstant(inDate, '18:30') },
      later.body?.updatedAt,
    )
    expect(into.status, JSON.stringify(into.body)).toBe(200)
    await waitCovered(s3.id, true)
    // The session that kept its place in the range keeps the notice.
    expect(covered(await attendanceRowsOf(club, child, [s1.id]), s1.id)).toBe(true)
  } finally {
    await club.cleanup()
  }
})
