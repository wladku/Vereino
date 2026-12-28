import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { expectNoPageOverflow, scanBlockingViolations } from '../_fixtures/axe'
import { bulkFamilies, bulkStaff, type SignedInStaff } from '../_fixtures/bulk-invitations'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// A group chat text that announces the app (#2052, gap analysis round 3 P33; owner decision of 2026-12-27): the
// coordinator's bulk sheet on `/club/invitations` and the coach's group page `/club/groups/[id]` both offer "Copy text
// for the group chat". The dialog shows the text, which names the club and says to look for the club's invitation
// e-mail or to ask the coach for the code; it holds no link, no code and no name of a family (D-044). Copy puts the
// same text on the clipboard. Phone width (375 px), pl and en, axe without blocking violations, no console error and
// no 403/404 from the API.
test.describe.configure({ timeout: 360_000 })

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

/** Opens the dialog, checks the text and the copy, and closes it again. */
async function checkDialog(
  page: Page,
  testInfo: TestInfo,
  name: string,
  familyNames: readonly string[],
): Promise<void> {
  await page.getByTestId('people-group-chat-open').click()
  const dialog = page.getByTestId('people-group-chat-dialog')
  await expect(dialog).toBeVisible()
  const field = dialog.getByTestId('people-group-chat-text')
  await expect(field).toHaveValue(uiText('people.groupChat.text', { exact: true }))
  const text = await field.inputValue()
  expect(text).not.toMatch(/https?:|www\.|\/\/|@/)
  for (const family of familyNames) expect(text).not.toContain(family)
  await dialog.getByTestId('people-group-chat-copy').click()
  await expect(dialog.getByTestId('people-group-chat-status')).toHaveText(
    uiText('people.groupChat.copied', { exact: true }),
  )
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text)
  await expectNoPageOverflow(page, 375)
  expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
}

test('ISSUE-2052 the coordinator and the coach copy a group chat text with no link', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-2052')
  try {
    const families = await bulkFamilies(request, club, 'issue-2052')
    const familyNames = families.toInvite.map((family) => `${family.firstName} ${family.lastName}`)
    const { coach, coordinator } = await bulkStaff(request, club, families)

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    const watched = watch(page)

    const signIn = async (staff: SignedInStaff) => {
      await page.context().clearCookies()
      await signInBrowser(page, request, club, staff.userId, staff.email)
    }

    // The coordinator: the bulk sheet offers the text below the families.
    await signIn(coordinator)
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      await page.goto('/club/invitations')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await page.getByTestId('club-invitations-bulk-open').click()
      const sheet = page.getByTestId('club-invitations-bulk-sheet')
      await expect(sheet.getByTestId('club-invitations-bulk-counts')).toBeVisible()
      await expect(sheet.getByTestId('people-group-chat-open')).toHaveText(
        uiText('people.groupChat.action', { exact: true }),
      )
      await checkDialog(page, testInfo, `issue-2052-coordinator-${locale}`, familyNames)
      // Escape closed the dialog only; the sheet is still open.
      await expect(sheet).toBeVisible()
    }

    // The coach: the group page offers the text next to "Invite families".
    await signIn(coach)
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      await page.goto(`/club/groups/${encodeURIComponent(families.orliki)}`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('club-group-invite-families')).toBeVisible()
      await expect(page.getByTestId('people-group-chat-open')).toHaveText(
        uiText('people.groupChat.action', { exact: true }),
      )
      await checkDialog(page, testInfo, `issue-2052-coach-${locale}`, familyNames)
    }
    expect(watched.errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
