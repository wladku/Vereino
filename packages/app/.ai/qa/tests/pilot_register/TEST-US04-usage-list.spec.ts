import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { call } from '../_fixtures/club'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { signInThroughForm } from '../_fixtures/members'
import {
  OPERATOR_EMAIL,
  createCliClub,
  operatorSession,
  pilotOf,
  removeCliClub,
  seedUsage,
  setPilotColumns,
  setStagingPilot,
  usageList,
  withStatus,
  zoneDay,
  type CliClub,
  type PilotRow,
} from '../_fixtures/pilot-register'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-US04 (operator usage statistics spec REQ-US03, REQ-US04, REQ-US05, REQ-US06, REQ-US12, US-AC-03…US-AC-06,
// US-AC-12; #1396 list part, #1397 the rest): three counted clubs (pilot, paid, deciding) with seeded usage rows, one
// staging pilot and one unmarked not counted club.
// - The list shows each watched club with its group, last staff sign-in, accounts signed in during the last 7 days with
//   the trend against the week before, the sessions held and with attendance over the last 7 club days and the quiet
//   flag, as the pure list rules compute them; the staging pilot is in its own group; the unmarked club only in "Not
//   counted". Filter by group and by "Gone quiet", search, the "Not counted" view; a row opens the club's usage page.
// - The comparison (7 days, 30 days, a month) shows per group the number of clubs and the medians; the staging pilot is
//   its own group; the unmarked club is never compared.
// - The club detail shows the register summary with a link to the register row, the quiet flag and charts per day,
//   week and month with gaps for absent days; each chart has a table of its values.
// Desktop and 375 px, en and pl, light and dark (screenshots attached as evidence).
test.describe.configure({ timeout: 900_000 })

const ZONE = 'Europe/Warsaw'

type Setup = {
  label: string
  clubs: CliClub[]
  pilotClub: CliClub
  stagingClub: CliClub
  otherClub: CliClub
  pilot: PilotRow
  paid: PilotRow
  deciding: PilotRow
  stagingRow: PilotRow
  other: PilotRow
  latest: string
  before: (days: number) => string
}

async function setUp(request: APIRequestContext, operator: string, clubs: CliClub[]): Promise<Setup> {
  const label = `us04${String(Date.now()).slice(-5)}`
  const pilotClub = createCliClub(`${label}-p`)
  const paidClub = createCliClub(`${label}-q`)
  const decidingClub = createCliClub(`${label}-d`)
  const stagingClub = createCliClub(`${label}-s`)
  const otherClub = createCliClub(`${label}-o`)
  clubs.push(pilotClub, paidClub, decidingClub, stagingClub, otherClub)
  const pilot = await withStatus(request, operator, await pilotOf(request, operator, pilotClub.slug), 'pilot')
  const paid = await withStatus(request, operator, await pilotOf(request, operator, paidClub.slug), 'paid')
  const deciding = await withStatus(request, operator, await pilotOf(request, operator, decidingClub.slug), 'deciding')
  const stagingRow = await pilotOf(request, operator, stagingClub.slug)
  expect((await setStagingPilot(request, operator, stagingRow, true, 'pilot on staging')).status).toBe(200)
  const other = await pilotOf(request, operator, otherClub.slug)

  const latest = zoneDay(ZONE, -1)
  const before = (days: number) => zoneDay(ZONE, -1 - days)
  await seedUsage(pilot.id, [
    { day: latest, metric: 'signins_7d.any', value: 23 },
    { day: before(7), metric: 'signins_7d.any', value: 20 },
    { day: latest, metric: 'signins_7d.coach', value: 3 },
    { day: before(2), metric: 'signins_7d.coach', value: 2 },
    { day: latest, metric: 'staff_days_since_signin', value: 1 },
    { day: latest, metric: 'sessions.held', value: 2 },
    { day: before(6), metric: 'sessions.held', value: 7 },
    { day: before(7), metric: 'sessions.held', value: 100 },
    { day: latest, metric: 'sessions.attendance_recorded', value: 1 },
    { day: before(3), metric: 'sessions.attendance_recorded', value: 7 },
    { day: before(2), metric: 'payments.recorded', value: 4 },
    { day: before(2), metric: 'messages.staff', value: 2 },
  ])
  await seedUsage(paid.id, [
    { day: latest, metric: 'signins_7d.any', value: 4 },
    { day: before(7), metric: 'signins_7d.any', value: 10 },
    { day: latest, metric: 'staff_days_since_signin', value: 15 },
    { day: latest, metric: 'sessions.held', value: 3 },
    { day: latest, metric: 'sessions.attendance_recorded', value: 0 },
  ])
  // The paid club is in a quiet spell (the daily job's flag, set here directly).
  await setPilotColumns(paid.id, { quiet_since: before(1), quiet_last_notice: 0 })
  await seedUsage(deciding.id, [{ day: latest, metric: 'sessions.held', value: 1 }])
  await seedUsage(stagingRow.id, [
    { day: latest, metric: 'signins_7d.any', value: 31 },
    { day: before(7), metric: 'signins_7d.any', value: 30 },
    { day: latest, metric: 'sessions.held', value: 12 },
    { day: latest, metric: 'sessions.attendance_recorded', value: 11 },
  ])
  await seedUsage(other.id, [{ day: latest, metric: 'sessions.held', value: 5 }])
  return {
    label,
    clubs,
    pilotClub,
    stagingClub,
    otherClub,
    pilot,
    paid,
    deciding,
    stagingRow,
    other,
    latest,
    before,
  }
}

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

/** Watches the page for 403 answers the page did not handle itself. */
function watchRefusals(page: Page): string[] {
  const refused: string[] = []
  page.on('response', (response) => {
    const handled = response.request().headers()['x-om-forbidden-redirect'] === '0'
    if (response.status() === 403 && !handled) refused.push(new URL(response.url()).pathname)
  })
  return refused
}

test('TEST-US04 the operator reads the usage list with groups, trends and the Not counted view', async ({
  request,
  page,
}, testInfo) => {
  const { token: operator, password } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const { label, pilotClub, stagingClub, otherClub, pilot, paid, deciding, stagingRow, other, latest, before } =
      await setUp(request, operator, clubs)

    // The API: values as the pure list rules compute them; quiet clubs first by default.
    const watched = await usageList(request, operator, `q=${label}`)
    expect(watched.items.map((item) => item.pilotId)).toEqual([paid.id, deciding.id, pilot.id, stagingRow.id])
    const byId = new Map(watched.items.map((item) => [item.pilotId, item]))
    expect(byId.get(pilot.id)).toMatchObject({
      group: 'pilot',
      latestDay: latest,
      lastStaffSignInDay: before(1),
      active7d: 23,
      active7dTrend: 'up',
      active7dTrendPercent: 15,
      sessionsHeld7d: 9,
      sessionsAttendance7d: 8,
      quietSince: null,
    })
    expect(byId.get(paid.id)).toMatchObject({
      group: 'paid',
      lastStaffSignInDay: before(15),
      active7d: 4,
      active7dTrend: 'down',
      active7dTrendPercent: -60,
      sessionsHeld7d: 3,
      sessionsAttendance7d: 0,
      quietSince: before(1),
    })
    expect(byId.get(deciding.id)).toMatchObject({
      group: 'deciding',
      active7d: null,
      active7dTrend: null,
      lastStaffSignInDay: null,
      sessionsHeld7d: 1,
      sessionsAttendance7d: null,
    })
    expect(byId.get(stagingRow.id)).toMatchObject({
      group: 'staging_pilot',
      active7dTrend: 'flat',
      active7dTrendPercent: 3,
    })
    expect(watched.dataUpTo).toBe(latest)
    const notCounted = await usageList(request, operator, `counted=not_counted&q=${label}`)
    expect(notCounted.items.map((item) => item.pilotId)).toEqual([other.id])
    expect((await usageList(request, operator, `group=paid&q=${label}`)).items.map((item) => item.pilotId)).toEqual([
      paid.id,
    ])
    expect((await usageList(request, operator, `quiet=true&q=${label}`)).items.map((item) => item.pilotId)).toEqual([
      paid.id,
    ])
    const sorted = await usageList(request, operator, `q=${label}&sort=active7d&dir=desc`)
    expect(sorted.items.map((item) => item.pilotId)).toEqual([stagingRow.id, pilot.id, paid.id, deciding.id])

    // The browser: the page, search, the group filter, "Gone quiet" and the "Not counted" view.
    const refused = watchRefusals(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await signInThroughForm(page, OPERATOR_EMAIL, password)
    await page.goto('/backend/operator/usage')
    const search = page.getByPlaceholder(uiText('pilot_register.search'))
    await expect(search).toBeVisible()
    await search.fill(label)
    const pilotRow = page.getByRole('row').filter({ hasText: pilotClub.name })
    await expect(pilotRow).toBeVisible()
    await expect(pilotRow.getByTestId('usage-active7d')).toContainText('23')
    await expect(pilotRow.getByTestId('usage-trend-up')).toBeVisible()
    await expect(pilotRow.getByTestId('usage-sessions7d')).toContainText('9')
    await expect(pilotRow.getByTestId('usage-quiet')).toHaveCount(0)
    await expect(page.getByRole('row').nth(1).getByTestId('usage-quiet')).toBeVisible()
    await expect(
      page.getByRole('row').filter({ hasText: stagingClub.name }).getByTestId('usage-group-staging_pilot'),
    ).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: otherClub.name })).toHaveCount(0)
    await expect(page.getByTestId('usage-data-up-to')).toBeVisible()
    await page.getByTestId('usage-filter-quiet').click()
    await expect(page.getByTestId('usage-quiet')).toHaveCount(1)
    await expect(pilotRow).toHaveCount(0)
    await page.getByTestId('usage-filter-quiet').click()
    await page.getByTestId('usage-view-not_counted').click()
    await expect(page.getByRole('row').filter({ hasText: otherClub.name })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: pilotClub.name })).toHaveCount(0)
    await page.getByTestId('usage-view-watched').click()
    await expect(pilotRow).toBeVisible()
    // A row opens the club's usage page (#1397), which links to the register row.
    await pilotRow.click()
    await expect(page).toHaveURL(new RegExp(`/backend/operator/usage/${pilot.id}$`))
    await expect(page.getByTestId('usage-detail')).toBeVisible()
    await page.getByTestId('usage-detail-register-link').click()
    await expect(page).toHaveURL(new RegExp(`/backend/operator/pilots/${pilot.id}$`))
    await expect(page.getByTestId('pilot-detail')).toBeVisible()
    await expect(page.getByTestId('pilot-usage-link')).toHaveAttribute('href', `/backend/operator/usage/${pilot.id}`)

    // Desktop and 375 px, en and pl, light and dark.
    for (const width of [1440, 375]) {
      for (const locale of ['en', 'pl'] as const) {
        await setLocale(page, locale)
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          await page.goto('/backend/operator/usage')
          await page.getByPlaceholder(uiTextIn(locale, 'pilot_register.search')).fill(label)
          await expect(page.getByRole('row').filter({ hasText: pilotClub.name })).toBeVisible()
          await expect(
            page.getByRole('row').filter({ hasText: pilotClub.name }).getByTestId('usage-active7d'),
          ).toBeVisible()
          // The quiet flag shows at every width (it rides in the group cell).
          await expect(page.getByTestId('usage-quiet')).toBeVisible()
          await expectNoPageOverflow(page, width)
          await testInfo.attach(`us04-list-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
        }
      }
    }
    expect(refused).toEqual([])
  } finally {
    await setLocale(page, 'en').catch(() => undefined)
    for (const club of clubs) await removeCliClub(request, club)
  }
})

type Summary = {
  period: { kind: string; from: string; to: string }
  groups: Array<{ group: string; clubs: number } & Record<string, number | null>>
}

type Detail = {
  pilot: { id: string; group: string; quietSince: string | null }
  periods: string[]
  series: Record<string, Array<{ period: string; value: number | null }>>
  lastStaffSignInDay: string | null
  latestDay: string | null
}

test('TEST-US04 the operator compares the groups and reads a club’s usage over time', async ({
  request,
  page,
}, testInfo) => {
  const { token: operator, password } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const { pilotClub, pilot, paid, stagingRow, other, latest, before } = await setUp(request, operator, clubs)

    // The comparison: every group with its watched clubs; the medians include this test's clubs. Other tests' clubs
    // may share a group, so the staging pilot group is read through its own medians only when it is alone.
    const summary = await call<Summary>(request, 'GET', '/api/pilot_register/usage/summary?period=7d', operator)
    expect(summary.status, JSON.stringify(summary.body)).toBe(200)
    expect(summary.body?.period).toEqual({ kind: '7d', from: before(6), to: latest })
    const groups = new Map(summary.body?.groups.map((entry) => [entry.group, entry]))
    expect([...groups.keys()]).toEqual([
      'awaiting_activation',
      'pilot',
      'deciding',
      'paid',
      'ended',
      'no_decision',
      'staging_pilot',
    ])
    for (const group of ['pilot', 'deciding', 'paid', 'staging_pilot']) {
      expect(groups.get(group)?.clubs, group).toBeGreaterThanOrEqual(1)
    }
    const month = await call<Summary>(
      request,
      'GET',
      `/api/pilot_register/usage/summary?period=month&month=${latest.slice(0, 7)}`,
      operator,
    )
    expect(month.body?.period.from).toBe(`${latest.slice(0, 7)}-01`)
    const thirty = await call<Summary>(request, 'GET', '/api/pilot_register/usage/summary?period=30d', operator)
    expect(thirty.body?.period).toEqual({ kind: '30d', from: before(29), to: latest })
    expect(
      (await call(request, 'GET', '/api/pilot_register/usage/summary?period=month&month=2027-13', operator)).status,
    ).toBe(400)

    // The club detail: day, week and month series with gaps; ranges above 400 days are refused.
    const detail = await call<Detail>(
      request,
      'GET',
      `/api/pilot_register/usage/clubs/${pilot.id}?from=${before(13)}&to=${latest}&granularity=day`,
      operator,
    )
    expect(detail.status, JSON.stringify(detail.body)).toBe(200)
    expect(detail.body?.pilot).toMatchObject({ id: pilot.id, group: 'pilot', quietSince: null })
    expect(detail.body?.periods).toHaveLength(14)
    expect(detail.body?.lastStaffSignInDay).toBe(before(1))
    expect(detail.body?.latestDay).toBe(latest)
    const held = detail.body?.series['sessions.held'] ?? []
    expect(held.find((point) => point.period === latest)?.value).toBe(2)
    expect(held.find((point) => point.period === before(1))?.value).toBeNull()
    const weekly = await call<Detail>(
      request,
      'GET',
      `/api/pilot_register/usage/clubs/${pilot.id}?from=${before(13)}&to=${latest}&granularity=week`,
      operator,
    )
    const weeklyHeld = weekly.body?.series['sessions.held'] ?? []
    expect(weeklyHeld.reduce((sum, point) => sum + (point.value ?? 0), 0)).toBe(109)
    const monthly = await call<Detail>(
      request,
      'GET',
      `/api/pilot_register/usage/clubs/${pilot.id}?granularity=month`,
      operator,
    )
    expect(monthly.status).toBe(200)
    expect(monthly.body?.periods.every((period) => period.endsWith('-01'))).toBe(true)
    expect(
      (await call(request, 'GET', `/api/pilot_register/usage/clubs/${pilot.id}?from=2025-01-01&to=${latest}`, operator))
        .body,
    ).toMatchObject({ code: 'usage_range_too_long' })
    expect(
      (await call(request, 'GET', `/api/pilot_register/usage/clubs/00000000-0000-4000-8000-000000000000`, operator))
        .status,
    ).toBe(404)
    // The quiet club and the not counted club have their detail too.
    const quiet = await call<Detail>(request, 'GET', `/api/pilot_register/usage/clubs/${paid.id}`, operator)
    expect(quiet.body?.pilot.quietSince).toBe(before(1))
    const notCounted = await call<Detail>(request, 'GET', `/api/pilot_register/usage/clubs/${other.id}`, operator)
    expect(notCounted.body?.pilot.group).toBe('not_counted')
    const staging = await call<Detail>(request, 'GET', `/api/pilot_register/usage/clubs/${stagingRow.id}`, operator)
    expect(staging.body?.pilot.group).toBe('staging_pilot')

    // The browser: the comparison and the club detail, desktop and 375 px, en and pl, light and dark.
    const refused = watchRefusals(page)
    await signInThroughForm(page, OPERATOR_EMAIL, password)
    await page.goto('/backend/operator/usage')
    await page.getByTestId('usage-compare').click()
    await expect(page).toHaveURL(/\/backend\/operator\/usage\/summary$/)
    await expect(page.getByTestId('usage-summary')).toBeVisible()
    await page.getByTestId('summary-period-month').click()
    await expect(page.getByTestId('summary-month')).toBeVisible()
    await page.getByTestId('summary-period-30d').click()
    await expect(page.getByTestId('summary-clubs').first()).toBeVisible()

    await page.goto(`/backend/operator/usage/${pilot.id}`)
    await expect(page.getByTestId('usage-detail')).toBeVisible()
    await expect(page.getByTestId('usage-chart-sessions')).toBeVisible()
    await page.getByTestId('usage-chart-sessions-table-toggle').click()
    await expect(page.getByTestId('usage-chart-sessions-table')).toBeVisible()
    for (const granularity of ['week', 'month', 'day'] as const) {
      await page.getByTestId(`usage-granularity-${granularity}`).click()
      await expect(page.getByTestId(`usage-granularity-${granularity}`)).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('usage-chart-sessions')).toBeVisible()
    }
    await page.getByTestId('usage-range-30').click()
    await expect(page.getByTestId('usage-range-30')).toHaveAttribute('aria-pressed', 'true')
    await page.goto(`/backend/operator/usage/${paid.id}`)
    await expect(page.getByTestId('usage-detail').getByTestId('usage-quiet')).toBeVisible()

    for (const width of [1440, 375]) {
      for (const locale of ['en', 'pl'] as const) {
        await setLocale(page, locale)
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          await page.goto('/backend/operator/usage/summary')
          await expect(page.getByTestId('summary-clubs').first()).toBeVisible()
          await expectNoPageOverflow(page, width)
          await testInfo.attach(`us04-summary-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
          await page.goto(`/backend/operator/usage/${pilot.id}`)
          await expect(page.getByTestId('usage-detail')).toContainText(pilotClub.name)
          await expect(page.getByTestId('usage-chart-signins')).toBeVisible()
          await expectNoPageOverflow(page, width)
          await testInfo.attach(`us04-detail-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
        }
      }
    }
    expect(refused).toEqual([])
  } finally {
    await setLocale(page, 'en').catch(() => undefined)
    for (const club of clubs) await removeCliClub(request, club)
  }
})
