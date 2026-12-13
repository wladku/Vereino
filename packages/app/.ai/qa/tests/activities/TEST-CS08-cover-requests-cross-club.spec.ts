import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  askForCover,
  coverClub,
  decideCover,
  listCovers,
  oneOffTraining,
  openCover,
  readCover,
} from '../_fixtures/cover-requests'
import { signedInStaff } from '../_fixtures/groups'

// Coach substitutions spec TEST-CS08 (phase 1 routes, REQ-CS10, AC-CS07; #1581; D-034): club A never reads or changes
// club B's cover requests. Club A's administrator and a coach of club A address club B's session and request on every
// phase 1 route and get 404 — the answer of an id that exists nowhere — and club A's lists hold none of club B's
// requests. (The route inventory runs the same probes for every role in `ISSUE-628`; club export and deletion cover
// `activities_cover_requests` through the club tables list, `TEST-M07`.)
test.describe.configure({ timeout: 300_000 })

const NOWHERE = '00000000-0000-4000-8000-000000000000'

test('TEST-CS08 club A gets 404 for club B cover requests on every route', async ({ request }) => {
  const clubB = await createClub(request, 'test-cs08-b')
  const clubA = await createClub(request, 'test-cs08-a')
  try {
    const b = await coverClub(request, clubB)
    const session = await oneOffTraining(request, clubB, {
      groupId: b.zaki,
      placeId: b.pitch,
      name: 'Trening Żaków',
      date: b.tomorrow,
      coachPersonId: b.coach.personId,
    })
    const id = await openCover(request, b.coach.token, session.id, 'Kurs')
    const coachA = await signedInStaff(request, clubA, { firstName: 'Adam', lastName: 'Obcy', role: 'coach' })

    for (const token of [clubA.adminToken, coachA.token]) {
      for (const target of [id, NOWHERE]) {
        expect((await readCover(request, token, target)).status, `read ${target}`).toBe(404)
        for (const action of ['accept', 'withdraw'] as const) {
          const answer = await decideCover(request, token, target, action, '2020-01-01T00:00:00.000Z')
          expect(answer.status, `${action} ${target} ${JSON.stringify(answer.body)}`).toBe(404)
        }
      }
      expect((await askForCover(request, token, session.id)).status).toBe(404)
      expect((await askForCover(request, token, NOWHERE)).status).toBe(404)
      const mine = await listCovers(request, token, 'me')
      expect(mine.status).toBe(200)
      expect(JSON.stringify(mine.body)).not.toContain(id)
    }
    for (const target of [id, NOWHERE]) {
      for (const action of ['confirm', 'decline'] as const) {
        const answer = await decideCover(request, clubA.adminToken, target, action, '2020-01-01T00:00:00.000Z')
        expect(answer.status, `${action} ${target} ${JSON.stringify(answer.body)}`).toBe(404)
      }
    }
    const toConfirm = await listCovers(request, clubA.adminToken, 'confirm')
    expect(toConfirm.status).toBe(200)
    expect(JSON.stringify(toConfirm.body)).not.toContain(id)
    // Club B still sees its request, unchanged.
    expect((await readCover(request, b.coach.token, id)).body).toMatchObject({ status: 'open', note: 'Kurs' })
  } finally {
    await clubA.cleanup()
    await clubB.cleanup()
  }
})
