import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  dbRow,
  dutiesClubFor,
  dutyNoticeCount,
  dutyNoticeTypes,
  requestSwap,
  setDuties,
  signUp,
  slotAs,
  slotOn,
  takeOver,
  withdraw,
} from '../_fixtures/duties'

// TEST-VD11 (volunteer duty spec REQ-VD11, VD-AC-11, Q-VD09; #1128): before the cut-off a swap request answers 409
// `duties_before_cutoff` (the volunteer withdraws instead). After it (a cut-off of a week, the match a few days ahead)
// the volunteer V asks for a swap: the sign-up stays on the slot as `swap_requested`, the circle (the eligible people
// not on the slot) and the section's coordinator are told, a guardian of another team is not. The eligible E takes it
// over in one step: E is confirmed, V's sign-up ends as `swapped` and links to E's, the place count does not change, V
// and the coordinator are told; a second take-over answers 409; a minor and a person outside the audience cannot take
// it over.
test.describe.configure({ timeout: 480_000 })

test('TEST-VD11 a late volunteer asks for a swap and an eligible parent takes it over in one step', async ({
  request,
}) => {
  const club = await createClub(request, 'test-vd11-swap-requests')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const slot = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 1 })
    const signed = await signUp(request, duties.g1.token, slot.id)
    expect(signed.status, JSON.stringify(signed.body)).toBe(201)
    const v = { id: String(signed.body?.id), updatedAt: String(signed.body?.updatedAt) }

    // Before the cut-off (24 h, the match days ahead): no swap, the volunteer withdraws instead.
    const early = await requestSwap(request, duties.g1.token, v.id, v.updatedAt)
    expect(early.status).toBe(409)
    expect(early.body?.code).toBe('duties_before_cutoff')

    // After the cut-off (a week): withdrawal refused, a swap request goes through and still holds the place.
    await setDuties(request, club.adminToken, { withdrawCutoffHours: 168 })
    const late = await withdraw(request, duties.g1.token, v.id, v.updatedAt)
    expect(late.body?.code).toBe('duties_after_cutoff')
    expect((await requestSwap(request, duties.g2.token, v.id, v.updatedAt)).status).toBe(404)
    const asked = await requestSwap(request, duties.g1.token, v.id, v.updatedAt)
    expect(asked.status, JSON.stringify(asked.body)).toBe(200)
    expect(asked.body?.status).toBe('swap_requested')
    const mine = await slotAs(request, duties.g1.token, occurrence, slot.id)
    expect(mine.mySignup?.status).toBe('swap_requested')
    expect(mine.free).toBe(0)
    expect((await requestSwap(request, duties.g1.token, v.id, String(asked.body?.updatedAt))).body?.code).toBe(
      'duties_invalid_transition',
    )

    // The circle (G2, the adult participant) and the coordinator are told; another team's guardian and V are not.
    for (const member of [duties.g2, duties.adult, duties.coordinator]) {
      await expect
        .poll(async () => dutyNoticeTypes(request, member.token), { timeout: 30_000 })
        .toContain('duties.swap_requested')
    }
    expect(await dutyNoticeTypes(request, duties.other.token)).not.toContain('duties.swap_requested')
    expect(await dutyNoticeTypes(request, duties.g1.token)).not.toContain('duties.swap_requested')

    // E sees the take-over; the minor and the guardian of another team cannot take it.
    const offered = (await slotAs(request, duties.g2.token, occurrence, slot.id)).takeOver
    expect(offered?.signupId).toBe(v.id)
    expect((await slotAs(request, duties.teen.token, occurrence, slot.id)).takeOver).toBeNull()
    const teen = await takeOver(request, duties.teen.token, v.id, String(offered?.updatedAt))
    expect(teen.status).toBe(403)
    expect(teen.body?.code).toBe('duties_minor_read_only')
    expect((await takeOver(request, duties.other.token, v.id, String(offered?.updatedAt))).status).toBe(404)
    // #1174: a stale version does not tell an outsider that the request exists (404, not 409).
    expect((await takeOver(request, duties.other.token, v.id, v.updatedAt)).status).toBe(404)
    expect((await takeOver(request, duties.g1.token, v.id, String(offered?.updatedAt))).body?.code).toBe(
      'duties_already_signed_up',
    )

    // E takes over in one step.
    const taken = await takeOver(request, duties.g2.token, v.id, String(offered?.updatedAt))
    expect(taken.status, JSON.stringify(taken.body)).toBe(201)
    expect(taken.body?.status).toBe('confirmed')
    const replacement = String(taken.body?.id)
    const staff = await slotAs(request, duties.coordinator.token, occurrence, slot.id)
    expect(staff.volunteers.map((row) => [row.name, row.status])).toEqual([['Ewa Mazur', 'confirmed']])
    expect(staff.taken).toBe(1)
    const original = await dbRow<{ status: string; active: boolean; replaced_by_signup_id: string | null }>(
      'select status, active, replaced_by_signup_id from duties_signups where id = $1',
      [v.id],
    )
    expect(original).toEqual({ status: 'swapped', active: false, replaced_by_signup_id: replacement })
    expect((await slotAs(request, duties.g1.token, occurrence, slot.id)).mySignup).toBeNull()

    // V and the coordinator are told; a second take-over answers 409.
    for (const member of [duties.g1, duties.coordinator]) {
      await expect
        .poll(async () => dutyNoticeTypes(request, member.token), { timeout: 30_000 })
        .toContain('duties.swapped')
    }
    expect(await dutyNoticeCount(request, duties.g1.token, 'duties.swapped')).toBe(1)
    const second = await takeOver(request, duties.adult.token, v.id, String(offered?.updatedAt))
    expect(second.status).toBe(409)
  } finally {
    await club.cleanup()
  }
})
