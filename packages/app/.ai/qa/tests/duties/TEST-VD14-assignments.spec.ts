import { expect, test } from '@playwright/test'
import { createClub, mercato } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import {
  acceptAssignment,
  assign,
  candidatesOf,
  dbRow,
  declineAssignment,
  dutiesClubFor,
  dutyNoticeCount,
  runDutiesTick,
  setDuties,
  slotAs,
  slotOn,
} from '../_fixtures/duties'
import { uiText } from '../_fixtures/ui-text'

// TEST-VD14 (volunteer duty spec REQ-VD14, VD-AC-14, VD-D10, Q-VD11; #1129): the coach of Żaki assigns people to a
// duty on a match a few days ahead. The picker lists the eligible adults (two guardians, the adult participant), never
// the teenager or a guardian of Orliki; an assignment holds a place (`proposed`), names the person to staff only, and
// tells the person. G1 accepts (confirmed, the coach told); G2 declines (the place freed, the coach told). An assignment
// made well before the cut-off expires at the cut-off; one made after it waits 12 hours — the 15-minute tick, driven
// through `yarn mercato duties tick --now`, ends each as `expired`, frees the place and tells the coach. In the browser
// the coach assigns from **Assign** on the session page and the assigned guardian accepts there.
test.describe.configure({ timeout: 600_000 })

const HOUR = 3_600_000
const MINUTE = 60_000

type SignupRow = { status: string; active: boolean; expires_at: Date | null; assigned_by_person_id: string | null }

function signupRow(id: string) {
  return dbRow<SignupRow>(
    'select status, active, expires_at, assigned_by_person_id from duties_signups where id = $1',
    [id],
  )
}

