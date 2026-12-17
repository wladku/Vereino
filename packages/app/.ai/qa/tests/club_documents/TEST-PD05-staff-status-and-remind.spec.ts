import { expect, test } from '@playwright/test'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { addMembership, signedInStaff } from '../_fixtures/groups'
import {
  ageReminders,
  documentStatus,
  documentsClubFor,
  draftDocument,
  groupStatus,
  published,
  remind,
  remindedPeople,
  reminderRows,
} from '../_fixtures/club-documents'

// TEST-PD05 (participation declarations spec J-PD04, REQ-PD06, REQ-PD07, AC-PD05, AC-PD06; #1698), API: the coach of
// group A reads who in A is missing — names and states, no confirmers, no "Remind" — and nothing of group B or of the
// club outside A; the section's coordinator reads A and B with "Remind". "Remind" on the publish day answers 429 (the
// reminder at publish counts); three days later it reminds the guardians and adults of A's missing people only, and
// again the same day answers 429. A coach cannot remind. On a 375 px phone the coach reaches the list from the group
// page and sees no buttons; the coordinator sees "Remind" (disabled until the next date) and "Record paper".
test.describe.configure({ timeout: 600_000 })

test('TEST-PD05 the coach reads, the coordinator reminds within the 3-day window', async ({ page, request }) => {
  const club = await createClub(request, 'test-pd05-staff')
  try {
    const docs = await documentsClubFor(request, club)
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Celina',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: docs.section,
    })
    const coach = await signedInStaff(request, club, { firstName: 'Kamil', lastName: 'Prowadzący', role: 'coach' })
    await addMembership(request, docs.admin, {
      groupId: docs.groupA,
      personId: coach.personId,
      role: 'coach',
      validFrom: calendarDate(-30),
    })
    const id = await draftDocument(request, docs.admin, { scopeKind: 'section', sectionId: docs.section })
    await published(request, docs.admin, id)
    await expect.poll(() => remindedPeople(id), { timeout: 60_000 }).toHaveLength(4)

    // The coach: group A only, read-only.
    const asCoach = await groupStatus(request, coach.token, docs.groupA)
    expect(asCoach.status, JSON.stringify(asCoach.body)).toBe(200)
    expect(asCoach.body?.canRemind).toBe(false)
    const coachDoc = asCoach.body?.items.find((item) => item.id === id)
    // Group A: Jan, Leo, the adult, the teen and the person nobody may confirm for.
    expect(coachDoc?.counts).toMatchObject({ inScope: 5, confirmed: 0, missing: 4, no_confirmer: 1 })
    expect(coachDoc?.reminder).toBeNull()
    expect(coachDoc?.rows.every((row) => row.confirmers === null && row.confirmationId === null)).toBe(true)
    expect(coachDoc?.rows.map((row) => row.displayName)).toContain('Jan Kowalski')
    expect((await groupStatus(request, coach.token, docs.groupB)).status).toBe(404)
    const coachTable = await documentStatus(request, coach.token, id)
    expect(coachTable.status, JSON.stringify(coachTable.body)).toBe(200)
    expect(coachTable.body?.items.map((row) => row.personId)).not.toContain(docs.c2)
    expect((await documentStatus(request, coach.token, id, `&groupId=${docs.groupB}`)).status).toBe(404)
    expect((await remind(request, coach.token, id, { groupId: docs.groupA })).status).toBe(403)
    // A guardian holds no status feature.
    expect((await groupStatus(request, docs.g1.token, docs.groupA)).status).toBe(403)

    // The coordinator: A and B, with "Remind" and the paper picker.
    const asCoordinator = await groupStatus(request, coordinator.token, docs.groupA)
    expect(asCoordinator.status, JSON.stringify(asCoordinator.body)).toBe(200)
    expect(asCoordinator.body?.canRemind).toBe(true)
    const doc = asCoordinator.body?.items.find((item) => item.id === id)
    expect(doc?.reminder).toMatchObject({ available: false, nextAllowedOn: calendarDate(3) })
    const jan = doc?.rows.find((row) => row.personId === docs.c1)
    expect(jan?.confirmers?.map((entry) => entry.personId).sort()).toEqual([docs.g1.personId, docs.g3.personId].sort())
    expect((await groupStatus(request, coordinator.token, docs.groupB)).status).toBe(200)
    expect((await groupStatus(request, coordinator.token, docs.groupC)).status).toBe(404)

    // On the publish day the reminder at publish counts.
    const tooSoon = await remind(request, coordinator.token, id, { groupId: docs.groupA })
    expect(tooSoon.status, JSON.stringify(tooSoon.body)).toBe(429)
    expect(tooSoon.body).toMatchObject({ code: 'club_documents_reminder_too_soon', nextAllowedOn: calendarDate(3) })

    // Three days later: the confirmers of group A's missing people — G1 (Jan, the teen), G3 (Jan), G2 (Leo) and the
    // adult — and nobody for the person without a confirmer.
    expect(await ageReminders(id, 3)).toBeGreaterThan(0)
    const available = await groupStatus(request, coordinator.token, docs.groupA)
    expect(available.body?.items.find((item) => item.id === id)?.reminder).toMatchObject({ available: true })
    const sent = await remind(request, coordinator.token, id, { groupId: docs.groupA })
    expect(sent.status, JSON.stringify(sent.body)).toBe(202)
    expect(sent.body).toMatchObject({ recipients: 4, nextAllowedAt: calendarDate(3) })
    const today = calendarDate()
    const remindedToday = [
      ...new Set(
        (await reminderRows(id))
          .filter((row) => row.idempotency_key.endsWith(`:${today}`))
          .map((row) => row.idempotency_key.split(':')[3]),
      ),
    ].sort()
    expect(remindedToday).toEqual([docs.g1.personId, docs.g2.personId, docs.g3.personId, docs.adult.personId].sort())
    const again = await remind(request, coordinator.token, id, { groupId: docs.groupA })
    expect(again.status, JSON.stringify(again.body)).toBe(429)
    // Group B alone (Ola, guardian G1): G1 was reminded today about this document, so 429 too.
    expect((await remind(request, coordinator.token, id, { groupId: docs.groupB })).status).toBe(429)
    // Another section's group is outside the coordinator's reach.
    expect((await remind(request, coordinator.token, id, { groupId: docs.groupC })).status).toBe(404)

    // On the phone: the coach follows the group page's link and reads the list without buttons; the coordinator sees
    // "Remind" (disabled until the next allowed date) and "Record paper".
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, coach.userId, coach.email)
    await page.goto(`/club/groups/${docs.groupA}`)
    await page.getByTestId('club-group-documents').click()
    await expect(page).toHaveURL(new RegExp(`/club/documents/status\\?groupId=${docs.groupA}`))
    const card = page.getByTestId('club-documents-status-document').first()
    await expect(card).toBeVisible()
    await expect(card.getByTestId('club-documents-status-count')).toContainText('0/5')
    await expect(card.getByTestId('club-documents-status-missing').first()).toBeVisible()
    await expect(card).toContainText('Jan Kowalski')
    await expect(page.getByTestId('club-documents-status-no-confirmer')).toHaveCount(1)
    await expect(page.getByTestId('club-documents-remind')).toHaveCount(0)
    await expect(page.getByTestId('club-documents-paper-open')).toHaveCount(0)
    await page.goto(`/club/documents/status?groupId=${docs.groupB}`)
    await expect(page.getByTestId('club-documents-status-not-found').first()).toBeVisible()

    await switchBrowserUser(page, request, club, coordinator.userId, coordinator.email)
    await page.goto(`/club/documents/status?groupId=${docs.groupA}`)
    await expect(page.getByTestId('club-documents-status-document').first()).toBeVisible()
    await expect(page.getByTestId('club-documents-remind').first()).toBeDisabled()
    await expect(page.getByTestId('club-documents-remind-hint').first()).toBeVisible()
    await expect(page.getByTestId('club-documents-paper-open').first()).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
