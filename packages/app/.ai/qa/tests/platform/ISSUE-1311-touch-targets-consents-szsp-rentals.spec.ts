import { expect, test, type APIRequestContext, type Locator, type Page, type TestInfo } from '@playwright/test'
import { addDays, createActivity, zoneInstant } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { getAuthToken } from '../_fixtures/auth'
import { switchColorScheme } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { rentalPitch, runRequestProbe } from '../_fixtures/facilities'
import { signedInStaff } from '../_fixtures/groups'
import { getMe, putMe } from '../_fixtures/members'
import { openEventWithSignup } from '../_fixtures/open-events'
import { certifyClub, mondayOf } from '../_fixtures/szsp'
import { undersizedTargets } from '../_fixtures/touch-targets'

// #1311 (R05.1, E20-S12 #491): the phone screens merged after #1268 and #1210 have 44 × 44 px touch targets at 375 px,
// in Polish and English — the consents of the open event sign-up form (step 2), the erasure tick of "Delete account",
// the SZSP marks of the coach's "Do SZSP" list and the attendant's rental actions and save button. A tap on the empty
// end of a consent's or a mark's row toggles it.
test.describe.configure({ timeout: 480_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

/**
 * Out of this test's scope (as in ISSUE-1268): text inputs, whose 44 px wrapper is the visual box, and the public and
 * member headers, which ISSUE-1210 and E20-S12 measure; the sign-up honeypot is hidden.
 */
const NOT_OWNED = [
  'input:is([type="text"], [type="email"], [type="tel"], [type="password"], [type="date"], [type="number"], :not([type]))',
  'header :is(a, button, [role="combobox"])',
].join(', ')

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const LOCALES = ['pl', 'en'] as const
type Locale = (typeof LOCALES)[number]

async function setCookieLocale(page: Page, locale: Locale): Promise<void> {
  await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
}

/** The member pages follow the person's preferred language as well as the cookie (as in E20-S12). */
async function setMemberLocale(page: Page, request: APIRequestContext, token: string, locale: Locale): Promise<void> {
  const me = await getMe(request, token)
  const saved = await putMe(request, token, { preferredLocale: locale }, me.body?.person.updatedAt)
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
  await setCookieLocale(page, locale)
}

/** The targets under 44 px of the page, recorded under `label`. */
async function measure(page: Page, undersized: Record<string, string[]>, label: string): Promise<void> {
  const found = await undersizedTargets(page, undefined, NOT_OWNED)
  if (found.length > 0) undersized[label] = found
}

/** Light and dark full-page screenshots in Polish: the PR's evidence that only the hit areas changed. */
async function shoot(page: Page, testInfo: TestInfo, name: string, locale: Locale): Promise<void> {
  if (locale !== 'pl') return
  for (const scheme of ['light', 'dark'] as const) {
    await switchColorScheme(page, scheme)
    await page.screenshot({ path: testInfo.outputPath(`${name}-${scheme}.png`), fullPage: true })
  }
  await switchColorScheme(page, 'light')
}

/** Taps the far end of `label` (beside its text) and asserts its row is at least 44 px high. */
async function tapRowEnd(label: Locator): Promise<void> {
  const box = await label.boundingBox()
  expect(box).not.toBeNull()
  expect(box?.height).toBeGreaterThanOrEqual(43.5)
  await label.click({ position: { x: (box?.width ?? 0) - 4, y: (box?.height ?? 0) - 4 } })
}

async function phone(page: Page): Promise<void> {
  page.setDefaultTimeout(30_000)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
}

test('ISSUE-1311 open event sign-up consents have 44 × 44 px touch targets', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'issue-1311-signup')
  try {
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'r1311',
      categories: [
        {
          name: 'Trening otwarty 2014–2016',
          kind: 'individual',
          birthYearFrom: 2014,
          birthYearTo: 2016,
          feeStandard: 3000,
        },
      ],
    })
    const category = event.categories[0].id
    await phone(page)
    const undersized: Record<string, string[]> = {}
    for (const locale of LOCALES) {
      await setCookieLocale(page, locale)
      await page.goto(`/p/${event.clubSlug}/events/${event.eventSlug}/signup`)
      await expect(page.getByTestId('open-event-signup-form')).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await page.locator(`[data-testid="open-event-signup-category"][data-category-id="${category}"]`).click()
      await page.getByTestId('open-event-signup-next').click()
      await expect(page.getByTestId('open-event-signup-guardianStatement')).toBeVisible()
      await measure(page, undersized, `sign-up step 2 ${locale}`)
      await shoot(page, testInfo, 'open-event-signup-step-2', locale)
      for (const field of ['guardianStatement', 'rulesAccepted', 'privacyAcknowledged'] as const) {
        const checkbox = page.getByTestId(`open-event-signup-${field}`)
        await expect(checkbox).not.toBeChecked()
        await tapRowEnd(page.locator(`label[for="open-event-signup-${field}"]`))
        await expect(checkbox).toBeChecked()
      }
    }
    expect(undersized).toEqual({})
  } finally {
    await club.cleanup()
  }
})

