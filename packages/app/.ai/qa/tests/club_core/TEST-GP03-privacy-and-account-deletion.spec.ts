import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { publish } from '../_fixtures/publication'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-GP03 (Google Play spec phase 1, REQ-GP05, REQ-GP07, GP-AC-05, GP-AC-08; E40-S02 #1191): Vereino's privacy
// policy `/privacy` and the account deletion page `/account-deletion` open without a session on the instance's own
// address, in English and Polish, at 375 px, light and dark, without a blocking axe violation. Both name the publisher
// and the operator's address from configuration; the policy leads to a club's own notice through the club finder
// (typing club A opens A's notice on A's address); the deletion page's button leads through the finder to "Delete
// account" (phase 2, #1192). A second app process runs with the club domain and the two configuration values.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

const PUBLISHER = `QA Publisher ${uniqueSuffix()}`
const CONTACT = `operator-${uniqueSuffix()}@example.com`

let app: ClubDomainApp
let club: Club
let slug: string
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_STORE_PUBLISHER_NAME: PUBLISHER, VEREINO_OPERATOR_CONTACT_EMAIL: CONTACT })
  cleanups.push(() => app.stop())
  club = await createClub(request, 'gp03')
  cleanups.push(() => club.cleanup())
  slug = `qa-gp03-${uniqueSuffix()}`
  await publish(request, club.adminToken, slug, [])
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('TEST-GP03 the privacy policy and the account deletion page are public, in both locales', async ({
  page,
}, testInfo) => {
  // The config stores the System theme only on its own origin; store it on the club host too, or the dark scan
  // renders light (#1392, #1395).
  await prepareForAccessibilityScan(page)
  await page.setViewportSize({ width: 375, height: 812 })
  for (const locale of ['en', 'pl'] as const) {
    const switched = await page.request.post(`${app.appUrl}/api/auth/locale`, { data: { locale } })
    expect(switched.ok()).toBe(true)

    const privacyResponse = await page.goto(`${app.appUrl}/privacy`)
    expect(privacyResponse?.status()).toBe(200)
    const privacy = page.getByTestId('vereino-privacy')
    await expect(privacy.getByRole('heading', { level: 1 })).toHaveText(
      uiTextIn(locale, 'club_core.vereinoPrivacy.title'),
    )
    await expect(privacy).toContainText(PUBLISHER)
    await expect(page.getByTestId('vereino-privacy-contact')).toContainText(CONTACT)
    await expect(page.getByTestId('vereino-privacy-club-notice')).toHaveAttribute(
      'href',
      `/find-club?next=${encodeURIComponent('/p/{club}/privacy')}`,
    )
    await expect(page.getByTestId('vereino-privacy-deletion')).toHaveAttribute('href', '/account-deletion')
    await expectNoPageOverflow(page, 375)
    expect(
      await scanInColorSchemes(page, testInfo, `privacy ${locale}`, async () => {
        await expect(privacy).toBeVisible()
      }),
    ).toEqual({})

    const deletionResponse = await page.goto(`${app.appUrl}/account-deletion`)
    expect(deletionResponse?.status()).toBe(200)
    const deletion = page.getByTestId('account-deletion')
    await expect(deletion.getByRole('heading', { level: 1 })).toHaveText(
      uiTextIn(locale, 'club_core.accountDeletion.title'),
    )
    await expect(deletion).toContainText(PUBLISHER)
    await expect(page.getByTestId('account-deletion-contact').getByRole('link')).toHaveAttribute(
      'href',
      `mailto:${CONTACT}`,
    )
    await expect(page.getByTestId('account-deletion-sign-in')).toHaveText(
      uiTextIn(locale, 'club_core.accountDeletion.signIn'),
    )
    await expectNoPageOverflow(page, 375)
    expect(
      await scanInColorSchemes(page, testInfo, `account deletion ${locale}`, async () => {
        await expect(deletion).toBeVisible()
      }),
    ).toEqual({})
  }

  // The policy leads to club A's own notice through the finder.
  await page.goto(`${app.appUrl}/privacy`)
  await page.getByTestId('vereino-privacy-club-notice').click()
  await page.getByTestId('club-finder-label').fill(slug)
  await page.getByTestId('club-finder-label').press('Enter')
  await page.waitForURL(`${app.clubUrl(slug)}/p/${slug}/privacy`)

  // "Sign in and delete your account" leads through the finder to "Delete account" on A's address (phase 2, #1192).
  await page.goto(`${app.appUrl}/account-deletion`)
  await page.getByTestId('account-deletion-sign-in').click()
  await expect(page).toHaveURL(`${app.appUrl}/find-club?next=${encodeURIComponent('/club/profile/delete-account')}`)
  await page.getByTestId('club-finder-label').fill(slug)
  await page.getByTestId('club-finder-label').press('Enter')
  await page.waitForURL((url) => url.origin === app.clubUrl(slug))

  // The sign-in page links Vereino's policy, and the instance's landing page leads to the finder.
  await page.goto(`${app.appUrl}/login`)
  await expect(page.getByTestId('sign-in-vereino-privacy')).toHaveText(uiText('club_core.signIn.vereinoPrivacy'))
  await expect(page.getByTestId('sign-in-vereino-privacy')).toHaveAttribute('href', `${app.appUrl}/privacy`)
  await page.goto(`${app.bareUrl}/`)
  await expect(page.getByTestId('club-landing-find-club')).toHaveAttribute('href', '/find-club')
})