test('TEST-VD14 an assignment holds a place until accepted, declined or expired, with notices', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-vd14-assignments')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence, coach, g1, g2, adult, teen, other } = duties
    const slot = await slotOn(request, coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })
    const start = new Date(duties.occurrenceStartAt).getTime()

    // The picker: the eligible adults of Żaki by name; not the teenager, not Orliki's guardian. Members cannot read it.
    const picker = await candidatesOf(request, coach.token, slot.id)
    expect(picker.status, JSON.stringify(picker.body)).toBe(200)
    expect(picker.body?.items.map((row) => row.personId).sort()).toEqual(
      [g1.personId, g2.personId, adult.personId].sort(),
    )
    expect(picker.body?.items.map((row) => row.fullName)).toContain('Anna Kowalska')
    expect((await candidatesOf(request, coach.token, slot.id, 'mazur')).body?.items.map((r) => r.personId)).toEqual([
      g2.personId,
    ])
    expect((await candidatesOf(request, g2.token, slot.id)).status).toBe(403)
    expect((await candidatesOf(request, duties.otherCoach.token, slot.id)).status).toBe(404)

    // Not eligible: the teenager and Orliki's guardian read as unknown; a member may not assign.
    for (const personId of [teen.personId, other.personId]) {
      const refused = await assign(request, coach.token, slot.id, personId)
      expect(refused.status).toBe(404)
      expect(refused.body?.code).toBe('duties_candidate_not_found')
    }
    expect((await assign(request, g2.token, slot.id, g1.personId)).status).toBe(403)
    expect((await assign(request, duties.otherCoach.token, slot.id, g1.personId)).status).toBe(404)

    // G1 assigned well before the cut-off (24 h): `proposed`, waiting until the cut-off, holding a place.
    const a1 = await assign(request, coach.token, slot.id, g1.personId)
    expect(a1.status, JSON.stringify(a1.body)).toBe(201)
    expect(a1.body?.status).toBe('proposed')
    expect(a1.body?.expiresAt).toBe(new Date(start - 24 * HOUR).toISOString())
    expect((await signupRow(String(a1.body?.id)))?.assigned_by_person_id).toBe(coach.personId)
    expect((await assign(request, coach.token, slot.id, g1.personId)).body?.code).toBe('duties_already_signed_up')
    const staffView = await slotAs(request, coach.token, occurrence, slot.id)
    expect(staffView.free).toBe(1)
    expect(staffView.volunteers).toEqual([expect.objectContaining({ name: 'Anna Kowalska', status: 'proposed' })])
    // Another family sees the place taken but no name: G1 never signed up herself.
    const memberView = await slotAs(request, g2.token, occurrence, slot.id)
    expect(memberView.free).toBe(1)
    expect(memberView.volunteers).toEqual([])
    const own = await slotAs(request, g1.token, occurrence, slot.id)
    expect(own.mySignup).toMatchObject({ status: 'proposed', expiresAt: new Date(start - 24 * HOUR).toISOString() })
    await expect.poll(() => dutyNoticeCount(request, g1.token, 'duties.assigned'), { timeout: 30_000 }).toBe(1)

    // Only G1 answers it; she accepts — confirmed, the coach is told, a second answer is refused.
    const signup1 = { id: String(a1.body?.id), updatedAt: String(a1.body?.updatedAt) }
    expect((await acceptAssignment(request, g2.token, signup1.id, signup1.updatedAt)).status).toBe(404)
    const accepted = await acceptAssignment(request, g1.token, signup1.id, signup1.updatedAt)
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    expect(accepted.body?.status).toBe('confirmed')
    expect((await declineAssignment(request, g1.token, signup1.id, String(accepted.body?.updatedAt))).body?.code).toBe(
      'duties_invalid_transition',
    )
    await expect.poll(() => dutyNoticeCount(request, coach.token, 'duties.accepted'), { timeout: 30_000 }).toBe(1)
    expect((await slotAs(request, g2.token, occurrence, slot.id)).volunteers.map((v) => v.name)).toEqual(['Anna K.'])

    // G2 assigned and declines: the place is free again and the coach is told.
    const a2 = await assign(request, coach.token, slot.id, g2.personId)
    expect(a2.status, JSON.stringify(a2.body)).toBe(201)
    expect((await slotAs(request, coach.token, occurrence, slot.id)).free).toBe(0)
    const declined = await declineAssignment(request, g2.token, String(a2.body?.id), String(a2.body?.updatedAt))
    expect(declined.status, JSON.stringify(declined.body)).toBe(200)
    expect(declined.body?.status).toBe('declined')
    expect((await slotAs(request, coach.token, occurrence, slot.id)).free).toBe(1)
    await expect.poll(() => dutyNoticeCount(request, coach.token, 'duties.declined'), { timeout: 30_000 }).toBe(1)

    // The adult assigned before the cut-off: nothing happens before it; the tick at the cut-off ends it.
    const a3 = await assign(request, coach.token, slot.id, adult.personId)
    expect(a3.status, JSON.stringify(a3.body)).toBe(201)
    const cutoff = start - 24 * HOUR
    expect(a3.body?.expiresAt).toBe(new Date(cutoff).toISOString())
    expect(runDutiesTick(club, mercato, new Date(cutoff - MINUTE)).expired).toBe(0)
    expect((await signupRow(String(a3.body?.id)))?.status).toBe('proposed')
    expect(runDutiesTick(club, mercato, new Date(cutoff + MINUTE)).expired).toBe(1)
    expect(await signupRow(String(a3.body?.id))).toMatchObject({ status: 'expired', active: false })
    expect((await slotAs(request, coach.token, occurrence, slot.id)).free).toBe(1)
    await expect.poll(() => dutyNoticeCount(request, coach.token, 'duties.expired'), { timeout: 30_000 }).toBe(1)
    expect(runDutiesTick(club, mercato, new Date(cutoff + 2 * MINUTE)).expired).toBe(0)
    // The person can no longer answer it (the version they saw is gone with the assignment).
    expect((await acceptAssignment(request, adult.token, String(a3.body?.id), String(a3.body?.updatedAt))).status).toBe(
      409,
    )

    // After the cut-off (a week): an assignment still waits 12 hours (the match is days away), then expires.
    await setDuties(request, club.adminToken, { withdrawCutoffHours: 168 })
    const before = Date.now()
    const a4 = await assign(request, coach.token, slot.id, adult.personId)
    expect(a4.status, JSON.stringify(a4.body)).toBe(201)
    const expiresAt = new Date(String(a4.body?.expiresAt)).getTime()
    expect(expiresAt).toBeGreaterThanOrEqual(before + 12 * HOUR)
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 12 * HOUR)
    expect(expiresAt).toBeLessThan(start)
    expect(runDutiesTick(club, mercato, new Date(expiresAt - MINUTE)).expired).toBe(0)
    expect(runDutiesTick(club, mercato, new Date(expiresAt + MINUTE)).expired).toBe(1)
    expect((await signupRow(String(a4.body?.id)))?.status).toBe('expired')
    await expect.poll(() => dutyNoticeCount(request, coach.token, 'duties.expired'), { timeout: 30_000 }).toBe(2)
    await setDuties(request, club.adminToken, { withdrawCutoffHours: 24 })

    // The browser: the coach assigns G2 from **Assign**; G2 sees the assignment on the session page and accepts.
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, coach.userId, coach.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const staff = page.getByTestId('duties-staff')
    const card = staff.locator(`[data-testid="duties-slot"][data-slot-id="${slot.id}"]`)
    await card.getByTestId('duties-assign').click()
    const sheet = page.getByTestId('duties-assign-sheet')
    await expect(sheet.getByTestId('duties-candidate')).toHaveCount(2)
    await sheet.getByTestId('duties-assign-filter').fill('Mazur')
    await expect(sheet.getByTestId('duties-candidate')).toHaveCount(1)
    await sheet.getByTestId('duties-candidate-assign').click()
    await expect(page.getByTestId('duties-staff-live')).toHaveText(uiText('duties.assign.done'))
    await expect(card.getByTestId('duties-staff-proposed')).toBeVisible()

    await switchBrowserUser(page, request, club, g2.userId, g2.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const memberCard = page
      .getByTestId('duties-session')
      .locator(`[data-testid="duties-slot"][data-slot-id="${slot.id}"]`)
    await expect(memberCard.getByTestId('duties-assignment-waiting')).toBeVisible()
    await memberCard.getByTestId('duties-accept').click()
    await expect(page.getByTestId('duties-live')).toHaveText(uiText('duties.club.accepted'))
    await expect(memberCard.getByTestId('duties-withdraw')).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
