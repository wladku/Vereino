import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import {
  ORLIK_HOURS,
  listZoneRules,
  postClosure,
  postRate,
  postZoneRule,
  setOpeningHours,
} from '../_fixtures/facilities'
import { uiText } from '../_fixtures/ui-text'
import { signInBrowserContext } from '../_fixtures/auth'

// Issue #121 (E08-S01; README B-23, B-26): the facility pages of the club administrator. Every page has no critical
// or serious axe violation outside the platform baseline and reflows at 320 px; in the facility calendar the
// administrator sets Mon–Fri 16:00–22:00 through "Set booking availability", a 60-minute window is refused at the
// day, and "Remove" clears Friday from the weekly table. The calendar also renders in Polish.
test.describe.configure({ timeout: 300_000 })

test('E08-S01 facility pages: accessibility, reflow, booking availability dialog and the weekly table', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'e08-s01-pages')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const pitch = await create(request, admin, 'places', { name: 'Boisko piłkarskie', kind: 'pitch' })
    await setOpeningHours(request, admin, pitch, ORLIK_HOURS)
    const zone = await postZoneRule(request, admin, {
      placeId: pitch,
      weekdays: [1, 2, 3, 4, 5],
      timeFrom: '08:00',
      timeTo: '22:00',
      zone: 'public_free',
      priority: 1,
      validFrom: today,
    })
    expect(zone.status, JSON.stringify(zone.body)).toBe(201)
    const closureStartsAt = new Date(Date.now() + 30 * 86_400_000)
    const closure = await postClosure(request, admin, {
      placeId: pitch,
      startsAt: closureStartsAt.toISOString(),
      endsAt: new Date(Date.now() + 31 * 86_400_000).toISOString(),
      reason: 'snow',
    })
    expect(closure.status, JSON.stringify(closure.body)).toBe(201)
    const rate = await postRate(request, admin, {
      placeId: pitch,
      renterCategory: 'municipal_club',
      pricePer90: 15000,
      validFrom: today,
    })
    expect(rate.status, JSON.stringify(rate.body)).toBe(201)

    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await prepareForAccessibilityScan(page)

    const pages = [
      '/backend/facilities/calendar',
      '/backend/facilities/zones',
      '/backend/facilities/zones/create',
      `/backend/facilities/zones/${String(zone.body?.id)}/edit`,
      '/backend/facilities/closures',
      '/backend/facilities/closures/create',
      `/backend/facilities/closures/${String(closure.body?.id)}/edit`,
      '/backend/facilities/rates',
      '/backend/facilities/rates/create',
      `/backend/facilities/rates/${String(rate.body?.id)}/edit`,
    ]
    const viewport = page.viewportSize() ?? { width: 1280, height: 720 }
    const violationsByPage: Record<string, unknown> = {}
    for (const path of pages) {
      await page.setViewportSize(viewport)
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(page.getByText(uiText('auth.accessDenied.title'))).toHaveCount(0)
      const violations = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
      if (violations.length > 0) violationsByPage[path] = violations
      await expectNoPageOverflow(page)
    }
    expect(violationsByPage).toEqual({})

    // #1532: the validity of zone rules and rates and the period of a closure read in the reader's language (and the
    // club zone for a closure), never ISO, in English and Polish.
    const dayIn = (locale: string, at: Date, withYear: boolean) =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(withYear ? { year: 'numeric' } : {}),
        timeZone: 'Europe/Warsaw',
      }).format(at)
    const todayAt = new Date(`${today}T12:00:00Z`)
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      for (const [path, day] of [
        ['/backend/facilities/zones', dayIn(locale, todayAt, true)],
        ['/backend/facilities/rates', dayIn(locale, todayAt, true)],
        ['/backend/facilities/closures', dayIn(locale, closureStartsAt, false)],
      ] as const) {
        await page.goto(path)
        const table = page.getByRole('table').first()
        await expect(table, path).toContainText(day)
        await expect(table, path).not.toContainText(/\d{4}-\d{2}-\d{2}/)
      }
    }
    await page.context().addCookies([{ name: 'locale', value: 'en', url: new URL(page.url()).origin }])

    // Set booking availability: Mon–Fri 16:00–22:00 for the pitch.
    await page.setViewportSize(viewport)
    await page.goto('/backend/facilities/calendar')
    await page.getByTestId('facilities-availability-open').click()
    const dialog = page.getByTestId('facilities-availability-dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByTestId('facilities-availability-workdays').click()
    await dialog.getByTestId('facilities-availability-all-from').fill('16:00')
    await dialog.getByTestId('facilities-availability-all-to').fill('22:00')
    await dialog.getByTestId('facilities-availability-save').click()
    await expect(page.getByTestId('facilities-availability-result')).toBeVisible()
    await expect(dialog).toBeHidden()
    for (const day of [1, 2, 3, 4, 5]) {
      await expect(page.getByTestId(`facilities-weekly-day-${String(day)}`)).toContainText('16:00')
    }
    await expect(page.getByTestId('facilities-weekly-day-6')).not.toContainText('16:00')

    // A 60-minute window is refused before anything is saved.
    const rulesBefore = (await listZoneRules(request, admin)).length
    await page.getByTestId('facilities-availability-open').click()
    await dialog.getByTestId('facilities-availability-workdays').click()
    await dialog.getByTestId('facilities-availability-all-from').fill('15:00')
    await dialog.getByTestId('facilities-availability-all-to').fill('16:00')
    await dialog.getByTestId('facilities-availability-save').click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('alert').first()).toContainText(/90/)
    expect((await listZoneRules(request, admin)).length).toBe(rulesBefore)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()

    // "Remove" clears Friday after a confirmation.
    await page.getByTestId('facilities-availability-remove-5').click()
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await confirm.getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByTestId('facilities-weekly-day-5')).not.toContainText('16:00')
    await expect(page.getByTestId('facilities-weekly-day-4')).toContainText('16:00')

    // The calendar at 375 px and in Polish.
    await page.setViewportSize({ width: 375, height: 800 })
    await page.context().addCookies([{ name: 'locale', value: 'pl', url: new URL(page.url()).origin }])
    await page.goto('/backend/facilities/calendar')
    // The place has bookable windows now, so the availability card opens folded.
    await expect(page.getByTestId('facilities-availability-card')).toBeVisible()
    await expect(page.getByTestId('facilities-availability-card')).not.toHaveAttribute('open', '')
    await expect(page.getByTestId('facilities-availability-open')).not.toHaveText(/Set booking availability/)
    await expectNoPageOverflow(page)
    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})

