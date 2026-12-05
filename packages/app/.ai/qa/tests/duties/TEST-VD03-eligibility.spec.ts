import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { dutiesClubFor, dutiesView, signUp, slotAs, slotOn, updateSlot } from '../_fixtures/duties'

// TEST-VD03 (volunteer duty spec REQ-VD03, VD-D03; #1126): the guardians of the session's minors and its adult
// participants see a `group` slot and may sign up; a guardian of another group reads the session as unknown (404) and
// cannot sign up; once the slot is for the whole section that guardian sees and takes it; a teenager with an account
// sees the slots and gets 403 `duties_minor_read_only` on a sign-up.
test.describe.configure({ timeout: 480_000 })

test('TEST-VD03 only the eligible see and take a slot; a minor reads only', async ({ request }) => {
  const club = await createClub(request, 'test-vd03-eligibility')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const slot = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Stolik', capacity: 3 })

    // Eligible: the guardian of a minor and the adult participant.
    for (const member of [duties.g1, duties.adult]) {
      const seen = await slotAs(request, member.token, occurrence, slot.id)
      expect(seen.canSignUp).toBe(true)
    }
    const guardianView = await dutiesView(request, duties.g1.token, occurrence)
    expect(guardianView.body).toMatchObject({ minor: false, canManage: false, canCoordinate: false })

    // Another group's guardian: the session reads as unknown, the slot too.
    const foreign = await dutiesView(request, duties.other.token, occurrence)
    expect(foreign.status).toBe(404)
    expect(foreign.body?.code).toBe('duties_session_not_found')
    const foreignSignUp = await signUp(request, duties.other.token, slot.id)
    expect(foreignSignUp.status).toBe(404)
    expect(foreignSignUp.body?.code).toBe('duties_slot_not_found')

    // The teenager with an account: sees, cannot sign up.
    const teenView = await dutiesView(request, duties.teen.token, occurrence)
    expect(teenView.status, JSON.stringify(teenView.body)).toBe(200)
    expect(teenView.body?.minor).toBe(true)
    expect(teenView.body?.slots.find((row) => row.id === slot.id)?.canSignUp).toBe(false)
    const teenSignUp = await signUp(request, duties.teen.token, slot.id)
    expect(teenSignUp.status).toBe(403)
    expect(teenSignUp.body?.code).toBe('duties_minor_read_only')

    // The staff of the session see the slot and may manage it.
    expect((await dutiesView(request, duties.coach.token, occurrence)).body).toMatchObject({ canManage: true })
    expect((await dutiesView(request, duties.coordinator.token, occurrence)).body).toMatchObject({
      canManage: true,
      canCoordinate: true,
    })

    // The whole section: the guardian of Orliki sees and takes the slot.
    const widened = await updateSlot(request, duties.coach.token, slot.id, {
      audience: 'section',
      updatedAt: slot.updatedAt,
    })
    expect(widened.status, JSON.stringify(widened.body)).toBe(200)
    const sectionView = await dutiesView(request, duties.other.token, occurrence)
    expect(sectionView.status, JSON.stringify(sectionView.body)).toBe(200)
    expect(sectionView.body?.slots.map((row) => row.id)).toEqual([slot.id])
    expect((await signUp(request, duties.other.token, slot.id)).status).toBe(201)
    expect((await signUp(request, duties.adult.token, slot.id)).status).toBe(201)
    expect((await slotAs(request, duties.g1.token, occurrence, slot.id)).free).toBe(1)
  } finally {
    await club.cleanup()
  }
})
