import { expect, test } from '@playwright/test'
import { addDays, weekdayOf } from '../_fixtures/activities'
import {
  attendanceRowsOf,
  createNotice,
  endNotice,
  readNotice,
  updateNotice,
  withdrawNotice,
} from '../_fixtures/absence-notices'
import { declare, familyFor, startNow, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { updateClubSettings } from '../_fixtures/members'

// Absence notices spec TEST-AN04 (REQ-AN05, DD-AN07, AC-AN04; #1420): trainings take confirmations in this club. A
// notice covers Hania's next four sessions; the guardian then says "yes" for the third. "Back from" the second
// session's day ends the notice: the second and the fourth go back to no answer, the third keeps the "yes", the first
// keeps the notice's "no". A second notice for Kuba, until further notice, is withdrawn after its first session has
// started: every future declaration it wrote is cleared, the started one is kept. A stale version answers 409, and a
// closed notice refuses further changes (409).
test.describe.configure({ timeout: 300_000 })

test('TEST-AN04 ending restores only what the notice still holds; withdrawing clears the future and keeps the past; stale 409', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an04')
  try {
    const family = await familyFor(request, club)
    const settings = await updateClubSettings(request, club.adminToken, { declarationKinds: { training: 'confirm' } })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN04',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const [a, b, c, d] = upcoming(series.sessions)
    const ids = [a.id, b.id, c.id, d.id]
    const guardian = family.guardian.token
    const hania = family.younger.personId

    const first = await createNotice(request, guardian, {
      personId: hania,
      kind: 'range',
      startsOn: addDays(today, 1),
      endsOn: String(d.occurrenceDate),
      category: 'injury',
    })
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    expect([...(first.body?.coveredSessions ?? [])].sort()).toEqual([...ids].sort())
    const firstId = String(first.body?.id)

    // The guardian changes her mind for the third session.
    const yes = await declare(request, guardian, { occurrenceId: c.id, personId: hania, declared: 'yes' })
    expect(yes.status, JSON.stringify(yes.body)).toBe(200)

    const read = await readNotice(request, guardian, firstId)
    expect(read.status).toBe(200)
    const ended = await endNotice(request, guardian, firstId, {
      backOn: String(b.occurrenceDate),
      updatedAt: read.body?.updatedAt,
    })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    expect(ended.body?.status).toBe('ended')
    const rows = await attendanceRowsOf(club, hania, ids)
    expect(rows.get(a.id)).toMatchObject({ declared: 'no', absence_notice_id: firstId })
    expect(rows.get(b.id)).toMatchObject({ declared: 'unknown', absence_notice_id: null })
    expect(rows.get(c.id)).toMatchObject({ declared: 'yes', absence_notice_id: null })
    expect(rows.get(d.id)).toMatchObject({ declared: 'unknown', absence_notice_id: null })
    const endedRead = await readNotice(request, guardian, firstId)
    expect(endedRead.body).toMatchObject({
      status: 'ended',
      endsOn: addDays(String(b.occurrenceDate), -1),
      open: false,
    })
    // A closed notice takes no further change.
    const again = await withdrawNotice(request, guardian, firstId, { updatedAt: endedRead.body?.updatedAt })
    expect(again.status, JSON.stringify(again.body)).toBe(409)
    expect(again.body?.code).toBe('activities_absence_notice_closed')

    // Kuba until further notice; the first session starts; a stale change answers 409; the withdrawal clears the rest.
    const kuba = family.elder.personId
    const second = await createNotice(request, guardian, {
      personId: kuba,
      kind: 'open',
      startsOn: addDays(today, 1),
      category: 'illness',
    })
    expect(second.status, JSON.stringify(second.body)).toBe(201)
    const secondId = String(second.body?.id)
    expect(second.body?.coveredSessions).toEqual(expect.arrayContaining(ids))
    await startNow(request, club, a.id)
    const stale = await updateNotice(request, guardian, secondId, {
      kind: 'open',
      startsOn: addDays(today, 1),
      category: 'other',
      updatedAt: '2020-01-01T00:00:00.000Z',
    })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    const current = await readNotice(request, guardian, secondId)
    const withdrawn = await withdrawNotice(request, guardian, secondId, {
      reason: 'Pomyłka',
      updatedAt: current.body?.updatedAt,
    })
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)
    expect(withdrawn.body?.status).toBe('withdrawn')
    const kubaRows = await attendanceRowsOf(club, kuba, ids)
    expect(kubaRows.get(a.id)).toMatchObject({ declared: 'no', absence_notice_id: secondId })
    for (const id of [b.id, c.id, d.id]) {
      expect(kubaRows.get(id)).toMatchObject({ declared: 'unknown', absence_notice_id: null })
    }
  } finally {
    await club.cleanup()
  }
})