// Issue #908: the calendar without `range` opens on Week at 1280 px and switches to Day only when the media query's
// `change` event re-renders it after the resize. Between 00:00 and 01:00 club time that re-render came after the
// reflow check had measured, so the Week grid still widened the page by 427 px. The browser clock is pinned to
// 00:30 club time on today's date, so this case runs every time, not only in that hour.
test('E08-S01 calendar reflow right after the resize from Week to Day at 00:30 club time (#908)', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'e08-s01-reflow')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const pitch = await create(request, admin, 'places', { name: 'Boisko piłkarskie', kind: 'pitch' })
    await setOpeningHours(request, admin, pitch, ORLIK_HOURS)
    const zone = await postZoneRule(request, admin, {
      placeId: pitch,
      weekdays: [1, 2, 3, 4, 5],
      timeFrom: '08:00',
      timeTo: '22:00',
      zone: 'public_free',
      priority: 1,
      validFrom: today,
    })
    expect(zone.status, JSON.stringify(zone.body)).toBe(201)

    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    await page.clock.setFixedTime(warsawHalfPastMidnight(today))
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/backend/facilities/calendar')
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('facilities-week-axes')).toBeVisible()
    await expectNoPageOverflow(page)
    await expect(page.getByTestId('facilities-week-axes')).toHaveCount(0)
    await expect(page.getByTestId('facilities-day-axis')).toHaveCount(1)
  } finally {
    await club.cleanup()
  }
})

// 00:30 in Europe/Warsaw on `date`, in winter (+01:00) or summer time (+02:00).
function warsawHalfPastMidnight(date: string): Date {
  const winter = new Date(`${date}T00:30:00+01:00`)
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(winter)
  return hour === '00' ? winter : new Date(`${date}T00:30:00+02:00`)
}
