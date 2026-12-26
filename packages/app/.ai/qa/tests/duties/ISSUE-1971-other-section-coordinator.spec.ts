import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import {
  cancelSlot,
  contactsOf,
  createSlot,
  dbCount,
  dbRow,
  dutiesClubFor,
  fairnessOf,
  release,
  sharePhone,
  signUp,
  slotAs,
  slotOn,
  updateSlot,
} from '../_fixtures/duties'
import { signedInStaff } from '../_fixtures/groups'

// ISSUE-1971 (volunteer duty spec VD-AC-02, VD-AC-05, VD-AC-06, VD-AC-15; #1971): the club gets a second section,
// "Sekcja siatkówki", with its own coordinator. That coordinator manages nothing of "Akademia piłkarska": creating,
// editing and cancelling a slot on its session, releasing its volunteer, reading its volunteers' phones and its fairness
// view all read as unknown (404), and nothing is written — the slot and the sign-up stay as they were, no slot is added
// and no contacts reveal is logged. The coordinator of "Akademia piłkarska" does the same calls with success (control).
test.describe.configure({ timeout: 480_000 })

const ANNA_PHONE = '+48 600 100 200'

type SlotRow = { name: string; capacity: number; status: string; taken: number; updated_at: Date }

function slotRow(slotId: string) {
  return dbRow<SlotRow>('select name, capacity, status, taken, updated_at from duties_slots where id = $1', [slotId])
}

function signupRow(signupId: string) {
  return dbRow<{ status: string; active: boolean; updated_at: Date }>(
    'select status, active, updated_at from duties_signups where id = $1',
    [signupId],
  )
}

function slotsOfSession(occurrenceId: string) {
  return dbCount('select count(*) from duties_slots where occurrence_id = $1', [occurrenceId])
}

function reveals(slotId: string) {
  return dbCount(
    `select count(*) from action_logs where resource_kind = 'duties.contacts_reveal' and resource_id = $1`,
    [slotId],
  )
}

test('ISSUE-1971 a coordinator of another section manages none of the section duties', async ({ request }) => {
  const club = await createClub(request, 'issue-1971-other-section')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence, coordinator } = duties
    const volleyball = await create(request, club.adminToken, 'sections', { name: 'Sekcja siatkówki' })
    const foreign = await signedInStaff(request, club, {
      firstName: 'Beata',
      lastName: 'Siatkowa',
      role: 'coordinator',
      sectionId: volleyball,
    })

    // The section's coordinator creates a slot; Anna signs up and shares her phone with the club's staff.
    const slot = await slotOn(request, coordinator.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })
    await sharePhone(request, duties.g1.token, ANNA_PHONE, true)
    const signup = await signUp(request, duties.g1.token, slot.id)
    expect(signup.status, JSON.stringify(signup.body)).toBe(201)
    const signupId = String(signup.body?.id)
    const staffView = await slotAs(request, coordinator.token, occurrence, slot.id)
    const slotVersion = staffView.updatedAt
    const signupVersion = String(staffView.volunteers.find((row) => row.signupId === signupId)?.updatedAt)
    const slotBefore = await slotRow(slot.id)
    const signupBefore = await signupRow(signupId)
    const slotsBefore = await slotsOfSession(occurrence)
    const revealsBefore = await reveals(slot.id)

    // The coordinator of the other section: every call reads as unknown.
    const created = await createSlot(request, foreign.token, { occurrenceId: occurrence, name: 'Szatnia', capacity: 1 })
    expect(created.status, JSON.stringify(created.body)).toBe(404)
    expect(created.body?.code).toBe('duties_session_not_found')
    const updated = await updateSlot(request, foreign.token, slot.id, { capacity: 3, updatedAt: slotVersion })
    expect(updated.status, JSON.stringify(updated.body)).toBe(404)
    expect(updated.body?.code).toBe('duties_slot_not_found')
    const cancelled = await cancelSlot(request, foreign.token, slot.id, slotVersion)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(404)
    expect(cancelled.body?.code).toBe('duties_slot_not_found')
    const released = await release(request, foreign.token, signupId, signupVersion)
    expect(released.status, JSON.stringify(released.body)).toBe(404)
    // The release's loader reads it as missing: the platform's own 404, as for a sign-up of another club (TEST-VD08).
    expect(released.body?.id).toBeUndefined()
    expect(released.body?.status).toBeUndefined()
    const contacts = await contactsOf(request, foreign.token, slot.id)
    expect(contacts.status, JSON.stringify(contacts.body)).toBe(404)
    expect(contacts.body?.code).toBe('duties_slot_not_found')
    expect(JSON.stringify(contacts.body)).not.toMatch(/600\D*100\D*200/)
    const fairness = await fairnessOf(request, foreign.token, `?sectionId=${duties.section}`)
    expect(fairness.status, JSON.stringify(fairness.body)).toBe(404)
    expect(fairness.body?.code).toBe('duties_section_not_found')
    // Its own fairness view names only its own section and none of the football families.
    const own = await fairnessOf(request, foreign.token)
    expect(own.status, JSON.stringify(own.body)).toBe(200)
    expect(own.body?.sectionId).toBe(volleyball)
    expect(own.body?.sections.map((section) => section.id)).toEqual([volleyball])
    expect(JSON.stringify(own.body)).not.toContain('Kowalska')

    // Nothing was written: the slot, the sign-up, the session's slots and the reveal log are unchanged.
    expect(await slotRow(slot.id)).toEqual(slotBefore)
    expect(await signupRow(signupId)).toEqual(signupBefore)
    expect(signupBefore).toMatchObject({ status: 'confirmed', active: true })
    expect(await slotsOfSession(occurrence)).toBe(slotsBefore)
    expect(await reveals(slot.id)).toBe(revealsBefore)

    // Control: the section's own coordinator does the same calls with success.
    const second = await createSlot(request, coordinator.token, {
      occurrenceId: occurrence,
      name: 'Szatnia',
      capacity: 1,
    })
    expect(second.status, JSON.stringify(second.body)).toBe(201)
    const edited = await updateSlot(request, coordinator.token, slot.id, { capacity: 3, updatedAt: slotVersion })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const readContacts = await contactsOf(request, coordinator.token, slot.id)
    expect(readContacts.status, JSON.stringify(readContacts.body)).toBe(200)
    expect(readContacts.body?.items).toEqual([
      {
        personId: duties.g1.personId,
        fullName: 'Anna Kowalska',
        phone: expect.stringMatching(/600\D*100\D*200/),
        shared: true,
      },
    ])
    await expect.poll(() => reveals(slot.id), { timeout: 30_000 }).toBe(revealsBefore + 1)
    const sectionFairness = await fairnessOf(request, coordinator.token, `?sectionId=${duties.section}`)
    expect(sectionFairness.status, JSON.stringify(sectionFairness.body)).toBe(200)
    expect(sectionFairness.body?.sectionId).toBe(duties.section)
    expect(sectionFairness.body?.items.flatMap((row) => row.members)).toContain('Anna Kowalska')
    const releasedByOwn = await release(request, coordinator.token, signupId, signupVersion)
    expect(releasedByOwn.status, JSON.stringify(releasedByOwn.body)).toBe(200)
    expect(releasedByOwn.body?.status).toBe('released')
    const cancelledByOwn = await cancelSlot(request, coordinator.token, slot.id, String(edited.body?.updatedAt))
    expect(cancelledByOwn.status, JSON.stringify(cancelledByOwn.body)).toBe(200)
    expect(cancelledByOwn.body?.status).toBe('cancelled')
  } finally {
    await club.cleanup()
  }
})
