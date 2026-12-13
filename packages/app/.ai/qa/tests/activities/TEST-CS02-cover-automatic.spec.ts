import { expect, test } from '@playwright/test'
import { getOccurrence, readNotifications } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { coverClub, decideCover, oneOffTraining, openCover, readCover } from '../_fixtures/cover-requests'
import { updateClubSettings } from '../_fixtures/members'

// Coach substitutions spec TEST-CS02 (phase 1, REQ-CS03, DD-CS04, AC-CS02; #1581): under the club setting
// `cover_confirmation = automatic` a colleague's acceptance is the confirmation — Bartek becomes the coach at once,
// the history entry is decided by him as a coach, nobody is asked to confirm, and Marek is told his session is covered.
test.describe.configure({ timeout: 300_000 })

test('TEST-CS02 under the automatic rule an acceptance takes effect at once', async ({ request }) => {
  const club = await createClub(request, 'test-cs02')
  try {
    const c = await coverClub(request, club)
    const settings = await updateClubSettings(request, club.adminToken, { coverConfirmation: 'automatic' })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    expect(settings.body).toMatchObject({ coverConfirmation: 'automatic' })
    const session = await oneOffTraining(request, club, {
      groupId: c.zaki,
      placeId: c.pitch,
      name: 'Trening Żaków',
      date: c.tomorrow,
      coachPersonId: c.coach.personId,
    })
    const id = await openCover(request, c.coach.token, session.id)
    expect((await readCover(request, c.bartek.token, id)).body).toMatchObject({ rule: 'automatic' })

    const accepted = await decideCover(request, c.bartek.token, id, 'accept')
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    expect(accepted.body).toMatchObject({ status: 'confirmed', coachPersonId: c.bartek.personId, actingRole: 'coach' })
    const detail = (await getOccurrence(request, club.adminToken, session.id)).body as {
      coachPersonId?: string
      substitutions?: { kind: string; newCoachPersonId: string | null; actingRole: string; decidedByPersonId: string }[]
    }
    expect(detail.coachPersonId).toBe(c.bartek.personId)
    expect(
      detail.substitutions?.map((entry) => [
        entry.kind,
        entry.newCoachPersonId,
        entry.actingRole,
        entry.decidedByPersonId,
      ]),
    ).toEqual([['substitute_assigned', c.bartek.personId, 'coach', c.bartek.personId]])

    await expect
      .poll(
        async () =>
          (await readNotifications(request, c.coach.token)).some((item) => item.type === 'activities.cover_confirmed'),
        { timeout: 30_000 },
      )
      .toBe(true)
    // Nobody confirms: no coordinator notice, and Bartek (who acted) gets no "You lead a session" notice.
    expect(
      (await readNotifications(request, c.academyCoordinator.token)).some(
        (item) => item.type === 'activities.cover_accepted',
      ),
    ).toBe(false)
    expect(
      (await readNotifications(request, c.bartek.token)).some(
        (item) => item.type === 'activities.substitution_assigned',
      ),
    ).toBe(false)
  } finally {
    await club.cleanup()
  }
})
