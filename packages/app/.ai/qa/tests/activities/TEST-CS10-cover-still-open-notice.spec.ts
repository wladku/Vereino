import { expect, test } from '@playwright/test'
import { readNotifications, zoneInstant, type NotificationItem } from '../_fixtures/activities'
import { calendarDate, createClub } from '../_fixtures/club'
import {
  coverClub,
  coverStatus,
  decideCover,
  oneOffTraining,
  openCover,
  settleCovers,
} from '../_fixtures/cover-requests'

// Coach substitutions spec TEST-CS10 (BR-CS5, J-CS02, the AC-CS03 gap of #1788; #1849): the job
// `activities:cover-requests` tells the coordinators once about a request still open 24 hours before its session.
// Marek asks for cover on tomorrow's 19:00 Żaki training and nobody takes it; Irena's 19:00 pool class has a request
// Bartek accepted. A run 24.5 h before sends nothing; a run 11 h before sends `activities.cover_still_open` to
// Krystyna, the academy coordinator, linked to the session on the panel — never to the pool coordinator, the requester
// or the coaches, and nothing for the accepted request; the request stays open. A later run sends nothing more.
test.describe.configure({ timeout: 300_000 })

const STILL_OPEN = 'activities.cover_still_open'

test('TEST-CS10 a request still open 24 hours before its session is reported to the coordinator once', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cs10')
  try {
    const c = await coverClub(request, club)
    const session = await oneOffTraining(request, club, {
      groupId: c.zaki,
      placeId: c.pitch,
      name: 'Trening Żaków',
      date: c.tomorrow,
      coachPersonId: c.coach.personId,
      start: '19:00',
      end: '20:00',
    })
    const pool = await oneOffTraining(request, club, {
      groupId: c.poolGroup,
      placeId: c.poolPlace,
      name: 'Basen wieczorny',
      date: c.tomorrow,
      coachPersonId: c.instructor.personId,
      start: '19:00',
      end: '20:00',
    })
    const open = await openCover(request, c.coach.token, session.id, 'Wesele kuzyna')
    const accepted = await openCover(request, c.instructor.token, pool.id)
    const accept = await decideCover(request, c.bartek.token, accepted, 'accept')
    expect(accept.status, JSON.stringify(accept.body)).toBe(200)

    const stillOpen = async (token: string, occurrenceId: string): Promise<NotificationItem[]> =>
      (await readNotifications(request, token)).filter(
        (item) => item.type === STILL_OPEN && item.sourceEntityId === occurrenceId,
      )

    // More than 24 hours before the start: not due yet.
    const early = settleCovers(club, zoneInstant(calendarDate(), '18:30'))
    expect(early).toMatchObject({ stillOpenNotices: 0, confirmed: 0, expired: 0, failed: 0 })
    expect(await stillOpen(c.academyCoordinator.token, session.id)).toEqual([])

    // 11 hours before (inside the 24 hours, before the 2-hour deadline): one notice for the open request only.
    const due = settleCovers(club, zoneInstant(c.tomorrow, '08:00'))
    expect(due).toMatchObject({ stillOpenNotices: 1, confirmed: 0, expired: 0, superseded: 0, failed: 0 })
    expect(await coverStatus(request, c.coach.token, open)).toBe('open')
    expect(await coverStatus(request, c.instructor.token, accepted)).toBe('accepted')
    await expect
      .poll(async () => (await stillOpen(c.academyCoordinator.token, session.id)).length, { timeout: 30_000 })
      .toBe(1)
    const [notice] = await stillOpen(c.academyCoordinator.token, session.id)
    expect(notice?.linkHref).toBe(`/backend/activities/occurrences/${session.id}`)
    expect(notice?.bodyVariables).toMatchObject({ activity: 'Trening Żaków', date: c.tomorrow, time: '19:00' })
    for (const other of [c.poolCoordinator, c.coach, c.bartek, c.piotr, c.instructor]) {
      expect(
        (await readNotifications(request, other.token)).filter((item) => item.type === STILL_OPEN),
        other.email,
      ).toEqual([])
    }
    expect(await stillOpen(c.poolCoordinator.token, pool.id)).toEqual([])

    // Once only: a later run before the deadline sends nothing more and leaves the request open.
    const again = settleCovers(club, zoneInstant(c.tomorrow, '09:00'))
    expect(again).toMatchObject({ stillOpenNotices: 0, confirmed: 0, expired: 0, failed: 0 })
    expect(await coverStatus(request, c.coach.token, open)).toBe('open')
    expect(await stillOpen(c.academyCoordinator.token, session.id)).toHaveLength(1)
  } finally {
    await club.cleanup()
  }
})
