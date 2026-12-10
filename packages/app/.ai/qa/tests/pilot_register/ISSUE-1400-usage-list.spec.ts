import { expect, test, type Page } from '@playwright/test'
import { calendarDate, uniqueSuffix } from '../_fixtures/club'
import { signInThroughForm } from '../_fixtures/members'
import { OPERATOR_EMAIL, operatorSession } from '../_fixtures/pilot-register'
import {
  insertOperatorRow,
  insertUsageRows,
  removeOperatorRows,
  usageList,
  type OperatorRow,
} from '../_fixtures/pilot-usage'
import { uiText } from '../_fixtures/ui-text'

// TEST-US04, list part (operator usage statistics spec REQ-US03, REQ-US06, REQ-US12, US-AC-03, US-AC-06, US-AC-12;
// #1400): three counted clubs (pilot, paid, deciding) with stored usage rows, a staging pilot and an unmarked not
// counted club, all register rows of the operator scope. The list shows each watched club's group, last staff sign-in,
// accounts signed in during the last 7 days with the trend and sessions held / with attendance during the last 7 days
// as the pure functions compute them ("—" without rows); the staging pilot is in its own group; the unmarked club is
// only in the "Not counted" view; filter by group, search and sort work. The page renders at 1440 and 375 px, in pl
// and en, light and dark, without a refused request.
test.describe.configure({ timeout: 600_000 })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('ISSUE-1400 the operator reads the usage list with groups, trends and the not counted view', async ({
  request,
  page,
}, testInfo) => {
  const { init, token: operator, password } = await operatorSession(request)
  const suffix = uniqueSuffix()
  const rows: OperatorRow[] = []
  const row = async (label: string, counted: boolean, status: string, stagingPilot = false) => {
    const made = await insertOperatorRow(init, {
      name: `${label} ${suffix}`,
      slug: `${label.toLowerCase()}-${suffix}`,
      counted,
      status,
      stagingPilot,
    })
    rows.push(made)
    return made
  }
  try {
    const orlik = await row('Orlik', true, 'pilot')
    const delfin = await row('Delfin', true, 'paid')
    const gryf = await row('Gryf', true, 'deciding')
    const opatkowianka = await row('Opatkowianka', false, 'pilot', true)
    const victoria = await row('Victoria', false, 'pilot')
    const day = (offset: number) => calendarDate(-1 - offset)
    await insertUsageRows(init, orlik.id, [
      { day: day(0), metric: 'signins_7d.any', value: 23 },
      { day: day(7), metric: 'signins_7d.any', value: 20 },
      { day: day(0), metric: 'staff_days_since_signin', value: 1 },
      { day: day(0), metric: 'sessions.held', value: 4 },
      { day: day(3), metric: 'sessions.held', value: 5 },
      { day: day(3), metric: 'sessions.attendance_recorded', value: 4 },
      { day: day(10), metric: 'sessions.held', value: 9 },
    ])
    await insertUsageRows(init, delfin.id, [
      { day: day(0), metric: 'signins_7d.any', value: 4 },
      { day: day(7), metric: 'signins_7d.any', value: 10 },
      { day: day(0), metric: 'staff_days_since_signin', value: 15 },
      { day: day(1), metric: 'sessions.held', value: 3 },
      { day: day(1), metric: 'sessions.attendance_recorded', value: 0 },
    ])
    await insertUsageRows(init, opatkowianka.id, [
      { day: day(0), metric: 'signins_7d.any', value: 31 },
      { day: day(7), metric: 'signins_7d.any', value: 30 },
      { day: day(0), metric: 'staff_days_since_signin', value: 2 },
      { day: day(0), metric: 'sessions.held', value: 12 },
      { day: day(0), metric: 'sessions.attendance_recorded', value: 11 },
    ])
    await insertUsageRows(init, victoria.id, [{ day: day(0), metric: 'signins_7d.any', value: 2 }])

    // --- The API ---
    const q = `&q=${suffix}`
    const watched = await usageList(request, operator, `?pageSize=100${q}`)
    expect(watched.items.map((item) => item.clubName)).toEqual([
      delfin.clubName,
      gryf.clubName,
      opatkowianka.clubName,
      orlik.clubName,
    ])
    const byName = new Map(watched.items.map((item) => [item.clubName, item]))
    expect(byName.get(orlik.clubName)).toMatchObject({
      group: 'pilot',
      active7d: 23,
      active7dTrend: { direction: 'up', percent: 15 },
      sessionsHeld7d: 9,
      sessionsAttendance7d: 4,
      lastStaffSignInDay: day(1),
      latestDay: day(0),
    })
    expect(byName.get(delfin.clubName)).toMatchObject({
      group: 'paid',
      active7d: 4,
      active7dTrend: { direction: 'down', percent: -60 },
      sessionsHeld7d: 3,
      sessionsAttendance7d: 0,
      lastStaffSignInDay: day(15),
    })
    expect(byName.get(gryf.clubName)).toMatchObject({
      group: 'deciding',
      active7d: null,
      active7dTrend: null,
      sessionsHeld7d: null,
      lastStaffSignInDay: null,
      latestDay: null,
    })
    expect(byName.get(opatkowianka.clubName)).toMatchObject({
      group: 'staging_pilot',
      stagingPilot: true,
      counted: false,
      active7d: 31,
      active7dTrend: { direction: 'flat', percent: 3 },
    })
    expect(watched.dataUpTo).toBe(day(0))
    expect((await usageList(request, operator, `?group=staging_pilot${q}`)).items.map((i) => i.pilotId)).toEqual([
      opatkowianka.id,
    ])
    expect((await usageList(request, operator, `?group=paid${q}`)).items.map((i) => i.pilotId)).toEqual([delfin.id])
    expect((await usageList(request, operator, `?q=orlik-${suffix}`)).items.map((i) => i.pilotId)).toEqual([orlik.id])
    expect((await usageList(request, operator, `?sort=trend${q}`)).items.map((i) => i.clubName).slice(0, 3)).toEqual([
      delfin.clubName,
      opatkowianka.clubName,
      orlik.clubName,
    ])
    const notCounted = await usageList(request, operator, `?counted=not_counted${q}`)
    expect(notCounted.items.map((item) => item.pilotId)).toEqual([victoria.id])
    expect(notCounted.items[0].group).toBeNull()

    // --- The page ---
    const refused: string[] = []
    page.on('response', (response) => {
      const handled = response.request().headers()['x-om-forbidden-redirect'] === '0'
      if (response.status() === 403 && !handled) {
        refused.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
      }
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await signInThroughForm(page, OPERATOR_EMAIL, password)
    await page.goto('/backend/operator/usage')
    const search = page.getByPlaceholder(uiText('pilot_register.search'))
    await expect(search).toBeVisible()
    await search.fill(suffix)
    const orlikRow = page.getByRole('row').filter({ hasText: orlik.clubName })
    await expect(orlikRow).toBeVisible()
    await expect(orlikRow.getByTestId('usage-active7d')).toContainText('23')
    await expect(orlikRow.getByTestId('usage-trend-up')).toBeVisible()
    const stagingRow = page.getByRole('row').filter({ hasText: opatkowianka.clubName })
    await expect(stagingRow.getByTestId('usage-group-staging_pilot')).toContainText(
      uiText('pilot_register.stagingPilot.badge'),
    )
    await expect(page.getByRole('row').filter({ hasText: victoria.clubName })).toHaveCount(0)
    await expect(page.getByTestId('usage-data-up-to')).toBeVisible()
    await page.getByTestId('usage-view-not_counted').click()
    await expect(page.getByTestId('usage-view-not_counted')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('row').filter({ hasText: victoria.clubName })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: orlik.clubName })).toHaveCount(0)
    await page.getByTestId('usage-view-watched').click()
    await expect(page.getByRole('row').filter({ hasText: orlik.clubName })).toBeVisible()

    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          await page.goto('/backend/operator/usage')
          await page.getByPlaceholder(uiText('pilot_register.search')).fill(suffix)
          const listRow = page.getByRole('row').filter({ hasText: orlik.clubName })
          await expect(listRow).toBeVisible()
          // The platform table scrolls its columns inside its card; the card itself fits the screen, and the club
          // with its 7-day activity is in view without a swipe (REQ-US12).
          const card = await page
            .locator('table')
            .first()
            .evaluate((table) => {
              let element: HTMLElement | null = table.parentElement
              while (element && getComputedStyle(element).overflowX !== 'auto') element = element.parentElement
              return (element ?? table).getBoundingClientRect().right
            })
          expect(card, 'the table card fits the screen').toBeLessThanOrEqual(width + 1)
          await expect(listRow.getByTestId('usage-active7d')).toBeInViewport()
          await testInfo.attach(`us04-list-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
        }
      }
    }
    expect(refused, 'requests refused for the operator').toEqual([])
  } finally {
    await removeOperatorRows(rows.map((made) => made.id))
  }
})
