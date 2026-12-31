import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  scanInColorSchemes,
  switchColorScheme,
} from '../_fixtures/axe'
import { birthDateTurning, createClub, createPerson, uniqueSuffix } from '../_fixtures/club'
import { invitedGuardianOf, linkFor, pathOf } from '../_fixtures/invitation-links'
import { publish, putSettings } from '../_fixtures/publication'
import { computed, contrast, resolvedColour, rgbOf } from '../_fixtures/style-refresh'
import { uiText } from '../_fixtures/ui-text'

// TEST-VS05, sign-in and password reset part (new app style spec phase 2, REQ-VS05, REQ-VS09; #2163): the integration
// app runs `VEREINO_STYLE_REFRESH=all`. Sign-in (`/login?club=`, mockup `sign-in`): the club stands in a tall header in
// its colour — for a dark (#0b2a5b) and a light (#ffd400) club colour the text is the computed foreground at ≥ 4.5:1,
// the line drawing shows and the name is in the display face (Manrope); the fields are 52 px, the main button ≥ 54 px in
// Manrope; the forgot-password link has the scoped focus outline. Its states: loading (a delayed club read shows the
// header placeholder), error (a club read answering 500 leaves the neutral form) and a refused sign-in (the form's
// error). Reset (`/reset`, `/reset/{token}`, mockup `password-reset`): the header with the back arrow to `/login` and the
// page's one heading, the 52 px field, a field error, the sent state with "Back to login" as the main button, and the
// expired-link state. The invited person's page (`/reset/{token}` of an invited account) carries the club header in the
// club's colour with the logo initial on the header's text colour, and its error summary. Every screen in `pl` and `en`,
// light and dark, at 375 px with no overflow at 320 px, axe clean (the sign-in page above the platform baseline).
test.describe.configure({ timeout: 600_000 })

const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'

async function setLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  expect((await page.request.post('/api/auth/locale', { data: { locale } })).ok()).toBe(true)
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`)
  await page.screenshot({ path, fullPage: true })
  await testInfo.attach(name, { path, contentType: 'image/png' })
}

async function heightOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('no box')
  return box.height
}

/** A header in the club colour: the computed foreground at ≥ 4.5:1 and the line drawing. */
async function expectAccentHeader(header: Locator, accent: string, foreground: string, label: string): Promise<void> {
  const colours = await computed(header)
  expect(colours.background, label).toBe(rgbOf(accent))
  expect(colours.text, label).toBe(rgbOf(foreground))
  expect(contrast(colours.background, colours.text), label).toBeGreaterThanOrEqual(4.5)
  await expect(header.getByTestId('club-line-art')).toBeVisible()
}

async function expectManrope(locator: Locator, label: string): Promise<void> {
  expect((await computed(locator)).fontFamily.toLowerCase(), label).toContain('manrope')
}

/** The new look's 52 px field around the input `#id`. */
async function expectTallField(page: Page, id: string, label: string): Promise<void> {
  const wrapper = page.locator(`#${id}`).locator('xpath=..')
  expect(await heightOf(wrapper), label).toBeGreaterThanOrEqual(51.5)
}

/** Reached by the keyboard (back one stop and forward again), the link shows the scoped `--foreground` outline. */
async function expectLinkFocus(page: Page, link: Locator, label: string): Promise<void> {
  await link.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  const style = await computed(link)
  expect(style.outlineStyle, label).toBe('solid')
  expect(style.outline, label).toBe(await resolvedColour(page, 'var(--foreground)'))
}

async function expectBothWidthsFit(page: Page): Promise<void> {
  await expectNoPageOverflow(page, 375)
  await expectNoPageOverflow(page)
  await page.setViewportSize({ width: 375, height: 812 })
}

