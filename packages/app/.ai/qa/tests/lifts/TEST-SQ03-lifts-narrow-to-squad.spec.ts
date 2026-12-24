import { expect, test } from '@playwright/test'
import { safeDay } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import {
  askForSeat,
  createMatch,
  declareYes,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  requestVersion,
  sessionLifts,
  sessionTransport,
} from '../_fixtures/lifts'
import { putSquad } from '../_fixtures/squads'

// Match call-up spec phase 1 (#1927; REQ-SQ04, J-SQ03, DD-SQ10, AC-SQ04): TEST-SQ03 — the lifts club's away match of
// Żaki. G2's child C3 has an agreed lift with G1 before the coach sends a squad of C1 and C4 (C2 and C3 left out). The
// transport view's "without a lift" then lists the squad's present children only; G2, whose child is left out, still
// reaches the session and ends the agreed lift (no 404) — and once it is ended G2 is outside the circle (404). A training
// of the group without a squad keeps the whole group's circle.
test.describe.configure({ timeout: 420_000 })

test('TEST-SQ03 a sent squad narrows the lifts circle and the transport view; a family with an agreed lift keeps it', async ({
  request,
}) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-sq03')
  try {
    const lifts = await liftsClubFor(request, club)
    const occurrence = lifts.occurrence
    for (const member of [lifts.g1, lifts.g2, lifts.g3]) await readyToLift(request, member.token, occurrence)
    for (const [token, child] of [
      [lifts.g1.token, lifts.c1],
      [lifts.g1.token, lifts.c2],
      [lifts.g2.token, lifts.c3],
      [lifts.g3.token, lifts.c4],
    ] as const) {
      await declareYes(request, token, occurrence, child)
    }

    // Before the squad: G1 drives C3 (G2's child), agreed.
    const offer = await offerSeats(request, lifts.g1.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    expect(offer.status, JSON.stringify(offer.body)).toBe(201)
    const asked = await askForSeat(request, lifts.g2.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c3],
      targetOfferId: String(offer.body?.id),
    })
    expect(asked.status, JSON.stringify(asked.body)).toBe(201)
    const accepted = await requestAction(request, lifts.g1.token, String(asked.body?.id), 'accept', {
      updatedAt: asked.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    const beforeTransport = await sessionTransport(request, lifts.coach.token, occurrence)
    expect(beforeTransport.status, JSON.stringify(beforeTransport.body)).toBe(200)
    const withoutBefore = beforeTransport.body?.directions.to.withoutLift.join(' | ') ?? ''
    expect(withoutBefore).toContain('Ida')
    expect(withoutBefore).toContain('Ola')
    expect(withoutBefore).toContain('Max')

    // The coach sends C1 and C4 (C2 and C3 left out).
    const sent = await putSquad(request, lifts.coach.token, occurrence, [lifts.c1, lifts.c4], null)
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)

    // The transport view lists the squad's present children only.
    const afterTransport = await sessionTransport(request, lifts.coach.token, occurrence)
    expect(afterTransport.status, JSON.stringify(afterTransport.body)).toBe(200)
    const withoutAfter = afterTransport.body?.directions.to.withoutLift.join(' | ') ?? ''
    expect(withoutAfter).toContain('Ola')
    expect(withoutAfter).toContain('Max')
    expect(withoutAfter).not.toContain('Ida')

    // DD-SQ10: G2 still reaches the session and the lift, and ends it.
    const g2View = await sessionLifts(request, lifts.g2.token, occurrence)
    expect(g2View.status, JSON.stringify(g2View.body)).toBe(200)
    expect(g2View.body?.myLifts.map((lift) => lift.requestId)).toContain(String(asked.body?.id))
    const version = await requestVersion(request, lifts.g2.token, occurrence, String(asked.body?.id))
    const ended = await requestAction(request, lifts.g2.token, String(asked.body?.id), 'end', { updatedAt: version })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    // With nothing held any more, G2 is outside the narrowed circle.
    const g2After = await sessionLifts(request, lifts.g2.token, occurrence)
    expect(g2After.status, JSON.stringify(g2After.body)).toBe(404)
    // G3, whose child is called up, and G1 (C1 called up) stay in.
    expect((await sessionLifts(request, lifts.g3.token, occurrence)).status).toBe(200)
    expect((await sessionLifts(request, lifts.g1.token, occurrence)).status).toBe(200)

    // A training of the group (no squad) keeps the whole group's circle.
    const training = await createMatch(request, club, {
      groupId: lifts.zaki,
      placeId: lifts.place,
      coachPersonId: lifts.coach.personId,
      day: safeDay(undefined, 6),
      type: 'training',
      name: 'Trening SQ03',
    })
    expect((await sessionLifts(request, lifts.g2.token, training.occurrence)).status).toBe(200)
  } finally {
    await club.cleanup()
  }
})