test('ISSUE-1311 the erasure tick of Delete account has a 44 × 44 px touch target', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1311-delete')
  try {
    const family = await familyFor(request, club)
    await phone(page)
    const password = await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    const token = await getAuthToken(request, family.guardian.email, password)
    const undersized: Record<string, string[]> = {}
    for (const locale of LOCALES) {
      await setMemberLocale(page, request, token, locale)
      await page.goto('/club/profile/delete-account')
      await expect(page.getByTestId('club-delete-account-form')).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await measure(page, undersized, `/club/profile/delete-account ${locale}`)
      await shoot(page, testInfo, 'delete-account', locale)
      const erasure = page.locator('#club-delete-account-erasure')
      await expect(erasure).toHaveAttribute('aria-checked', 'false')
      await tapRowEnd(page.locator('label[for="club-delete-account-erasure"]'))
      await expect(erasure).toHaveAttribute('aria-checked', 'true')
    }
    expect(undersized).toEqual({})
  } finally {
    await club.cleanup()
  }
})

test('ISSUE-1311 the SZSP marks of the coach have 44 × 44 px touch targets', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'issue-1311-szsp')
  try {
    const family = await familyFor(request, club)
    await certifyClub(request, club, 'gold', [family.academy])
    const nextWeek = addDays(mondayOf(calendarDate()), 7)
    await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening 1311',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(nextWeek, 1),
      startTime: '17:00',
      endTime: '18:30',
    })
    const query = new URLSearchParams({ groupId: family.zaki, from: nextWeek, to: addDays(nextWeek, 6) })
    await phone(page)
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const token = await getAuthToken(request, family.coach.email, password)
    const undersized: Record<string, string[]> = {}
    for (const locale of LOCALES) {
      await setMemberLocale(page, request, token, locale)
      await page.goto(`/club/reports/pzpn?${query.toString()}`)
      const card = page.getByTestId('club-szsp-card')
      await expect(card).toHaveCount(1)
      await expect(card.getByTestId('club-szsp-copied')).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await measure(page, undersized, `/club/reports/pzpn ${locale}`)
      await shoot(page, testInfo, 'szsp-list', locale)
      // A tap beside a mark's text ticks it, and again unticks it (the tick waits for the server's answer).
      for (const mark of ['planned', 'copied'] as const) {
        const tick = card.getByTestId(`club-szsp-${mark}`)
        const id = await tick.getAttribute('id')
        const label = card.locator(`label[for="${String(id)}"]`)
        await expect(tick).not.toBeChecked()
        await tapRowEnd(label)
        await expect(tick).toBeChecked()
        await tapRowEnd(label)
        await expect(tick).not.toBeChecked()
      }
    }
    expect(undersized).toEqual({})
  } finally {
    await club.cleanup()
  }
})

test('ISSUE-1311 the attendant rental page has 44 × 44 px actions', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'issue-1311-rental')
  try {
    const setup = await rentalPitch(request, club)
    const day = addDays(calendarDate(), 3)
    const rental = String(
      runRequestProbe(club, {
        op: 'rental',
        placeId: setup.pitch,
        startsAt: zoneInstant(day, '12:00'),
        endsAt: zoneInstant(day, '13:30'),
        renterId: setup.neighbours,
        renterDisplayName: 'KS Sąsiedzi',
        contactName: 'Jan Kontakt',
        contactPhone: '600 000 001',
      }).id,
    )
    const attendant = await signedInStaff(request, club, {
      firstName: 'Adam',
      lastName: 'Gospodarz',
      role: 'facility_operator',
      placeId: setup.pitch,
    })
    await phone(page)
    const password = await signInBrowser(page, request, club, attendant.userId, attendant.email)
    const token = await getAuthToken(request, attendant.email, password)
    const undersized: Record<string, string[]> = {}
    for (const locale of LOCALES) {
      await setMemberLocale(page, request, token, locale)
      await page.goto(`/club/facility/rentals/${rental}`)
      const record = page.getByTestId('facilities-rental-record')
      await expect(record).toBeVisible()
      for (const action of ['confirm', 'cancel', 'move', 'noShow']) {
        await expect(record.getByTestId(`facilities-rental-record-${action}`)).toBeVisible()
      }
      await page.waitForLoadState('networkidle')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await measure(page, undersized, `/club/facility/rentals/[id] ${locale}`)
      await shoot(page, testInfo, 'attendant-rental', locale)
    }
    expect(undersized).toEqual({})
  } finally {
    await club.cleanup()
  }
})