test('TEST-VS05 sign-in in the new look: club header, fields, loading, error and refused states, axe', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vs05-sign-in')
  try {
    const slug = `vs05-${uniqueSuffix()}`
    await publish(request, club.adminToken, slug, ['contact'])
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const header = page.locator('header').filter({ has: page.getByTestId('sign-in-club') })

    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, club.adminToken, { accentColor: accent })).status).toBe(200)
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        await page.goto(`/login?club=${slug}`)
        await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
        for (const scheme of ['light', 'dark'] as const) {
          await switchColorScheme(page, scheme)
          const label = `${accent} ${locale} ${scheme}`
          await expect(page.getByTestId('sign-in-club-tagline')).toHaveText(
            uiText('vereino.login.tagline', { exact: true }),
          )
          await expectAccentHeader(header, accent, foreground, label)
          await expectManrope(page.getByTestId('sign-in-club-name'), label)
          expect((await computed(page.getByTestId('sign-in-club-name'))).text, label).toBe(rgbOf(foreground))
          // The form stands on the plain page (no card, no brand panel behind it): its heading and labels read on it.
          await expect(page.locator('.om-login-brand-panel')).toBeHidden()
          const pageBackground = await resolvedColour(page, 'var(--background)')
          for (const text of [page.locator('main h1'), page.locator('label[for="email"]')]) {
            expect(contrast((await computed(text)).text, pageBackground), label).toBeGreaterThanOrEqual(4.5)
          }
          await expectTallField(page, 'email', label)
          await expectTallField(page, 'password', label)
          const submit = page.locator('form button[type="submit"]')
          expect(await heightOf(submit), label).toBeGreaterThanOrEqual(53.5)
          await expectManrope(submit, label)
          await expectLinkFocus(page, page.locator('form a[href^="/reset"]'), label)
          if (locale === 'pl') await shot(page, testInfo, `login-${accent.slice(1)}-${scheme}`)
        }
        await switchColorScheme(page, 'light')
        await expectBothWidthsFit(page)
      }
      const violations = await scanInColorSchemes(
        page,
        testInfo,
        `/login ${accent}`,
        async () => {
          await expect(page.getByTestId('sign-in-club-name')).toBeVisible()
          await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
        },
        { platformBaseline: true },
      )
      expect(violations).toEqual({})
    }

    // Loading: while the club read is held, the tall header shows its placeholder; then the club.
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(`**/api/club_core/public/${slug}`, async (route) => {
      await held
      await route.continue()
    })
    await page.goto(`/login?club=${slug}`)
    await expect(page.getByTestId('sign-in-club-loading')).toBeVisible()
    await expect(page.locator('header').filter({ has: page.getByTestId('sign-in-club-loading') })).toBeVisible()
    // The held read keeps the network busy, so the overflow is measured directly instead of after network idle.
    await page.setViewportSize({ width: 320, height: 720 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBeLessThanOrEqual(0)
    await page.setViewportSize({ width: 375, height: 812 })
    await shot(page, testInfo, 'login-loading')
    release()
    await expect(page.getByTestId('sign-in-club-name')).toBeVisible()
    await page.unrouteAll({ behavior: 'wait' })

    // Error: a club read that fails leaves the neutral form, which still works and fits.
    await page.route(`**/api/club_core/public/${slug}`, (route) => route.fulfill({ status: 500, body: '{}' }))
    await page.goto(`/login?club=${slug}`)
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    await expect(page.getByTestId('sign-in-club-loading')).toHaveCount(0)
    await expect(page.getByTestId('sign-in-club')).toHaveCount(0)
    await expectTallField(page, 'email', 'club read failed')
    await expectBothWidthsFit(page)
    await shot(page, testInfo, 'login-club-error')
    await page.unrouteAll({ behavior: 'wait' })

    // A refused sign-in: the form's own error, in both themes, axe clean.
    await page.goto(`/login?club=${slug}`)
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    await page.locator('#email').fill(`nobody-${uniqueSuffix()}@example.com`)
    await page.locator('#password').fill(`Wrong-${uniqueSuffix()}-Aa1!`)
    await page.locator('form button[type="submit"]').click()
    const refused = page.locator('form [role="alert"]')
    await expect(refused).toBeVisible()
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      await expect(refused).toBeVisible()
      expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true }), scheme).toEqual([])
      await shot(page, testInfo, `login-refused-${scheme}`)
    }
    await switchColorScheme(page, 'light')
    await expectBothWidthsFit(page)
  } finally {
    await club.cleanup()
  }
})

