import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createClub } from '../_fixtures/club'
import {
  askForSeat,
  joinLifts,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  sessionLifts,
  setPhone,
} from '../_fixtures/lifts'

// TEST-LF06 (parent lifts spec REQ-LF06, LF-D06; #922): on a match, consenting guardians and the staff see the circle
// with children as "Anna K."; an eligible guardian without the consent gets 200 with the consent prompt and no data, and
// is invisible to others; a guardian of another group gets 404; the phone appears only in the agreed sides' `myLifts`,
// and the first reveal per lift and viewer is written to the action log (ids only).
test.describe.configure({ timeout: 420_000 })

test('TEST-LF06 the circle sees short names; phones only between the two sides', async ({ request }) => {
  const club = await createClub(request, 'test-lf06-circle')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g3.token, occurrence)
    await setPhone(request, lifts.g1.token, '+48 600 100 200')
    await setPhone(request, lifts.g3.token, '+48 600 300 400')

    // G2 is eligible (C3 is on the roster) but has not joined: the prompt, no data.
    const prompt = await sessionLifts(request, lifts.g2.token, occurrence)
    expect(prompt.status, JSON.stringify(prompt.body)).toBe(200)
    expect(prompt.body).toMatchObject({ consent: { granted: false }, offers: [], openRequests: [], myLifts: [] })
    // A guardian of another group: unknown.
    const outside = await sessionLifts(request, lifts.other.token, occurrence)
    expect(outside.status).toBe(404)
    // A random id answers the same.
    const unknown = await sessionLifts(request, lifts.g1.token, '00000000-0000-4000-8000-000000000000')
    expect(unknown.status).toBe(404)

    const offer = await offerSeats(request, lifts.g3.token, { occurrenceId: occurrence, direction: 'to', seats: 3 })
    const ask = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c1],
    })
    expect([offer.status, ask.status]).toEqual([201, 201])
    const coachView = await sessionLifts(request, lifts.coach.token, occurrence)
    expect(coachView.status, JSON.stringify(coachView.body)).toBe(200)
    expect(coachView.body?.role.staff).toBe(true)
    expect(coachView.body?.openRequests.find((row) => row.id === ask.body?.id)?.passengers).toEqual(['Ola K.'])
    expect(JSON.stringify(coachView.body)).not.toContain('Ola Kowalska')
    // A bare '600' also matches random UUID hex (#1833); match the phone's own shape.
    expect(JSON.stringify(coachView.body)).not.toMatch(/\+48|600 /)

    // G2 joins: still no phones in the circle view before agreement; G2's family is not seen until it joins.
    await joinLifts(request, lifts.g2.token)
    const g2View = await sessionLifts(request, lifts.g2.token, occurrence)
    expect(g2View.body?.consent.granted).toBe(true)
    expect(JSON.stringify(g2View.body)).not.toMatch(/\+48|600 /)

    // Agreed: only the two sides see the other's phone.
    const lift = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c2],
      targetOfferId: offer.body?.id,
    })
    const accepted = await requestAction(request, lifts.g3.token, String(lift.body?.id), 'accept', {
      updatedAt: lift.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    const guardianSide = await sessionLifts(request, lifts.g1.token, occurrence)
    expect(guardianSide.body?.myLifts[0]).toMatchObject({
      role: 'family',
      counterpartName: 'Jan Nowak',
      counterpartPhone: '+48 600 300 400',
    })
    const driverSide = await sessionLifts(request, lifts.g3.token, occurrence)
    expect(driverSide.body?.myLifts[0]).toMatchObject({ role: 'driver', counterpartPhone: '+48 600 100 200' })
    const bystander = await sessionLifts(request, lifts.g2.token, occurrence)
    expect(bystander.body?.myLifts).toHaveLength(0)
    expect(JSON.stringify(bystander.body)).not.toMatch(/\+48|600 /)
    // Read again: still one entry per viewer and lift.
    await sessionLifts(request, lifts.g1.token, occurrence)

    const rows = await withClient(async (client) => {
      const result = await client.query<{ actor_user_id: string }>(
        `select actor_user_id from action_logs where resource_kind = 'lifts.phone_reveal' and resource_id = $1 order by created_at`,
        [String(lift.body?.id)],
      )
      return result.rows
    })
    expect(rows.map((row) => row.actor_user_id).sort()).toEqual([lifts.g1.userId, lifts.g3.userId].sort())
  } finally {
    await club.cleanup()
  }
})
