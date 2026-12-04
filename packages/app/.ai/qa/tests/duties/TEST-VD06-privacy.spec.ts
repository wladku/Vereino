import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { contactsOf, dbCount, dutiesClubFor, sharePhone, signUp, slotAs, slotOn } from '../_fixtures/duties'

// TEST-VD06 (volunteer duty spec REQ-VD06, VD-D04; #1126): members see each volunteer as "Anna K." and no sign-up ids;
// the coach of the session sees full names and no phones (403 on the contacts); the coordinator sees the phone of a
// volunteer who shares contact data with the club's staff and "no consent" for one who does not, and the reveal is in
// the action log with ids only.
test.describe.configure({ timeout: 480_000 })

const ANNA_PHONE = '+48 600 100 200'
const ADAM_PHONE = '+48 600 300 400'

test('TEST-VD06 members see short names, staff full names, only the coordinator phones', async ({ request }) => {
  const club = await createClub(request, 'test-vd06-privacy')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const slot = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 3 })
    await sharePhone(request, duties.g1.token, ANNA_PHONE, true)
    await sharePhone(request, duties.adult.token, ADAM_PHONE, false)
    expect((await signUp(request, duties.g1.token, slot.id)).status).toBe(201)
    expect((await signUp(request, duties.adult.token, slot.id)).status).toBe(201)

    // A member (G2): short names, no ids, no phones.
    const member = await slotAs(request, duties.g2.token, occurrence, slot.id)
    expect(member.volunteers.map((row) => row.name).sort()).toEqual(['Adam D.', 'Anna K.'])
    for (const row of member.volunteers) {
      expect(row.signupId).toBeUndefined()
      expect(row.updatedAt).toBeUndefined()
    }
    expect(JSON.stringify(member)).not.toContain('Kowalska')
    expect(JSON.stringify(member)).not.toContain('phone')
    // The volunteer sees themselves marked.
    expect((await slotAs(request, duties.g1.token, occurrence, slot.id)).volunteers).toContainEqual(
      expect.objectContaining({ name: 'Anna K.', mine: true }),
    )

    // The coach: full names, no phones.
    const coach = await slotAs(request, duties.coach.token, occurrence, slot.id)
    expect(coach.volunteers.map((row) => row.name).sort()).toEqual(['Adam Dorosły', 'Anna Kowalska'])
    expect(JSON.stringify(coach)).not.toContain('phone')
    expect((await contactsOf(request, duties.coach.token, slot.id)).status).toBe(403)
    expect((await contactsOf(request, duties.g2.token, slot.id)).status).toBe(403)

    // The coordinator: Anna's phone, no consent for Adam; the reveal is logged with ids only.
    const before = await dbCount(
      `select count(*) from action_logs where resource_kind = 'duties.contacts_reveal' and resource_id = $1`,
      [slot.id],
    )
    const contacts = await contactsOf(request, duties.coordinator.token, slot.id)
    expect(contacts.status, JSON.stringify(contacts.body)).toBe(200)
    expect(contacts.body?.items).toEqual(
      expect.arrayContaining([
        {
          personId: duties.g1.personId,
          fullName: 'Anna Kowalska',
          phone: expect.stringMatching(/600\D*100\D*200/),
          shared: true,
        },
        { personId: duties.adult.personId, fullName: 'Adam Dorosły', phone: null, shared: false },
      ]),
    )
    expect(contacts.body?.items).toHaveLength(2)
    await expect
      .poll(
        () =>
          dbCount(
            `select count(*) from action_logs where resource_kind = 'duties.contacts_reveal' and resource_id = $1`,
            [slot.id],
          ),
        { timeout: 30_000 },
      )
      .toBe(before + 1)
  } finally {
    await club.cleanup()
  }
})