test('TEST-VS05 password reset in the new look: header with the way back, field error, sent and expired states, axe', async ({
  page,
}, testInfo) => {
  page.setDefaultTimeout(30_000)
  await prepareForAccessibilityScan(page)
  await page.setViewportSize({ width: 375, height: 812 })
  const back = page.getByTestId('auth-page-back')

  for (const locale of ['pl', 'en'] as const) {
    await setLocale(page, locale)
    await page.goto('/reset')
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      const label = `/reset ${locale} ${scheme}`
      const heading = page.getByRole('heading', { level: 1, name: uiText('auth.resetPassword', { exact: true }) })
      await expect(heading).toBeVisible()
      await expectManrope(heading, label)
      await expect(back).toHaveAttribute('href', '/login')
      await expect(back).toHaveAccessibleName(uiText('auth.reset.backToLogin', { exact: true }))
      expect(await heightOf(back), label).toBeGreaterThanOrEqual(44)
      // The default club colour (the primary pair) with the line drawing; the header names no club.
      const header = page.locator('header').filter({ has: back })
      const colours = await computed(header)
      expect(colours.background, label).toBe(await resolvedColour(page, 'var(--primary)'))
      expect(contrast(colours.background, colours.text), label).toBeGreaterThanOrEqual(4.5)
      await expect(header.getByTestId('club-line-art')).toBeVisible()
      await expectTallField(page, 'email', label)
      await expectLinkFocus(page, back, label)
      if (locale === 'pl') await shot(page, testInfo, `reset-${scheme}`)
    }
    await switchColorScheme(page, 'light')
    await expectBothWidthsFit(page)
  }
  const formViolations = await scanInColorSchemes(page, testInfo, '/reset', async () => {
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
  })
  expect(formViolations).toEqual({})

  // A field error: an e-mail address that is not one.
  await page.locator('#email').fill('not-an-address')
  await page.locator('form button[type="submit"]').click()
  await expect(page.locator('#email-error')).toBeVisible()
  for (const scheme of ['light', 'dark'] as const) {
    await switchColorScheme(page, scheme)
    expect(await scanBlockingViolations(page, testInfo), `field error ${scheme}`).toEqual([])
    await shot(page, testInfo, `reset-field-error-${scheme}`)
  }
  await switchColorScheme(page, 'light')

  // The sent state: the card with the message and "Back to login" as the main button.
  await page.locator('#email').fill(`nobody-${uniqueSuffix()}@example.com`)
  await page.locator('form button[type="submit"]').click()
  await expect(page.getByText(uiText('auth.reset.sent'))).toBeVisible()
  const backToLogin = page.locator('[data-slot="card-content"] > div > a[href="/login"]')
  await expect(backToLogin).toHaveText(uiText('auth.reset.backToLogin', { exact: true }))
  for (const scheme of ['light', 'dark'] as const) {
    await switchColorScheme(page, scheme)
    const style = await computed(backToLogin)
    expect(style.background, scheme).toBe(await resolvedColour(page, 'var(--primary)'))
    expect(contrast(style.background, style.text), scheme).toBeGreaterThanOrEqual(4.5)
    expect(await heightOf(backToLogin), scheme).toBeGreaterThanOrEqual(47.5)
    expect(await scanBlockingViolations(page, testInfo), `sent ${scheme}`).toEqual([])
    await shot(page, testInfo, `reset-sent-${scheme}`)
  }
  await switchColorScheme(page, 'light')
  await expectBothWidthsFit(page)

  // `/reset/{token}` of an unknown token: the platform page in the new frame, in its expired state.
  for (const locale of ['pl', 'en'] as const) {
    await setLocale(page, locale)
    await page.goto(`/reset/${'0'.repeat(48)}`)
    await expect(page.locator('[data-auth-token-state="expired"]')).toBeVisible()
    await expect(back).toHaveAttribute('href', '/login')
    await expect(
      page.getByRole('heading', { level: 1, name: uiText('auth.resetPassword', { exact: true }) }),
    ).toBeVisible()
    await expectBothWidthsFit(page)
  }
  const expiredViolations = await scanInColorSchemes(page, testInfo, '/reset/{token} expired', async () => {
    await expect(page.locator('[data-auth-token-state="expired"]')).toBeVisible()
  })
  expect(expiredViolations).toEqual({})
  await shot(page, testInfo, 'reset-token-expired')
})

