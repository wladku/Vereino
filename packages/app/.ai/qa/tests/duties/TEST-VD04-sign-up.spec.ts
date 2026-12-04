import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { dbRow, dutiesClubFor, signUp, slotAs, slotOn } from '../_fixtures/duties'

// TEST-VD04 (volunteer duty spec REQ-VD04; #1126): two eligible guardians tap "Zapisuję się" on the last free place at
// the same time — exactly one gets it, the other 409 `duties_slot_full`; the winner cannot sign up twice (409
// `duties_already_signed_up`) nor take an overlapping duty (409 `duties_overlap`); `taken` never exceeds the capacity.
test.describe.configure({ timeout: 480_000 })

test('TEST-VD04 one tap signs up; the capacity holds under concurrent sign-ups', async ({ request }) => {
  const club = await createClub(request, 'test-vd04-sign-up')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const startAt = new Date(duties.occurrenceStartAt).getTime()
    const at = (minutes: number) => new Date(startAt + minutes * 60_000).toISOString()
    const last = await slotOn(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Pierwsza pomoc',
      capacity: 1,
      startsAt: at(0),
      endsAt: at(60),
    })
    const overlapping = await slotOn(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Stolik sędziowski',
      capacity: 2,
      startsAt: at(30),
      endsAt: at(90),
    })

    for (let round = 0; round < 3; round += 1) {
      const results = await Promise.all([
        signUp(request, duties.g1.token, last.id),
        signUp(request, duties.g2.token, last.id),
      ])
      if (round > 0) {
        // Every later round: both already hold or lost the place.
        for (const result of results) expect(result.status).toBe(409)
        continue
      }
      const statuses = results.map((result) => result.status).sort()
      expect(statuses).toEqual([201, 409])
      const loser = results.find((result) => result.status === 409)
      expect(loser?.body?.code).toBe('duties_slot_full')
    }
    const row = await dbRow<{ taken: number; capacity: number }>(
      'select taken, capacity from duties_slots where id = $1',
      [last.id],
    )
    expect(row).toEqual({ taken: 1, capacity: 1 })
    const winnerToken = (await slotAs(request, duties.g1.token, occurrence, last.id)).mySignup
      ? duties.g1.token
      : duties.g2.token

    const twice = await signUp(request, winnerToken, last.id)
    expect(twice.status).toBe(409)
    expect(twice.body?.code).toBe('duties_already_signed_up')
    const overlap = await signUp(request, winnerToken, overlapping.id)
    expect(overlap.status).toBe(409)
    expect(overlap.body?.code).toBe('duties_overlap')
    // The other guardian takes the overlapping slot with one tap.
    const otherToken = winnerToken === duties.g1.token ? duties.g2.token : duties.g1.token
    const taken = await signUp(request, otherToken, overlapping.id)
    expect(taken.status, JSON.stringify(taken.body)).toBe(201)
    expect(await slotAs(request, otherToken, occurrence, overlapping.id)).toMatchObject({
      free: 1,
      canSignUp: false,
      mySignup: expect.objectContaining({ status: 'confirmed', afterCutoff: false }),
    })
  } finally {
    await club.cleanup()
  }
})
