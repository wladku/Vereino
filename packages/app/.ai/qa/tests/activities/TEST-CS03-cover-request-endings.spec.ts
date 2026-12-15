import { expect, test } from '@playwright/test'
import {
  cancelOccurrence,
  getActivity,
  getOccurrence,
  moveOccurrence,
  updateActivity,
  zoneInstant,
} from '../_fixtures/activities'
import { OPTIMISTIC_LOCK_HEADER, call, createClub } from '../_fixtures/club'
import {
  coverClub,
  coverStatus,
  decideCover,
  oneOffTraining,
  openCover,
  readCover,
  settleCovers,
} from '../_fixtures/cover-requests'

// Coach substitutions spec TEST-CS03 (phase 1, REQ-CS04, BR-CS2, BR-CS4, AC-CS03; #1581): a cover request always ends
// in a defined state. Marek withdraws one (`withdrawn`, and he may ask again); a direct assignment by the coordinator,
// a cancellation, a move and an edit of the activity that moves its session each end the session's request (`superseded`). At the deadline (2 h before the start) the
// job confirms an accepted request — the acceptor coaches the session — and turns an open one into a reported absence:
// `expired`, an `absence_reported` entry and the session without a coach ("needs a coach"). A coach who accepted one
// request cannot accept another at the same time (409 `occurrence_coach_conflict`).
test.describe.configure({ timeout: 360_000 })

type Detail = { coachPersonId?: string | null; updatedAt?: string; substitutions?: { kind: string }[] }