test('TEST-VS05 the invited person sets the password under the club header in the new look', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vs05-invited')
  try {
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const shortName = `KS Ola ${uniqueSuffix()}`
    expect((await putSettings(request, club.adminToken, { shortName, accentColor: NAVY })).status).toBe(200)
    const ward = await createPerson(request, club.adminToken, {
      firstName: 'Ola',
      lastName: `Nowak${uniqueSuffix()}`,
      birthDate: birthDateTurning(9),
    })
    const guardian = await invitedGuardianOf(request, club, ward, { firstName: 'Anna', lastName: 'Nowak' })
    await page.goto(pathOf(await linkFor(request, club.adminToken, guardian.personId)))
    await expect(page.getByTestId('invitation-page')).toHaveAttribute('data-state', 'valid')
    await page.getByTestId('invitation-page-start').click()
    await page.waitForURL(/\/reset\//)
    const framed = page.getByTestId('invited-password-page')
    await expect(framed).toBeVisible()
    const header = page.locator('header').filter({ has: page.getByTestId('invited-password-club') })

    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, club.adminToken, { accentColor: accent })).status).toBe(200)
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        await page.reload()
        await expect(page.getByTestId('invited-password-form')).toHaveAttribute('data-auth-ready', '1')
        for (const scheme of ['light', 'dark'] as const) {
          await switchColorScheme(page, scheme)
          const label = `${accent} ${locale} ${scheme}`
          await expect(page.getByTestId('invited-password-club')).toHaveText(shortName)
          await expectAccentHeader(header, accent, foreground, label)
          // The initial in place of the logo: the club colour on the header's text colour.
          const initial = await computed(page.getByTestId('public-logo-initial'))
          expect(initial.background, label).toBe(rgbOf(foreground))
          expect(initial.text, label).toBe(rgbOf(accent))
          await expectManrope(framed.getByRole('heading', { level: 1 }), label)
          await expectTallField(page, 'password', label)
          await expectTallField(page, 'confirmPassword', label)
          expect(await heightOf(page.getByTestId('invited-password-save')), label).toBeGreaterThanOrEqual(47.5)
          if (locale === 'pl') await shot(page, testInfo, `invited-${accent.slice(1)}-${scheme}`)
        }
        await switchColorScheme(page, 'light')
        await expectBothWidthsFit(page)
      }
      const violations = await scanInColorSchemes(page, testInfo, `invited ${accent}`, async () => {
        await expect(page.getByTestId('invited-password-form')).toHaveAttribute('data-auth-ready', '1')
      })
      expect(violations).toEqual({})
    }

    // The error state: an empty send lists the problems in the summary and marks the fields.
    await page.getByTestId('invited-password-save').click()
    await expect(page.getByTestId('invited-password-problems')).toBeVisible()
    await expect(page.locator('#password')).toHaveAttribute('aria-invalid', 'true')
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      expect(await scanBlockingViolations(page, testInfo), `invited error ${scheme}`).toEqual([])
      await shot(page, testInfo, `invited-error-${scheme}`)
    }
    await switchColorScheme(page, 'light')
    await expectBothWidthsFit(page)
  } finally {
    await club.cleanup()
  }
})
