import { expect, test, type APIRequestContext } from '@playwright/test'
import { addDays, createActivity, moveOccurrence } from '../_fixtures/activities'
import { createNotice } from '../_fixtures/absence-notices'
import { familyFor, saveAttendanceList, sessionsOf } from '../_fixtures/attendance'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { certifyClub, szspList } from '../_fixtures/szsp'

// Absence notices spec TEST-AN07 (REQ-AN08, AC-AN07; #1420): a certified school's Żaki training. The guardian reports
// absence notices for Hania and Kuba from today; the training moves to start in 20 minutes (still inside the range, so
// both stay covered). The coach marks Hania absent, Kuba present (he came anyway) and Staś absent (no notice) and
// closes the session. Through the unchanged rules the SZSP view shows Hania excused, Kuba present and Staś absent; the
// PZPN attendance CSV the same in Polish; the declaration share counts Hania's absence as reported before the start.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function attendanceCsv(request: APIRequestContext, token: string, query: Record<string, string>) {
  const params = new URLSearchParams({ ...query, format: 'csv' })
  const response = await request.get(`/api/activities/reports/pzpn-attendance?${params.toString()}`, {
    headers: { authorization: `Bearer ${token}`, cookie: 'locale=pl' },
  })
  return { status: response.status(), text: await response.text() }
}

test('TEST-AN07 a covered absence is excused in the SZSP view, the PZPN CSV and the declaration share', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an07')
  try {
    const family = await familyFor(request, club)
    await certifyClub(request, club, 'gold', [family.academy])
    const today = calendarDate()
    const activity = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening AN07',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(today, 5),
      startTime: '08:00',
      endTime: '09:00',
    })
    const session = (await sessionsOf(request, club, activity.id)).at(0)
    if (!session) throw new Error('[test] the activity has no session')
    for (const personId of [family.younger.personId, family.elder.personId]) {
      const notice = await createNotice(request, family.guardian.token, {
        personId,
        kind: 'range',
        startsOn: today,
        endsOn: addDays(today, 6),
        category: 'illness',
      })
      expect(notice.status, JSON.stringify(notice.body)).toBe(201)
      expect(notice.body?.coveredSessions).toEqual([session.id])
    }
    const soon = Date.now() + 20 * 60_000
    const moved = await moveOccurrence(
      request,
      club.adminToken,
      session.id,
      { startAt: new Date(soon).toISOString(), endAt: new Date(soon + 60 * 60_000).toISOString() },
      session.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    const marked = await saveAttendanceList(
      request,
      family.coach.token,
      session.id,
      {
        entries: [
          { personId: family.younger.personId, actual: 'absent' },
          { personId: family.elder.personId, actual: 'present' },
          { personId: family.other.child.personId, actual: 'absent' },
        ],
        complete: true,
      },
      moved.body?.updatedAt,
    )
    expect(marked.status, JSON.stringify(marked.body)).toBe(200)

    // The SZSP view.
    const view = await szspList(request, family.academyCoordinator.token, {
      groupId: family.zaki,
      from: addDays(today, -1),
      to: addDays(today, 1),
    })
    const item = view.items.find((entry) => entry.occurrenceId === session.id)
    const statusOf = (personId: string) => item?.attendance.find((player) => player.personId === personId)?.status
    expect(statusOf(family.younger.personId)).toBe('excused')
    expect(statusOf(family.elder.personId)).toBe('present')
    expect(statusOf(family.other.child.personId)).toBe('absent')

    // The PZPN attendance CSV (Polish statuses).
    const csv = await attendanceCsv(request, family.coach.token, {
      groupId: family.zaki,
      from: addDays(today, -1),
      to: addDays(today, 1),
    })
    expect(csv.status, csv.text).toBe(200)
    const lines = csv.text.split('\r\n')
    const line = (lastName: string, firstName: string) =>
      lines.find((entry) => entry.includes(`${lastName}`) && entry.includes(firstName)) ?? ''
    expect(line('Kowalska', 'Hania')).toMatch(/Usprawiedliwiony$/)
    expect(line('Kowalski', 'Kuba')).toMatch(/Obecny$/)
    expect(line('Nowak', 'Stanislaw')).toMatch(/Nieobecny$/)

    // The declaration share: two absences, one of them reported before the start.
    const share = await call<{ items?: { sectionId: string; absence: { declared: number; total: number } }[] }>(
      request,
      'GET',
      // The share still reads the series slot date (`occurrence_date`, today + 5) of the moved session.
      `/api/activities/reports/declaration-share?from=${addDays(today, -1)}&to=${addDays(today, 6)}`,
      club.adminToken,
    )
    expect(share.status, JSON.stringify(share.body)).toBe(200)
    expect(share.body?.items?.find((row) => row.sectionId === family.academy)?.absence).toMatchObject({
      declared: 1,
      total: 2,
    })
  } finally {
    await club.cleanup()
  }
})
