import { expect, test } from '@playwright/test'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import {
  confirmDocument,
  confirmationPrint,
  documentsClubFor,
  draftDocument,
  published,
  staffDocuments,
  versionPrint,
} from '../_fixtures/club-documents'

// TEST-PD06 (participation declarations spec REQ-PD08, REQ-PD14; #1697, #1698): the guardian, the administrator and
// the section's coordinator open the printable confirmation — title, version, body, the child's birth year only, who
// confirmed, the hash — while a treasurer, a coach, another section's coordinator and another family get 404; the
// administrator, the treasurer and the section's coordinator print the document version with the blank name, date and
// signature lines and no person (phase 2 on the phone), another section's coordinator and a guardian get 404.
test.describe.configure({ timeout: 600_000 })

test('TEST-PD06 the printable confirmation and the printable document version', async ({ page, request }) => {
  const club = await createClub(request, 'test-pd06-print')
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, { scopeKind: 'section', sectionId: docs.section })
    const { versionId } = await published(request, docs.admin, id)
    const confirmed = await confirmDocument(request, docs.g1.token, id, versionId, [docs.c1])
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(201)
    const confirmationId = String(confirmed.body?.items?.[0]?.confirmationId)
    const treasurer = await signedInStaff(request, club, {
      firstName: 'Halina',
      lastName: 'Skarbnik',
      role: 'treasurer',
    })
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Celina',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: docs.section,
    })
    const otherCoordinator = await signedInStaff(request, club, {
      firstName: 'Olaf',
      lastName: 'Inny',
      role: 'coordinator',
      sectionId: docs.otherSection,
    })

    // API grants.
    const asGuardian = await confirmationPrint(request, docs.g1.token, confirmationId)
    expect(asGuardian.status, JSON.stringify(asGuardian.body)).toBe(200)
    // The child was born on the club-zone date (`birthDateTurning`), so the year comes from that date too: the
    // runner's own clock (UTC) is still in the old year during the first hour of 1 January in Warsaw (#2184).
    const birthYear = Number(calendarDate().slice(0, 4)) - 10
    expect(asGuardian.body).toMatchObject({ subject: { name: 'Jan Kowalski' }, byRole: 'guardian', channel: 'app' })
    expect([birthYear, birthYear - 1]).toContain((asGuardian.body?.subject as { birthYear: number }).birthYear)
    expect(JSON.stringify(asGuardian.body)).not.toContain('birthDate')
    expect((await confirmationPrint(request, docs.admin, confirmationId)).status).toBe(200)
    expect((await confirmationPrint(request, coordinator.token, confirmationId)).status).toBe(200)
    expect((await confirmationPrint(request, otherCoordinator.token, confirmationId)).status).toBe(404)
    expect((await confirmationPrint(request, treasurer.token, confirmationId)).status).toBe(404)
    expect((await confirmationPrint(request, docs.g2.token, confirmationId)).status).toBe(404)
    expect((await versionPrint(request, docs.admin, versionId)).status).toBe(200)
    const asTreasurer = await versionPrint(request, treasurer.token, versionId)
    expect(asTreasurer.status, JSON.stringify(asTreasurer.body)).toBe(200)
    expect(JSON.stringify(asTreasurer.body)).not.toContain('Jan Kowalski')
    expect((await versionPrint(request, coordinator.token, versionId)).status).toBe(200)
    expect((await versionPrint(request, otherCoordinator.token, versionId)).status).toBe(404)
    expect((await versionPrint(request, docs.g1.token, versionId)).status).toBe(404)
    // A club-wide document: the administrator and the treasurer print it, no section's coordinator.
    const clubWide = await draftDocument(request, docs.admin, { scopeKind: 'club', title: 'Deklaracja członkowska' })
    const clubVersion = (await published(request, docs.admin, clubWide)).versionId
    expect((await versionPrint(request, treasurer.token, clubVersion)).status).toBe(200)
    expect((await versionPrint(request, coordinator.token, clubVersion)).status).toBe(404)
    // The phone print list: the treasurer every published document, the coordinator their section's, a guardian none.
    const listed = async (token: string) => {
      const result = await staffDocuments(request, token)
      expect(result.status, JSON.stringify(result.body)).toBe(200)
      return (result.body?.items ?? []).map((item) => item.id).sort()
    }
    expect(await listed(treasurer.token)).toEqual([id, clubWide].sort())
    expect(await listed(coordinator.token)).toEqual([id])
    expect(await listed(otherCoordinator.token)).toEqual([])
    expect(await listed(docs.g1.token)).toEqual([])

    // The pages.
    await signInBrowser(page, request, club, docs.g1.userId, docs.g1.email)
    await page.goto(`/club/documents/confirmations/${confirmationId}/print`)
    const sheet = page.getByTestId('club-confirmation-print-sheet')
    await expect(sheet).toBeVisible()
    await expect(page.getByTestId('club-confirmation-print-reference')).toContainText(
      confirmationId.slice(0, 4).toUpperCase(),
    )
    await expect(sheet).toContainText('Regulamin sekcji Pływanie')
    await expect(sheet).toContainText('§2. Uczestnik przychodzi 10 minut wcześniej.')
    await expect(page.getByTestId('club-confirmation-print-subject')).toContainText('Jan Kowalski')
    await expect(page.getByTestId('club-confirmation-print-confirmer')).toContainText('Anna Kowalska')
    await page.goto(`/club/documents/versions/${versionId}/print`)
    // The route decides by grants: a guardian never sees the sheet.
    await expect(page.getByTestId('club-version-print-sheet')).toHaveCount(0)

    // The treasurer prints the version on the phone (phase 2).
    await page.setViewportSize({ width: 375, height: 812 })
    await switchBrowserUser(page, request, club, treasurer.userId, treasurer.email)
    await page.goto(`/club/documents/versions/${versionId}/print`)
    await expect(page.getByTestId('club-version-print-sheet')).toBeVisible()
    await expect(page.getByTestId('club-version-print-signature')).toBeVisible()

    await page.setViewportSize({ width: 1280, height: 900 })
    await switchBrowserUser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto(`/club/documents/versions/${versionId}/print`)
    const version = page.getByTestId('club-version-print-sheet')
    await expect(version).toBeVisible()
    await expect(page.getByTestId('club-version-print-title')).toContainText('Regulamin sekcji Pływanie')
    await expect(version).toContainText('§1. Zajęcia odbywają się według planu sekcji.')
    await expect(page.getByTestId('club-version-print-signature')).toBeVisible()
    await expect(version).not.toContainText('Jan Kowalski')
  } finally {
    await club.cleanup()
  }
})
