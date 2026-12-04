import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  cancelSlot,
  createSlot,
  dbRow,
  dutiesClubFor,
  dutyNoticeTypes,
  signUp,
  slotAs,
  slotOn,
  updateSlot,
} from '../_fixtures/duties'

// TEST-VD02 (volunteer duty spec REQ-VD02; #1126): the coach of the session and the coordinator of its section create,
// edit and cancel duty slots; a window outside the 12-hour rule answers 400, a capacity below the sign-ups 409, an
// audience narrowed past a volunteer 409, a stale version 409; cancelling ends the sign-ups and tells the volunteers; the
// coach of another group and a member cannot manage the session's slots.
test.describe.configure({ timeout: 480_000 })

test('TEST-VD02 staff create, edit and cancel duty slots', async ({ request }) => {
  const club = await createClub(request, 'test-vd02-slots')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const startAt = new Date(duties.occurrenceStartAt).getTime()
    const hours = (value: number) => new Date(startAt + value * 3_600_000).toISOString()

    // The coach: a slot with the session's window by default.
    const kiosk = await slotOn(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Bufet',
      capacity: 2,
      notes: 'Ciasto od rodziców',
    })
    const created = await slotAs(request, duties.coach.token, occurrence, kiosk.id)
    expect(created).toMatchObject({ name: 'Bufet', capacity: 2, free: 2, audience: 'group', status: 'open' })
    expect(created.startsAt).toBe(new Date(duties.occurrenceStartAt).toISOString())
    expect(created.notes).toBe('Ciasto od rodziców')

    // The coordinator: a slot for the whole section, one hour before the start.
    const setup = await slotOn(request, duties.coordinator.token, {
      occurrenceId: occurrence,
      name: 'Rozstawienie',
      capacity: 2,
      audience: 'section',
      startsAt: hours(-1),
      endsAt: hours(-0.25),
    })

    // Window outside the rule, the coach of another group, a member.
    const early = await createSlot(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Za wcześnie',
      capacity: 1,
      startsAt: hours(-13),
      endsAt: hours(-12.5),
    })
    expect(early.status).toBe(400)
    expect(early.body?.code).toBe('duties_window_invalid')
    const long = await createSlot(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Za długo',
      capacity: 1,
      startsAt: hours(-6),
      endsAt: hours(7),
    })
    expect(long.body?.code).toBe('duties_window_invalid')
    const foreignCoach = await createSlot(request, duties.otherCoach.token, {
      occurrenceId: occurrence,
      name: 'Bufet',
      capacity: 1,
    })
    expect(foreignCoach.status).toBe(404)
    expect(foreignCoach.body?.code).toBe('duties_session_not_found')
    expect(
      (await createSlot(request, duties.g1.token, { occurrenceId: occurrence, name: 'X', capacity: 1 })).status,
    ).toBe(403)
    expect(
      (await updateSlot(request, duties.otherCoach.token, kiosk.id, { capacity: 3, updatedAt: kiosk.updatedAt }))
        .status,
    ).toBe(404)

    // Two volunteers: the capacity cannot drop below them; a stale version is refused.
    expect((await signUp(request, duties.g1.token, kiosk.id)).status).toBe(201)
    expect((await signUp(request, duties.g2.token, kiosk.id)).status).toBe(201)
    const below = await updateSlot(request, duties.coach.token, kiosk.id, { capacity: 1, updatedAt: kiosk.updatedAt })
    expect(below.status).toBe(409)
    expect(below.body?.code).toBe('duties_capacity_below_taken')
    const edited = await updateSlot(request, duties.coach.token, kiosk.id, {
      capacity: 3,
      name: 'Bufet z kawą',
      updatedAt: kiosk.updatedAt,
    })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const stale = await updateSlot(request, duties.coach.token, kiosk.id, { capacity: 4, updatedAt: kiosk.updatedAt })
    expect(stale.status).toBe(409)
    expect(stale.body?.code).toBe('optimistic_lock_conflict')
    expect(await slotAs(request, duties.g1.token, occurrence, kiosk.id)).toMatchObject({
      name: 'Bufet z kawą',
      capacity: 3,
      free: 1,
    })

    // Narrowing the section-wide slot past a volunteer of Orliki is refused.
    expect((await signUp(request, duties.other.token, setup.id)).status).toBe(201)
    const narrowed = await updateSlot(request, duties.coordinator.token, setup.id, {
      audience: 'group',
      updatedAt: setup.updatedAt,
    })
    expect(narrowed.status).toBe(409)
    expect(narrowed.body?.code).toBe('duties_audience_excludes_volunteer')

    // Cancelling ends the sign-ups and tells both volunteers.
    const cancelled = await cancelSlot(request, duties.coordinator.token, kiosk.id, String(edited.body?.updatedAt))
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    expect(cancelled.body?.status).toBe('cancelled')
    expect(
      (
        await dbRow<{ count: string }>(
          `select count(*) from duties_signups where slot_id = $1 and status = 'cancelled' and active = false`,
          [kiosk.id],
        )
      )?.count,
    ).toBe('2')
    expect((await dbRow<{ taken: number }>('select taken from duties_slots where id = $1', [kiosk.id]))?.taken).toBe(0)
    for (const member of [duties.g1, duties.g2]) {
      await expect
        .poll(async () => dutyNoticeTypes(request, member.token), { timeout: 30_000 })
        .toContain('duties.cancelled')
    }
    const again = await cancelSlot(request, duties.coordinator.token, kiosk.id, String(cancelled.body?.updatedAt))
    expect(again.status).toBe(409)
  } finally {
    await club.cleanup()
  }
})
