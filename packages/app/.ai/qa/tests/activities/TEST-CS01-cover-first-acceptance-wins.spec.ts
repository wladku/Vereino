import { expect, test } from '@playwright/test'
import { getOccurrence, readNotifications } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import {
  askForCover,
  coverClub,
  coverStatus,
  decideCover,
  listCovers,
  oneOffTraining,
  openCover,
  readCover,
} from '../_fixtures/cover-requests'

// Coach substitutions spec TEST-CS01 (phase 1, REQ-CS01…CS03, REQ-CS09, AC-CS01, AC-CS02; #1581), rule `coordinator`:
// Marek asks for cover on tomorrow's Żaki training. The request is offered to the free club coaches Bartek and Piotr —
// never to Irena, who runs the pool group at the same time, nor to Marek — and a colleague who is no candidate reads
// 404. Bartek and Piotr accept at once: one wins, the other gets 409 `cover_request_taken`. The session stays Marek's
// until Krystyna, the academy coordinator, confirms (a stale version answers 409 `cover_request_changed`); then Bartek
// coaches it with one `substitute_assigned` entry, and the notices went to the candidates, the coordinator, Bartek
// and Marek.
test.describe.configure({ timeout: 300_000 })

type Notice = { type?: string; linkHref?: string | null }
const has = (items: readonly Notice[], type: string) => items.some((item) => item.type === type)