test('TEST-CS03 cover requests are withdrawn, superseded, confirmed or expired at the deadline', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cs03')
  try {
    const c = await coverClub(request, club)
    const at = (start: string, end: string, name: string) =>
      oneOffTraining(request, club, {
        groupId: c.zaki,
        placeId: c.pitch,
        name,
        date: c.tomorrow,
        coachPersonId: c.coach.personId,
        start,
        end,
      })
    const detail = async (id: string) => (await getOccurrence(request, club.adminToken, id)).body as Detail

    // Withdrawn by the requester; a new request is possible afterwards.
    const morning = await at('08:00', '09:00', 'Trening poranny')
    const first = await openCover(request, c.coach.token, morning.id)
    const view = await readCover(request, c.coach.token, first)
    const notRequester = await decideCover(request, c.bartek.token, first, 'withdraw', view.body?.updatedAt)
    expect(notRequester.status, JSON.stringify(notRequester.body)).toBe(403)
    const withdrawn = await decideCover(request, c.coach.token, first, 'withdraw', view.body?.updatedAt)
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)
    expect(withdrawn.body).toMatchObject({ status: 'withdrawn' })
    const again = await decideCover(request, c.coach.token, first, 'withdraw', withdrawn.body?.updatedAt)
    expect(again.body).toMatchObject({ code: 'cover_request_changed' })
    const second = await openCover(request, c.coach.token, morning.id)

    // Superseded by a direct assignment of the coordinator.
    const assigned = await call(
      request,
      'POST',
      `/api/activities/occurrences/${morning.id}/coach`,
      c.academyCoordinator.token,
      {
        data: { coachPersonId: c.piotr.personId },
        headers: { [OPTIMISTIC_LOCK_HEADER]: String((await detail(morning.id)).updatedAt) },
      },
    )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)
    expect(await coverStatus(request, c.coach.token, second)).toBe('superseded')

    // Superseded by a cancellation.
    const noon = await at('12:00', '13:00', 'Trening południowy')
    const cancelledRequest = await openCover(request, c.coach.token, noon.id)
    const cancelled = await cancelOccurrence(
      request,
      c.academyCoordinator.token,
      noon.id,
      'Boisko zamknięte',
      noon.updatedAt,
    )
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    expect(await coverStatus(request, c.coach.token, cancelledRequest)).toBe('superseded')

    // Superseded by a move to another time.
    const afternoon = await at('14:00', '15:00', 'Trening popołudniowy')
    const movedRequest = await openCover(request, c.coach.token, afternoon.id)
    const moved = await moveOccurrence(
      request,
      c.academyCoordinator.token,
      afternoon.id,
      { startAt: zoneInstant(c.tomorrow, '14:30'), endAt: zoneInstant(c.tomorrow, '15:30') },
      afternoon.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    expect(await coverStatus(request, c.coach.token, movedRequest)).toBe('superseded')

    // Superseded by an edit of the activity that moves its session (the series re-plan, not the session's own move).
    const midMorning = await at('10:00', '11:00', 'Trening przedpołudniowy')
    const replannedRequest = await openCover(request, c.coach.token, midMorning.id)
    const activity = await getActivity(request, club.adminToken, String(midMorning.activityId))
    const replanned = await updateActivity(
      request,
      club.adminToken,
      { id: String(midMorning.activityId), startTime: '10:30', endTime: '11:30' },
      activity.body?.updatedAt,
    )
    expect(replanned.status, JSON.stringify(replanned.body)).toBe(200)
    expect(replanned.body?.sessions).toMatchObject({ updated: 1 })
    expect(await coverStatus(request, c.coach.token, replannedRequest)).toBe('superseded')

    // BR-CS2: Bartek accepts the 17:00 request; Irena's pool class at 17:00 needs cover too, but Bartek is busy then.
    const evening = await at('17:00', '18:00', 'Trening wieczorny')
    const accepted = await openCover(request, c.coach.token, evening.id)
    expect((await decideCover(request, c.bartek.token, accepted, 'accept')).status).toBe(200)
    const pool = await oneOffTraining(request, club, {
      groupId: c.poolGroup,
      placeId: c.poolPlace,
      name: 'Basen wieczorny',
      date: c.tomorrow,
      coachPersonId: c.instructor.personId,
      start: '17:30',
      end: '18:30',
    })
    const poolRequest = await openCover(request, c.instructor.token, pool.id)
    expect((await readCover(request, c.bartek.token, poolRequest)).status, 'busy: no offer').toBe(404)
    const busy = await decideCover(request, c.bartek.token, poolRequest, 'accept')
    expect(busy.status, JSON.stringify(busy.body)).toBe(409)
    expect(busy.body).toMatchObject({ code: 'occurrence_coach_conflict' })

    // An open request for the 19:00 session nobody takes.
    const late = await at('19:00', '20:00', 'Trening późny')
    const open = await openCover(request, c.coach.token, late.id)

    // Before the deadline the job leaves both alone; at 15:30 the 17:00 one is due, at 17:30 the 19:00 one.
    const early = settleCovers(club, zoneInstant(c.tomorrow, '14:50'))
    expect(early).toMatchObject({ confirmed: 0, expired: 0, failed: 0 })
    expect(await coverStatus(request, c.coach.token, accepted)).toBe('accepted')
    const first5 = settleCovers(club, zoneInstant(c.tomorrow, '15:30'))
    expect(first5).toMatchObject({ confirmed: 1, failed: 0 })
    expect(await coverStatus(request, c.coach.token, accepted)).toBe('confirmed')
    expect((await detail(evening.id)).coachPersonId).toBe(c.bartek.personId)
    const second5 = settleCovers(club, zoneInstant(c.tomorrow, '17:30'))
    expect(second5).toMatchObject({ failed: 0 })
    expect(Number(second5.expired)).toBeGreaterThanOrEqual(1)
    expect(await coverStatus(request, c.coach.token, open)).toBe('expired')
    const expiredSession = await detail(late.id)
    expect(expiredSession.coachPersonId).toBeNull()
    expect(expiredSession.substitutions?.map((entry) => entry.kind)).toEqual(['absence_reported'])
    // A second run changes nothing more.
    expect(settleCovers(club, zoneInstant(c.tomorrow, '17:31'))).toMatchObject({ confirmed: 0, expired: 0, failed: 0 })
  } finally {
    await club.cleanup()
  }
})
