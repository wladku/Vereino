import { expect, test } from '@playwright/test'
import { CLUB_ZONE, wallTime, zoneDate } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { askForCover, coverClub, listCovers, oneOffTraining, openCover } from '../_fixtures/cover-requests'

// Coach substitutions spec TEST-CS09 (BR-CS1, owner decision on #1592, 2026-12-14): a coach may ask for cover only until
// the deadline two hours before the start. Sessions start at a wall time of the club zone (Europe/Warsaw) picked from
// the real clock, because the route asks the real "now": Marek's session starts 2 h + 1…2 min from now and his request
// opens; Irena's starts 2 h − 0…1 min from now and hers is refused with 422 `cover_not_allowed`, problem
// `past_deadline`, and no request is left behind.
test.describe.configure({ timeout: 300_000 })

const MINUTE_MS = 60_000

/** The club-zone date and `HH:mm` of a session starting `minutes` after the current whole minute, ending 30 min later. */
function sessionAt(minutes: number): { date: string; start: string; end: string; crossesMidnight: boolean } {
  const startMs = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS + minutes * MINUTE_MS
  const start = new Date(startMs).toISOString()
  const end = new Date(startMs + 30 * MINUTE_MS).toISOString()
  return {
    date: zoneDate(start, CLUB_ZONE),
    start: wallTime(start, CLUB_ZONE),
    end: wallTime(end, CLUB_ZONE),
    crossesMidnight: zoneDate(end, CLUB_ZONE) !== zoneDate(start, CLUB_ZONE),
  }
}

test('TEST-CS09 a cover request opens until 2 hours before the start and is refused after the deadline', async ({
  request,
}) => {
  const open = sessionAt(122)
  const late = sessionAt(120)
  // A one-off session ends on its start day; between 21:28 and 21:59 club time one of them would cross midnight.
  test.skip(
    open.crossesMidnight || late.crossesMidnight,
    'a session from now + 2 hours would cross midnight in the club zone',
  )
  const club = await createClub(request, 'test-cs09')
  try {
    const c = await coverClub(request, club)
    const later = await oneOffTraining(request, club, {
      groupId: c.zaki,
      placeId: c.pitch,
      name: 'Trening Żaków',
      date: open.date,
      start: open.start,
      end: open.end,
      coachPersonId: c.coach.personId,
    })
    const sooner = await oneOffTraining(request, club, {
      groupId: c.poolGroup,
      placeId: c.poolPlace,
      name: 'Basen',
      date: late.date,
      start: late.start,
      end: late.end,
      coachPersonId: c.instructor.personId,
    })

    // 2 hours and at least 1 minute before the start: the request opens.
    await openCover(request, c.coach.token, later.id, 'Wesele kuzyna')

    // Less than 2 hours before the start: refused, so nobody is offered a session they could not take.
    const refused = await askForCover(request, c.instructor.token, sooner.id, 'Za późno')
    expect(refused.status, JSON.stringify(refused.body)).toBe(422)
    expect(refused.body).toMatchObject({ code: 'cover_not_allowed', problem: 'past_deadline' })
    const none = await listCovers(request, c.instructor.token, 'me', sooner.id)
    expect(none.status, JSON.stringify(none.body)).toBe(200)
    expect(none.body?.items).toEqual([])
  } finally {
    await club.cleanup()
  }
})
