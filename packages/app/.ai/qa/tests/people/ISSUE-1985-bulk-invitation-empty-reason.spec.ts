import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { previewBulk, sendBulk } from '../_fixtures/bulk-invitations'
import { birthDateTurning, calendarDate, createClub, createPerson, type Club } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// Invite families with nobody to invite (#1985): the panel notice on `/backend/people/invitations` names the actual
// reason. A group whose only guardian has no e-mail says the guardians miss data (not "already invited or joined") and
// its button opens the "No e-mail" tab; a group whose only guardian is invited says every family is already invited.
// Both locales; no console error and no 403/404 from the API along the way.
test.describe.configure({ timeout: 300_000 })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

function watch(page: Page): { errors: string[] } {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    const url = response.url()
    if (url.includes('/api/') && (response.status() === 403 || response.status() === 404)) {
      errors.push(`${String(response.status())} ${url}`)
    }
  })
  return { errors }
}

/** One group with one child and one guardian; returns the group and the guardian. */
async function family(
  request: APIRequestContext,
  club: Club,
  sectionId: string,
  name: string,
  email: string | null,
): Promise<{ groupId: string; guardianId: string }> {
  const admin = club.adminToken
  const since = addDays(calendarDate(), -30)
  const groupId = await createGroup(request, admin, { sectionId, name, kind: 'team' })
  const child = await createPerson(request, admin, { firstName: name, lastName: 'Kid', birthDate: birthDateTurning(9) })
  await addMembership(request, admin, { groupId, personId: child, role: 'participant', validFrom: since })
  const guardianId = await createPerson(request, admin, {
    firstName: name,
    lastName: 'Parent',
    birthDate: birthDateTurning(38),
    ...(email ? { email } : {}),
  })
  await createGuardianship(request, admin, {
    guardianPersonId: guardianId,
    wardPersonId: child,
    isPrimaryPayer: false,
    consents: { regulations: true },
    validFrom: since,
  })
  return { groupId, guardianId }
}

test('ISSUE-1985 the panel notice names why nobody can be invited', async ({ page, request }, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1985')
  try {
    const section = await createStructure(request, club.adminToken, 'sections', { name: 'Piłka nożna' })
    const noEmail = await family(request, club, section, 'Orliki', null)
    const invited = await family(request, club, section, 'Żaki', uniqueAddress('issue-1985-invited'))
    const sent = await sendBulk(request, club.adminToken, { personIds: [invited.guardianId], groupId: invited.groupId })
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    expect(sent.body?.invited).toBe(1)
    const plan = await previewBulk(request, club.adminToken, `groupId=${invited.groupId}`)
    expect(plan.body?.counts).toMatchObject({ toInvite: 0, invited: 1 })

    page.setDefaultTimeout(30_000)
    const watched = watch(page)
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const notice = page.getByTestId('people-bulk-empty')
    const tabs = page.getByTestId('people-bulk-tabs')
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)

      // Only a guardian without an e-mail: the notice names the missing data and opens the "No e-mail" tab.
      await page.goto(`/backend/people/invitations?groupId=${encodeURIComponent(noEmail.groupId)}`)
      await expect(notice).toHaveAttribute('data-reason', 'needs_office')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(notice).toContainText(uiText('people.invitations.bulk.emptyReason.needsData'))
      await expect(notice).not.toContainText(uiText('people.invitations.bulk.empty'))
      await expect(page.getByTestId('people-bulk-count-noEmail')).toHaveText('1')
      const noEmailTab = tabs.getByRole('tab', { name: uiText('people.invitations.bulk.tabs.noEmail') })
      await expect(noEmailTab).toHaveAttribute('aria-selected', 'false')
      await page.getByTestId('people-bulk-empty-tab').click()
      await expect(noEmailTab).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('people-bulk-invitations').getByText('Orliki Parent')).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath(`issue-1985-no-email-${locale}.png`), fullPage: true })

      // Only an invited guardian: every family of the selection is already invited.
      await page.goto(`/backend/people/invitations?groupId=${encodeURIComponent(invited.groupId)}`)
      await expect(notice).toHaveAttribute('data-reason', 'all_invited')
      await expect(notice).toContainText(uiText('people.invitations.bulk.emptyReason.allInvited'))
      await expect(page.getByTestId('people-bulk-empty-tab')).toHaveCount(0)
      await expect(page.getByTestId('people-bulk-count-invited')).toHaveText('1')
      await page.screenshot({ path: testInfo.outputPath(`issue-1985-invited-${locale}.png`), fullPage: true })
    }
    expect(watched.errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
