import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { bulkFamilies } from '../_fixtures/bulk-invitations'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// The bulk invitation says what to fix (#2047, gap analysis round 3 P25): on `/backend/people/invitations` every tab
// shows one hint, and a guardian held back by their data has a link to the tab of their person page where the fix is
// made ("Shared e-mail": Zenon → Details). A failure of a send shows its reason, one hint and that link: the send's
// answer is replaced here by an `email_taken` failure for Anna, because the server recomputes the plan under its lock
// and only a race produces that failure for real. Both locales, 375 px without horizontal overflow, no console error
// and no 403/404 from the API.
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

test('ISSUE-2047 every tab and every failure of the bulk invitation says what to fix', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-2047')
  try {
    const families = await bulkFamilies(request, club, 'issue-2047')
    page.setDefaultTimeout(30_000)
    const watched = watch(page)
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)

    const ready = async () => {
      await expect(page.getByTestId('people-bulk-will-invite')).toBeVisible()
    }
    const list = page.getByTestId('people-bulk-invitations')
    const hint = page.getByTestId('people-bulk-tab-hint')
    const zenonHref = `/backend/people/persons/${families.sharedEmail.personId}?tab=details`

    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      for (const width of [1280, 375]) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/backend/people/invitations')
        await ready()
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        const tabs = page.getByTestId('people-bulk-tabs')

        // "Will be invited" (the first tab): a hint and no fix column.
        await expect(hint).toHaveAttribute('data-tab', 'toInvite')
        await expect(hint).toHaveText(uiTextIn(locale, 'people.invitations.bulk.hint.toInvite'))
        await expect(list.getByTestId('people-bulk-fix')).toHaveCount(0)

        // "Shared e-mail": the hint and Zenon's link to the Details of his page.
        await tabs.getByRole('tab', { name: uiTextIn(locale, 'people.invitations.bulk.tabs.sharedEmail') }).click()
        await expect(hint).toHaveAttribute('data-tab', 'sharedEmail')
        await expect(hint).toHaveText(uiTextIn(locale, 'people.invitations.bulk.hint.sharedEmail'))
        const fix = list.getByTestId('people-bulk-fix')
        await expect(fix).toHaveCount(1)
        await expect(fix).toHaveAttribute('href', zenonHref)
        await expect(fix).toContainText(uiTextIn(locale, 'people.invitations.bulk.fix.sharedEmail'))

        // "No birth date": Dorota's link names the birth date.
        await tabs.getByRole('tab', { name: uiTextIn(locale, 'people.invitations.bulk.tabs.noBirthDate') }).click()
        await expect(hint).toHaveText(uiTextIn(locale, 'people.invitations.bulk.hint.noBirthDate'))
        await expect(list.getByTestId('people-bulk-fix')).toContainText(
          uiTextIn(locale, 'people.invitations.bulk.fix.noBirthDate'),
        )

        if (width === 375) await expectNoPageOverflow(page)
        await page.screenshot({ path: testInfo.outputPath(`issue-2047-tabs-${locale}-${String(width)}.png`) })
      }
    }

    // A send whose answer names Anna as `email_taken`: reason, hint and the link to the Details of her page.
    const anna = families.toInvite[0]
    await page.route('**/api/people/invitations/bulk', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const body = route.request().postDataJSON() as { personIds: string[] }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          invited: body.personIds.length - 1,
          failed: [{ personId: anna.personId, code: 'email_taken' }],
          skipped: [],
        }),
      })
    })
    await page.setViewportSize({ width: 375, height: 900 })
    await page.goto('/backend/people/invitations')
    await ready()
    await page.getByTestId('people-bulk-send').click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByRole('button', { name: uiText('people.invitations.bulk.send', { params: { count: 3 } }) }).click()
    const failure = page.getByTestId('people-bulk-failure')
    await expect(failure).toHaveCount(1)
    await expect(failure).toHaveAttribute('data-code', 'email_taken')
    await expect(failure).toContainText('Anna Adamska')
    await expect(failure).toContainText(uiTextIn('en', 'people.invitations.bulk.failure.email_taken'))
    await expect(failure.getByTestId('people-bulk-failure-hint')).toHaveText(
      uiTextIn('en', 'people.invitations.bulk.failureHint.email_taken'),
    )
    const failureFix = failure.getByTestId('people-bulk-fix')
    await expect(failureFix).toHaveAttribute('href', `/backend/people/persons/${anna.personId}?tab=details`)
    await expect(failureFix).toContainText(uiTextIn('en', 'people.invitations.bulk.fix.sharedEmail'))
    await expectNoPageOverflow(page)
    await page.screenshot({ path: testInfo.outputPath('issue-2047-failure-en-375.png'), fullPage: true })
    await page.unroute('**/api/people/invitations/bulk')

    // The link opens the guardian's page on Details, where the e-mail is changed.
    await failureFix.click()
    await expect(page).toHaveURL(new RegExp(`/backend/people/persons/${anna.personId}\\?tab=details$`))

    expect(watched.errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
