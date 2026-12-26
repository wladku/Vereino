import { expect, test, type Page, type TestInfo } from '@playwright/test'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanInColorSchemes,
  switchColorScheme,
} from '../_fixtures/axe'
import { birthDateTurning, createClub, createPerson, uniqueSuffix } from '../_fixtures/club'
import { invitedGuardianOf, linkFor, pathOf } from '../_fixtures/invitation-links'
import { capturedEmails, signInThroughForm, updateClubSettings } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1947: an invited person sets the first password on a page that shows the club — the club's name and logo in
// the header and one heading naming the club, from the invitation link `/club/i/{token}` to the sign-in. An ordinary
// password reset, an unknown token and a used one still get the platform's page, which names no club.
test.describe.configure({ timeout: 360_000 })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.status(), await response.text()).toBe(200)
}

async function shot(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`)
  await page.screenshot({ path, fullPage: true })
  await testInfo.attach(name, { path, contentType: 'image/png' })
}

/** The path and query of an absolute link, on the test server's own address. */
function onThisServer(url: string): string {
  const parsed = new URL(url)
  return parsed.pathname + parsed.search
}

/** The platform's own page shows no trace of the club. */
async function expectPlatformPage(page: Page, clubName: string) {
  await expect(page.getByTestId('invited-password-page')).toHaveCount(0)
  await expect(page.getByText(clubName)).toHaveCount(0)
}

test('ISSUE-1947 an invited person sets the password on a page that shows the club; a reset keeps the platform page', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1947')
  try {
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await prepareForAccessibilityScan(page)
    // A club has its settings row (every club `club_core create-club` makes does); its page is not published, so the
    // frame shows the name with its initial in place of the logo.
    const shortName = `KS Tosia ${uniqueSuffix()}`
    const saved = await updateClubSettings(request, club.adminToken, { shortName })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    const ward = await createPerson(request, club.adminToken, {
      firstName: 'Tosia',
      lastName: `Kowal${uniqueSuffix()}`,
      birthDate: birthDateTurning(9),
    })
    const guardian = await invitedGuardianOf(request, club, ward, { firstName: 'Ewa', lastName: 'Kowal' })

    // 1. The invitation link → Set your password → the club-framed password page.
    const url = await linkFor(request, club.adminToken, guardian.personId)
    await page.goto(pathOf(url))
    await expect(page.getByTestId('invitation-page')).toHaveAttribute('data-state', 'valid')
    const clubName = (await page.getByTestId('invitation-page-club').textContent())?.trim() ?? ''
    expect(clubName).toBe(shortName)
    await page.getByTestId('invitation-page-start').click()
    await page.waitForURL(/\/reset\//)
    const setupUrl = page.url()
    const framed = page.getByTestId('invited-password-page')
    await expect(framed).toBeVisible()
    await expect(page.getByTestId('invited-password-club')).toHaveText(clubName)
    await expect(page.getByTestId('public-logo-initial')).toHaveText(shortName.charAt(0))

    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      await page.reload()
      await expect(
        framed.getByRole('heading', {
          level: 1,
          name: uiText('people.invitedPassword.title', { exact: true, params: { club: clubName } }),
        }),
      ).toBeVisible()
      await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
      for (const colorScheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, colorScheme)
        await shot(page, testInfo, `1-invited-password-${locale}-${colorScheme}`)
      }
      await switchColorScheme(page, 'light')
    }
    const violations = await scanInColorSchemes(page, testInfo, '/reset/{token} invited', async () => {
      await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    })
    expect(violations).toEqual({})
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })

    // A missing repeat is named at its field and in the summary; nothing is sent.
    const form = page.locator('form[data-auth-ready="1"]')
    const password = `quiet harbour lights ${uniqueSuffix()}`
    await form.locator('#password').fill(password)
    await form.locator('button[type="submit"]').click()
    await expect(page.getByTestId('invited-password-problems')).toBeVisible()
    await expect(form.locator('#confirmPassword')).toHaveAttribute('aria-invalid', 'true')
    await expect(form.locator('#confirmPassword')).toBeFocused()
    await shot(page, testInfo, '2-invited-password-mismatch')

    // 2. Setting the password leads to the sign-in, which signs the guardian in.
    await form.locator('#confirmPassword').fill(password)
    await expect(form.locator('#confirmPassword')).not.toHaveAttribute('aria-invalid', 'true')
    await form.locator('button[type="submit"]').click()
    await page.waitForURL((target) => target.pathname.startsWith('/login'), { timeout: 30_000 })
    await signInThroughForm(page, guardian.email, password)
    await expect(page).toHaveURL(/\/club/)

    // 3. The same link once used: the platform's "no longer valid" page, which names no club.
    await page.context().clearCookies()
    await page.goto(onThisServer(setupUrl))
    await expect(page.locator('[data-auth-token-state="expired"]')).toBeVisible()
    await expectPlatformPage(page, clubName)

    // 4. An unknown token with the club's tenant in the link: the platform's page, no club.
    const tenant = new URL(setupUrl).searchParams.get('tenant')
    expect(tenant).toBeTruthy()
    await page.goto(`/reset/${'0'.repeat(64)}?tenant=${String(tenant)}`)
    await expect(page.locator('[data-auth-token-state="expired"]')).toBeVisible()
    await expectPlatformPage(page, clubName)

    // 5. An ordinary reset of the same (now active) account: the platform's form, as before, without the club.
    const before = capturedEmails(guardian.email).length
    const reset = await request.post('/api/auth/reset', { form: { email: guardian.email, tenantId: String(tenant) } })
    expect(reset.ok(), String(reset.status())).toBe(true)
    const resetLink = () =>
      capturedEmails(guardian.email)
        .slice(before)
        .flatMap((entry) => entry.links)
        .find((href) => href.includes('/reset/'))
    await expect.poll(resetLink, { timeout: 20_000 }).toBeTruthy()
    const link = String(resetLink())
    await page.goto(`${new URL(link).pathname}?tenant=${String(tenant)}`)
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    await expect(page.locator('#password')).toBeVisible()
    await expectPlatformPage(page, clubName)
    await shot(page, testInfo, '3-ordinary-reset-platform-page')
  } finally {
    await club.cleanup()
  }
})
