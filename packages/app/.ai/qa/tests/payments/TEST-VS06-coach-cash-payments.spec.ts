import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanInColorSchemes,
  switchColorScheme,
} from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import { createFee, generate, periodFromNow } from '../_fixtures/payments'
import { putSettings } from '../_fixtures/publication'
import { computed, contrast, resolvedColour, rgbOf } from '../_fixtures/style-refresh'
import { uiText } from '../_fixtures/ui-text'

// TEST-VS06, slice "cash and coach payments" (new app style spec, phase 3, REQ-VS03, REQ-VS06, REQ-VS09; #2164). The
// integration app runs `VEREINO_STYLE_REFRESH=all`. Coach Marek leads Żaki; Bartek (Żaki) has an overdue and a current
// monthly fee, Anna pays. At 375 px, in `pl` and `en`, light and dark, with no overflow at 320 px:
// - the club header keeps the computed foreground (≥ 4.5:1) for a dark (#0b2a5b) and a light (#ffd400) club colour;
// - Today (coach part): "My groups' payments" shows its three figures in the Shortcuts card, the sentence stays for
//   screen readers;
// - M-18 `/club/coach/payments`: each child and the group card are white 14 px cards, the chosen group chip is
//   `--primary`, the amounts in Manrope, the cash form's confirm button at least 44 px; nothing on the page is yellow
//   (others' payments are neutral, DD-VS05);
// - M-15 `/club/cash` (the administrator, who holds `payments.cash.record`): the payers are option cards of at least
//   44 px, the chosen payer a card with the `--primary` border, and the saved cash a white card with the success band
//   and no action in it (no undo, LQ-12).
// The loading (held read), empty and error (500) states of both pages render; axe passes in both themes.
test.describe.configure({ timeout: 900_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'
const LOCALES = ['pl', 'en'] as const
type Locale = (typeof LOCALES)[number]

/** True when the element's border colour is the CSS value resolved in the element's own scope (e.g. `var(--primary)`). */
async function borderIs(target: Locator, value: string): Promise<boolean> {
  return target.evaluate((element, css) => {
    const probe = document.createElement('span')
    probe.style.borderColor = css
    probe.style.borderStyle = 'solid'
    element.append(probe)
    const expected = getComputedStyle(probe).borderTopColor
    probe.remove()
    return getComputedStyle(element).borderTopColor === expected
  }, value)
}

/** No element of `main` has the decision yellow (`--awaiting-bg`) as its background. */
async function expectNoYellow(page: Page, label: string): Promise<void> {
  const awaiting = await resolvedColour(page, 'var(--awaiting-bg)')
  const strays = await page.evaluate((yellow) => {
    const probe = document.createElement('div')
    document.body.append(probe)
    const toRgb = (css: string) => {
      probe.style.backgroundColor = css
      return getComputedStyle(probe).backgroundColor
    }
    const target = toRgb(yellow)
    const found = [...document.querySelectorAll('main *')]
      .filter((element) => toRgb(getComputedStyle(element).backgroundColor) === target)
      .map((element) => element.outerHTML.slice(0, 120))
    probe.remove()
    return found
  }, awaiting)
  expect(strays, label).toEqual([])
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('TEST-VS06 coach Today payments, coach payments and cash in the new look', async ({
  page,
  browser,
  request,
}, testInfo) => {
  test.setTimeout(900_000)
  const club = await createClub(request, 'test-vs06c')
  try {
    const admin = club.adminToken
    // The administrator's API token; replaced when the administrator signs into the browser, which ends the old one.
    let settingsToken = admin
    const openIn = async (target: Page, locale: Locale, path: string) => {
      expect((await updateClubSettings(request, settingsToken, { defaultLocale: locale })).status).toBe(200)
      await target.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
      await target.goto(path)
      await expect(target.locator('html')).toHaveAttribute('lang', locale)
    }
    const since = calendarDate(-120)
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const anna = await createPerson(request, admin, {
      firstName: 'Anna',
      lastName: 'Płatnik',
      birthDate: birthDateTurning(38),
      email: uniqueAddress('anna-vs06'),
    })
    const bartek = await createPerson(request, admin, {
      firstName: 'Bartek',
      lastName: 'Płatnik',
      birthDate: birthDateTurning(9),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: anna,
      wardPersonId: bartek,
      relation: 'parent',
      isPrimaryPayer: true,
      validFrom: since,
    })
    await addMembership(request, admin, { groupId: zaki, personId: bartek, role: 'participant', validFrom: since })
    await createFee(request, admin, {
      name: 'Składka Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 28,
      validFrom: since,
    })
    for (const period of [periodFromNow(-1), periodFromNow(0)]) {
      expect((await generate(request, admin, period)).status).toBe(200)
    }
    const coach = await signedInStaff(request, club, { firstName: 'Marek', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, { groupId: zaki, personId: coach.personId, role: 'coach', validFrom: since })

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, coach.userId, coach.email)
    const coachPage = `/club/coach/payments?group=${zaki}`

    // The club header on M-18 for a dark and a light club colour, in both themes.
    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, settingsToken, { accentColor: accent })).status).toBe(200)
      await page.goto(coachPage)
      await expect(page.getByTestId('coach-child').first()).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        const colours = await computed(page.getByTestId('club-header-bar'))
        expect(colours.background, `${accent} ${scheme}`).toBe(rgbOf(accent))
        expect(colours.text, `${accent} ${scheme}`).toBe(rgbOf(foreground))
        expect(contrast(colours.background, colours.text)).toBeGreaterThanOrEqual(4.5)
        await shot(page, testInfo, `coach-payments-${accent.slice(1)}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
    }

    const violations: Record<string, unknown> = {}
    for (const locale of LOCALES) {
      // Today, coach part: the "My groups' payments" row with its three figures.
      await openIn(page, locale, '/club')
      const tile = page.getByTestId('club-tile-coach-payments')
      await expect(tile).toBeVisible()
      await expect(tile).toHaveAttribute('href', `/club/coach/payments?group=${zaki}&due=1`)
      const figures = tile.getByTestId('club-tile-coach-payments-figures')
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        await expect(figures, `${locale} ${scheme}`).toBeVisible()
        await expect(figures.locator(':scope > span')).toHaveCount(3)
        await expect(figures).toContainText(uiText('payments.coach.tile.people'))
        await expect(figures).toContainText(uiText('payments.coach.cash.title'))
        expect((await computed(figures.locator(':scope > span > span').first())).fontFamily.toLowerCase()).toContain(
          'manrope',
        )
        // The sentence stays in the row for screen readers.
        await expect(tile.getByTestId('club-tile-coach-payments-state')).toContainText(/\d/)
        expect((await tile.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
        await shot(page, testInfo, `today-coach-${locale}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      if (locale === 'pl') {
        Object.assign(
          violations,
          await scanInColorSchemes(page, testInfo, `/club coach ${locale}`, async () => {
            await expect(page.getByTestId('club-tile-coach-payments')).toBeVisible()
          }),
        )
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      }

      // M-18: white cards, the chosen chip in `--primary`, amounts in Manrope, nothing yellow.
      await openIn(page, locale, coachPage)
      const child = page.getByTestId('coach-child').first()
      await expect(child).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        const label = `M-18 ${locale} ${scheme}`
        const card = await computed(child)
        expect(card.radius, label).toBe('14px')
        expect(card.background, label).toBe(await resolvedColour(page, 'var(--card)'))
        expect((await computed(page.getByTestId('coach-group-card'))).radius, label).toBe('14px')
        expect((await computed(page.getByTestId('coach-cash'))).radius, label).toBe('14px')
        const chip = page.locator('[data-testid="coach-group-chip"][aria-pressed="true"]')
        expect((await computed(chip)).background, label).toBe(await resolvedColour(page, 'var(--primary)'))
        expect((await chip.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
        expect((await computed(page.getByTestId('coach-group-total'))).fontFamily.toLowerCase(), label).toContain(
          'manrope',
        )
        await expectNoYellow(page, label)
        await shot(page, testInfo, `coach-payments-${locale}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
      await child.getByTestId('coach-accept-cash').click()
      const form = page.getByTestId('coach-cash-form')
      await expect(form).toBeVisible()
      expect((await computed(form)).radius).toBe('14px')
      const confirm = form.getByTestId('coach-cash-confirm')
      expect((await confirm.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await form.getByTestId('coach-cash-amount').fill('5')
      await confirm.click()
      await expect(page.getByTestId('coach-cash-recorded')).not.toHaveText('')
      await expect(page.getByTestId('coach-cash-form')).toHaveCount(0)
      if (locale === 'pl') {
        Object.assign(
          violations,
          await scanInColorSchemes(page, testInfo, `${coachPage} ${locale}`, async () => {
            await expect(page.getByTestId('coach-child').first()).toBeVisible()
          }),
        )
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      }
    }

    // Loading, empty and error states of M-18's read.
    const groupCharges = (url: URL) => url.pathname === '/api/payments/group-charges'
    await page.setViewportSize({ width: 375, height: 812 })
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(groupCharges, async (route) => {
      await held
      // The page may have moved on (or the route been removed) by the time the read is released.
      await route.continue().catch(() => undefined)
    })
    await page.goto(coachPage)
    await expect(page.locator('main [data-skeleton]').first()).toBeVisible()
    await shot(page, testInfo, 'coach-payments-loading')
    release()
    await page.unroute(groupCharges)

    await page.route(groupCharges, (route) =>
      route.fulfill({
        status: 200,
        json: {
          today: calendarDate(),
          coachFeeAccess: 'collect',
          groups: [],
          groupId: null,
          group: null,
          children: [],
          campaigns: [],
          cash: { items: [], total: 0, paymentCount: 0 },
        },
      }),
    )
    await page.goto(coachPage)
    const noGroups = page.getByTestId('coach-no-groups')
    await expect(noGroups).toBeVisible()
    expect((await computed(noGroups)).radius).toBe('14px')
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, `${coachPage} empty`, async () => {
        await expect(noGroups).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.unroute(groupCharges)

    await page.route(groupCharges, (route) => route.fulfill({ status: 500, json: { error: 'boom' } }))
    await page.goto(coachPage)
    await expect(page.getByText(uiText('payments.coach.errors.load')).first()).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('button', { name: uiText('payments.club.retry') }).first()).toBeVisible()
    await shot(page, testInfo, 'coach-payments-error')
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.unroute(groupCharges)

    // M-15 for the administrator: payer option cards, the chosen payer's card, the saved cash's card without undo.
    const adminContext = await browser.newContext({ viewport: { width: 375, height: 812 } })
    try {
      const adminPage = await adminContext.newPage()
      adminPage.setDefaultTimeout(30_000)
      await prepareForAccessibilityScan(adminPage)
      const adminPassword = await signInBrowser(adminPage, request, club, club.adminUserId, club.tenant.email)
      settingsToken = await getAuthToken(request, club.tenant.email, adminPassword)
      for (const locale of LOCALES) {
        await openIn(adminPage, locale, '/club/cash')
        await adminPage.getByTestId('cash-payer-search').fill('Płatnik')
        const option = adminPage.getByTestId('cash-payer-option').first()
        await expect(option).toBeVisible()
        expect((await computed(option)).radius, locale).toBe('14px')
        expect((await option.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
        expect(await option.evaluate((element) => getComputedStyle(element).borderTopWidth)).toBe('2px')
        await option.click()
        const chosen = adminPage.getByTestId('cash-payer-card')
        await expect(chosen).toBeVisible()
        await adminPage.getByTestId('cash-amount').fill('10')
        for (const scheme of ['light', 'dark'] as const) {
          await switchColorScheme(adminPage, scheme)
          expect(await borderIs(chosen, 'var(--primary)'), `${locale} ${scheme}`).toBe(true)
          expect((await computed(chosen)).radius).toBe('14px')
          await shot(adminPage, testInfo, `cash-form-${locale}-${scheme}`)
        }
        await switchColorScheme(adminPage, 'light')
        await expectNoPageOverflow(adminPage)
        await adminPage.setViewportSize({ width: 375, height: 812 })
        await adminPage.getByTestId('cash-confirm').click()
        const saved = adminPage.getByTestId('cash-saved')
        await expect(saved).toBeVisible()
        await expect(saved).toHaveAttribute('data-decision', 'success')
        await expect(saved.getByTestId('cash-saved-outcome')).toHaveText(
          uiText('payments.cash.doneBand', { exact: true }),
        )
        // No action in the confirmation: there is no undo (LQ-12).
        await expect(saved.getByRole('button')).toHaveCount(0)
        await expect(saved.getByRole('link')).toHaveCount(0)
        for (const scheme of ['light', 'dark'] as const) {
          await switchColorScheme(adminPage, scheme)
          expect((await computed(saved)).background, `${locale} ${scheme}`).toBe(
            await resolvedColour(adminPage, 'var(--card)'),
          )
          await expectNoYellow(adminPage, `cash ${locale} ${scheme}`)
          await shot(adminPage, testInfo, `cash-saved-${locale}-${scheme}`)
        }
        await switchColorScheme(adminPage, 'light')
        await expect(adminPage.getByTestId('cash-today-item').first()).toBeVisible()
        await expectNoPageOverflow(adminPage)
        await adminPage.setViewportSize({ width: 375, height: 812 })
        if (locale === 'pl') {
          Object.assign(
            violations,
            await scanInColorSchemes(adminPage, testInfo, `/club/cash ${locale}`, async () => {
              await expect(adminPage.getByTestId('cash-payer-search')).toBeVisible()
            }),
          )
          await adminPage.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
        }
      }

      // Loading, empty and error states of M-15's payer read.
      const payers = (url: URL) => url.pathname === '/api/payments/cash/payers'
      let releasePayers = (): void => undefined
      const heldPayers = new Promise<void>((resolve) => {
        releasePayers = resolve
      })
      await adminPage.route(payers, async (route) => {
        await heldPayers
        // The page may have moved on (or the route been removed) by the time the read is released.
        await route.continue().catch(() => undefined)
      })
      await adminPage.goto('/club/cash')
      await expect(
        adminPage.getByTestId('cash-payer-step').getByText(uiText('payments.cash.loading', { exact: true })),
      ).toBeVisible()
      releasePayers()
      await adminPage.unroute(payers)

      await adminPage.route(payers, (route) => route.fulfill({ status: 200, json: { items: [], total: 0 } }))
      await adminPage.goto('/club/cash')
      const empty = adminPage.getByTestId('cash-payers-empty')
      await expect(empty).toBeVisible()
      Object.assign(
        violations,
        await scanInColorSchemes(adminPage, testInfo, '/club/cash empty', async () => {
          await expect(empty).toBeVisible()
        }),
      )
      await adminPage.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await expectNoPageOverflow(adminPage)
      await adminPage.setViewportSize({ width: 375, height: 812 })
      await adminPage.unroute(payers)

      await adminPage.route(payers, (route) => route.fulfill({ status: 500, json: { error: 'boom' } }))
      await adminPage.goto('/club/cash')
      await expect(adminPage.getByTestId('cash-payer-step').getByRole('alert')).toBeVisible({ timeout: 60_000 })
      await shot(adminPage, testInfo, 'cash-error')
      await expectNoPageOverflow(adminPage)
      await adminPage.unroute(payers)
    } finally {
      await adminContext.close()
    }

    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