test('TEST-CS01 a coach asks for cover; free colleagues are offered it, the first acceptance wins and the coordinator confirms', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cs01')
  try {
    const c = await coverClub(request, club)
    const session = await oneOffTraining(request, club, {
      groupId: c.zaki,
      placeId: c.pitch,
      name: 'Trening Żaków',
      date: c.tomorrow,
      coachPersonId: c.coach.personId,
    })
    await oneOffTraining(request, club, {
      groupId: c.poolGroup,
      placeId: c.poolPlace,
      name: 'Basen wieczorny',
      date: c.tomorrow,
      coachPersonId: c.instructor.personId,
    })

    // BR-CS1: only the session's coach asks.
    const foreign = await askForCover(request, c.bartek.token, session.id)
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(422)
    expect(foreign.body).toMatchObject({ code: 'cover_not_allowed' })
    const id = await openCover(request, c.coach.token, session.id, 'Wesele kuzyna')
    const twice = await askForCover(request, c.coach.token, session.id)
    expect(twice.status, JSON.stringify(twice.body)).toBe(409)
    expect(twice.body).toMatchObject({ code: 'cover_request_exists' })

    // Candidates: Bartek and Piotr read the offer with the note; Irena (busy) and a coordinator who is no coach do not.
    for (const colleague of [c.bartek, c.piotr]) {
      const offer = await readCover(request, colleague.token, id)
      expect(offer.status, JSON.stringify(offer.body)).toBe(200)
      expect(offer.body).toMatchObject({
        role: 'candidate',
        status: 'open',
        note: 'Wesele kuzyna',
        rule: 'coordinator',
      })
    }
    expect((await readCover(request, c.instructor.token, id)).status).toBe(404)
    expect((await readCover(request, c.poolCoordinator.token, id)).status).toBe(404)
    const own = await listCovers(request, c.coach.token, 'me', session.id)
    expect(own.body?.items?.map((item) => [item.id, item.role])).toEqual([[id, 'requester']])
    const offered = await listCovers(request, c.bartek.token, 'me')
    expect(offered.body?.items?.map((item) => [item.id, item.role])).toEqual([[id, 'candidate']])
    expect((await listCovers(request, c.instructor.token, 'me')).body?.items).toEqual([])

    // The offer reached the free candidates only (in the app; the push copies it, REQ-CS09).
    await expect
      .poll(async () => has(await readNotifications(request, c.bartek.token), 'activities.cover_offered'), {
        timeout: 30_000,
      })
      .toBe(true)
    await expect
      .poll(async () => has(await readNotifications(request, c.piotr.token), 'activities.cover_offered'), {
        timeout: 30_000,
      })
      .toBe(true)
    expect(has(await readNotifications(request, c.instructor.token), 'activities.cover_offered')).toBe(false)
    expect(has(await readNotifications(request, c.coach.token), 'activities.cover_offered')).toBe(false)

    // REQ-CS02: two acceptances at once — one wins, the other is told someone was faster.
    const [first, second] = await Promise.all([
      decideCover(request, c.bartek.token, id, 'accept'),
      decideCover(request, c.piotr.token, id, 'accept'),
    ])
    const statuses = [first.status, second.status].sort()
    expect(statuses, JSON.stringify([first.body, second.body])).toEqual([200, 409])
    const loser = first.status === 409 ? first : second
    expect(loser.body).toMatchObject({ code: 'cover_request_taken' })
    const winner = first.status === 200 ? c.bartek : c.piotr
    const winnerBody = first.status === 200 ? first.body : second.body
    expect(winnerBody).toMatchObject({ status: 'accepted', acceptedByPersonId: winner.personId })
    // DD-CS01: the session stays Marek's until the confirmation.
    expect((await getOccurrence(request, club.adminToken, session.id)).body?.coachPersonId).toBe(c.coach.personId)
    const loserToken = first.status === 409 ? c.bartek.token : c.piotr.token
    const loserRead = await readCover(request, loserToken, id)
    expect(loserRead.status, JSON.stringify(loserRead.body)).toBe(404)

    // The coordinator is asked to confirm; a stale version is refused.
    await expect
      .poll(
        async () => has(await readNotifications(request, c.academyCoordinator.token), 'activities.cover_accepted'),
        { timeout: 30_000 },
      )
      .toBe(true)
    const toConfirm = await listCovers(request, c.academyCoordinator.token, 'confirm')
    expect(toConfirm.body?.items?.map((item) => [item.id, item.role])).toEqual([[id, 'confirmer']])
    expect((await listCovers(request, c.bartek.token, 'confirm')).status).toBe(403)
    const view = await readCover(request, c.academyCoordinator.token, id)
    const stale = await decideCover(request, c.academyCoordinator.token, id, 'confirm', '2020-01-01T00:00:00.000Z')
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    expect(stale.body).toMatchObject({ code: 'cover_request_changed' })
    const bartekConfirm = await decideCover(request, winner.token, id, 'confirm', view.body?.updatedAt)
    expect(bartekConfirm.status, 'a coach does not confirm').toBe(403)
    const confirmed = await decideCover(request, c.academyCoordinator.token, id, 'confirm', view.body?.updatedAt)
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
    expect(confirmed.body).toMatchObject({
      status: 'confirmed',
      coachPersonId: winner.personId,
      actingRole: 'coordinator',
    })
    expect(await coverStatus(request, c.coach.token, id)).toBe('confirmed')

    // One `substitute_assigned` entry, decided by the coordinator; the session is now the winner's.
    const detail = await getOccurrence(request, club.adminToken, session.id)
    const after = detail.body as {
      coachPersonId?: string
      substitutions?: { kind: string; newCoachPersonId: string | null; actingRole: string }[]
    }
    expect(after.coachPersonId).toBe(winner.personId)
    expect(after.substitutions?.map((entry) => [entry.kind, entry.newCoachPersonId, entry.actingRole])).toEqual([
      ['substitute_assigned', winner.personId, 'coordinator'],
    ])

    // The substitute gets "You lead a session", Marek "Your session is covered".
    await expect
      .poll(async () => has(await readNotifications(request, winner.token), 'activities.substitution_assigned'), {
        timeout: 30_000,
      })
      .toBe(true)
    await expect
      .poll(async () => has(await readNotifications(request, c.coach.token), 'activities.cover_confirmed'), {
        timeout: 30_000,
      })
      .toBe(true)
  } finally {
    await club.cleanup()
  }
})
