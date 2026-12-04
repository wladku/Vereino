import { expect, test } from '@playwright/test'
import { getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import {
  dutiesClubFor,
  dutyNoticeTypes,
  release,
  setDuties,
  signUp,
  slotAs,
  slotOn,
  withdraw,
} from '../_fixtures/duties'

// TEST-VD05 (volunteer duty spec REQ-VD05; #1126): the match is a few days ahead, so the club's cut-off decides the
// clock — with 24 hours a volunteer withdraws freely; with 168 hours (a week) the withdrawal answers 409
// `duties_after_cutoff` and the coordinator releases the volunteer, who is told; a coach cannot release; after the
// session moves, the cut-off is lifted until the new start and the withdrawal goes through.
test.describe.configure({ timeout: 480_000 })

test('TEST-VD05 withdrawal before the cut-off, release after it, a move lifts it', async ({ request }) => {
  const club = await createClub(request, 'test-vd05-withdraw-cutoff')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const slot = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })

    // Before the cut-off (24 h): free withdrawal, the place is freed.
    const first = await signUp(request, duties.g1.token, slot.id)
    expect(first.status).toBe(201)
    const early = await withdraw(request, duties.g1.token, String(first.body?.id), String(first.body?.updatedAt))
    expect(early.status, JSON.stringify(early.body)).toBe(200)
    expect(early.body?.status).toBe('withdrawn')
    expect((await slotAs(request, duties.g1.token, occurrence, slot.id)).free).toBe(2)

    // After the cut-off (a week): refused; the volunteer sees why; another person's sign-up reads as unknown.
    const second = await signUp(request, duties.g1.token, slot.id)
    expect(second.status).toBe(201)
    await setDuties(request, club.adminToken, { withdrawCutoffHours: 168 })
    const mine = (await slotAs(request, duties.g1.token, occurrence, slot.id)).mySignup
    expect(mine).toMatchObject({ status: 'confirmed', afterCutoff: true })
    const late = await withdraw(request, duties.g1.token, String(second.body?.id), String(mine?.updatedAt))
    expect(late.status).toBe(409)
    expect(late.body?.code).toBe('duties_after_cutoff')
    expect((await withdraw(request, duties.g2.token, String(second.body?.id), String(mine?.updatedAt))).status).toBe(
      404,
    )

    // The coordinator releases the late volunteer; a coach may not.
    const staffView = await slotAs(request, duties.coordinator.token, occurrence, slot.id)
    const volunteer = staffView.volunteers.find((row) => row.signupId === second.body?.id)
    expect(volunteer?.name).toBe('Anna Kowalska')
    expect(
      (await release(request, duties.coach.token, String(second.body?.id), String(volunteer?.updatedAt))).status,
    ).toBe(403)
    const released = await release(
      request,
      duties.coordinator.token,
      String(second.body?.id),
      String(volunteer?.updatedAt),
    )
    expect(released.status, JSON.stringify(released.body)).toBe(200)
    expect(released.body?.status).toBe('released')
    await expect
      .poll(async () => dutyNoticeTypes(request, duties.g1.token), { timeout: 30_000 })
      .toContain('duties.released')
    expect((await slotAs(request, duties.g1.token, occurrence, slot.id)).free).toBe(2)

    // A move lifts the cut-off until the new start.
    const third = await signUp(request, duties.g2.token, slot.id)
    expect(third.status).toBe(201)
    const row = await getOccurrence(request, club.adminToken, occurrence)
    const startAt = new Date(String(row.body?.startAt)).getTime()
    const endAt = new Date(String(row.body?.endAt)).getTime()
    const moved = await moveOccurrence(
      request,
      club.adminToken,
      occurrence,
      { startAt: new Date(startAt + 3_600_000).toISOString(), endAt: new Date(endAt + 3_600_000).toISOString() },
      row.body?.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    await expect
      .poll(async () => (await slotAs(request, duties.g2.token, occurrence, slot.id)).mySignup?.afterCutoff, {
        timeout: 30_000,
      })
      .toBe(false)
    const shifted = await slotAs(request, duties.g2.token, occurrence, slot.id)
    expect(new Date(shifted.startsAt).getTime()).toBe(startAt + 3_600_000)
    const freed = await withdraw(request, duties.g2.token, String(third.body?.id), String(shifted.mySignup?.updatedAt))
    expect(freed.status, JSON.stringify(freed.body)).toBe(200)
  } finally {
    await club.cleanup()
  }
})
