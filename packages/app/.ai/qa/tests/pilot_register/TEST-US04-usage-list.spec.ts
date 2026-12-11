import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { signInThroughForm } from '../_fixtures/members'
import {
  OPERATOR_EMAIL,
  createCliClub,
  markCounted,
  operatorSession,
  pilotOf,
  pilotWrite,
  removeCliClub,
  setStagingPilot,
  usageList,
  type CliClub,
  type PilotRow,
} from '../_fixtures/pilot-register'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-US04, list part (operator usage statistics spec REQ-US03, REQ-US06, REQ-US12, US-AC-03, US-AC-06, US-AC-12;
// #1396): three counted clubs (pilot, paid, deciding) with seeded usage rows, one staging pilot and one unmarked not
// counted club. The list shows each watched club with its group, last staff sign-in, accounts signed in during the
// last 7 days with the trend against the week before, and the sessions held and with attendance over the last 7 club
// days, as the pure list rules compute them; the staging pilot is in its own group; the unmarked club only in "Not
// counted". Filter by group, search, the "Not counted" view; desktop and 375 px, en and pl, light and dark (screenshots
// attached as evidence). The comparison and the club detail come with phase 2.
test.describe.configure({ timeout: 900_000 })

type Seed = { day: string; metric: string; value: number }

function dayBefore(today: string, days: number): string {
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

function warsawToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
}

/** Stores usage rows for a register row in the operator scope, as the daily step would. */
async function seedUsage(pilot: PilotRow, rows: Seed[]): Promise<void> {
  await withClient(async (client) => {
    const scope = await client.query<{ tenant_id: string; organization_id: string }>(
      'select tenant_id, organization_id from pilot_register_pilots where id = $1',
      [pilot.id],
    )
    const { tenant_id: tenantId, organization_id: organizationId } = scope.rows[0]
    for (const row of rows) {
      await client.query(
        `insert into pilot_register_usage_days (tenant_id, organization_id, pilot_id, day, metric, value, created_at)
         values ($1, $2, $3, $4, $5, $6, now()) on conflict do nothing`,
        [tenantId, organizationId, pilot.id, row.day, row.metric, row.value],
      )
    }
  })
}

async function withStatus(
  request: APIRequestContext,
  token: string,
  row: PilotRow,
  status: 'pilot' | 'paid' | 'deciding',
): Promise<PilotRow> {
  const counted = await markCounted(request, token, row)
  const changed = await pilotWrite(request, token, counted.id, '', {
    updatedAt: counted.updatedAt,
    status,
    ...(status === 'paid' ? {} : { startDate: dayBefore(warsawToday(), 30) }),
    reason: 'status for the test',
  })
  expect(changed.status, JSON.stringify(changed.body)).toBe(200)
  return changed.body as PilotRow
}

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('TEST-US04 the operator reads the usage list with groups, trends and the Not counted view', async ({
  request,
  page,
}, testInfo) => {
  const { token: operator, password } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const label = `us04${String(Date.now()).slice(-5)}`
    const pilotClub = createCliClub(`${label}-p`)
    const paidClub = createCliClub(`${label}-q`)
    const decidingClub = createCliClub(`${label}-d`)
    const stagingClub = createCliClub(`${label}-s`)
    const otherClub = createCliClub(`${label}-o`)
    clubs.push(pilotClub, paidClub, decidingClub, stagingClub, otherClub)
    const pilot = await withStatus(request, operator, await pilotOf(request, operator, pilotClub.slug), 'pilot')
    const paid = await withStatus(request, operator, await pilotOf(request, operator, paidClub.slug), 'paid')
    const deciding = await withStatus(
      request,
      operator,
      await pilotOf(request, operator, decidingClub.slug),
      'deciding',
    )
    const stagingRow = await pilotOf(request, operator, stagingClub.slug)
    expect((await setStagingPilot(request, operator, stagingRow, true, 'pilot on staging')).status).toBe(200)
    const other = await pilotOf(request, operator, otherClub.slug)

    const latest = dayBefore(warsawToday(), 1)
    const before = (days: number) => dayBefore(latest, days)
    await seedUsage(pilot, [
      { day: latest, metric: 'signins_7d.any', value: 23 },
      { day: before(7), metric: 'signins_7d.any', value: 20 },
      { day: latest, metric: 'staff_days_since_signin', value: 1 },
      { day: latest, metric: 'sessions.held', value: 2 },
      { day: before(6), metric: 'sessions.held', value: 7 },
      { day: before(7), metric: 'sessions.held', value: 100 },
      { day: latest, metric: 'sessions.attendance_recorded', value: 1 },
      { day: before(3), metric: 'sessions.attendance_recorded', value: 7 },
    ])
    await seedUsage(paid, [
      { day: latest, metric: 'signins_7d.any', value: 4 },
      { day: before(7), metric: 'signins_7d.any', value: 10 },
      { day: latest, metric: 'staff_days_since_signin', value: 15 },
      { day: latest, metric: 'sessions.held', value: 3 },
      { day: latest, metric: 'sessions.attendance_recorded', value: 0 },
    ])
    await seedUsage(deciding, [{ day: latest, metric: 'sessions.held', value: 1 }])
    await seedUsage(stagingRow, [
      { day: latest, metric: 'signins_7d.any', value: 31 },
      { day: before(7), metric: 'signins_7d.any', value: 30 },
      { day: latest, metric: 'sessions.held', value: 12 },
      { day: latest, metric: 'sessions.attendance_recorded', value: 11 },
    ])
    await seedUsage(other, [{ day: latest, metric: 'sessions.held', value: 5 }])

    // The API: values as the pure list rules compute them.
    const watched = await usageList(request, operator, `q=${label}`)
    const byId = new Map(watched.items.map((item) => [item.pilotId, item]))
    expect([...byId.keys()].sort()).toEqual([pilot.id, paid.id, deciding.id, stagingRow.id].sort())
    expect(byId.get(pilot.id)).toMatchObject({
      group: 'pilot',
      latestDay: latest,
      lastStaffSignInDay: before(1),
      active7d: 23,
      active7dTrend: 'up',
      active7dTrendPercent: 15,
      sessionsHeld7d: 9,
      sessionsAttendance7d: 8,
    })
    expect(byId.get(paid.id)).toMatchObject({
      group: 'paid',
      lastStaffSignInDay: before(15),
      active7d: 4,
      active7dTrend: 'down',
      active7dTrendPercent: -60,
      sessionsHeld7d: 3,
      sessionsAttendance7d: 0,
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
    const sorted = await usageList(request, operator, `q=${label}&sort=active7d&dir=desc`)
    expect(sorted.items.map((item) => item.pilotId)).toEqual([stagingRow.id, pilot.id, paid.id, deciding.id])

    // The browser: the page, search, the group filter and the "Not counted" view.
    const refused: string[] = []
    page.on('response', (response) => {
      const handled = response.request().headers()['x-om-forbidden-redirect'] === '0'
      if (response.status() === 403 && !handled) refused.push(new URL(response.url()).pathname)
    })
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
    await expect(
      page.getByRole('row').filter({ hasText: stagingClub.name }).getByTestId('usage-group-staging_pilot'),
    ).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: otherClub.name })).toHaveCount(0)
    await expect(page.getByTestId('usage-data-up-to')).toBeVisible()
    await page.getByTestId('usage-view-not_counted').click()
    await expect(page.getByRole('row').filter({ hasText: otherClub.name })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: pilotClub.name })).toHaveCount(0)
    await page.getByTestId('usage-view-watched').click()
    await expect(pilotRow).toBeVisible()
    // A row opens the club's register row.
    await pilotRow.click()
    await expect(page).toHaveURL(new RegExp(`/backend/operator/pilots/${pilot.id}$`))
    await expect(page.getByTestId('pilot-detail')).toBeVisible()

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
