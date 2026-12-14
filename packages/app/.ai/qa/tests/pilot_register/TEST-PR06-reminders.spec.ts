import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { signInBrowserContext } from '../_fixtures/auth'
import { calendarDate, mercato } from '../_fixtures/club'
import {
  clubAccessStateOf,
  clubPilotOf,
  createCliClub,
  historyOf,
  markCounted,
  operatorSession,
  pilotEnd,
  pilotOf,
  pilotWrite,
  reminderDeliveries,
  reminderStamps,
  removeCliClub,
  runPilotDaily,
  signInWithNewPassword,
  startEndingIn,
  type CliClub,
} from '../_fixtures/pilot-register'
import { uiText } from '../_fixtures/ui-text'

// TEST-PR06 (pilot register spec REQ-PR08, REQ-PR09, REQ-PR10, PR-AC-08…PR-AC-10; #995; club access state spec
// REQ-AS02, REQ-AS03, #1529: the administrators' notice, banner and section come from `club_core`): a counted Polish club whose
// pilot ends within 30 days. The daily club job (`pilot_register:daily`, through the foundation sweep) moves it to
// Deciding and sends the 30-day reminder once: one in-app notice and one e-mail in Polish to the club administrator
// and an e-mail to the operator copy address; a rerun sends nothing. The administrator sees the banner and the "Pilot"
// section of the club settings (desktop and 375 px, en and pl, light and dark); club B's administrator reads no pilot.
// An extension resets the reminders; the 7-day reminder goes once with `VEREINO_OPERATOR_EMAIL` unset (club reminder
// sent, operator copy skipped); a club marked paid before its 7-day date gets no reminder and no banner.
test.describe.configure({ timeout: 600_000 })

const ZONE = 'Europe/Warsaw'
const CONTACT = 'pilot-contact@example.org'

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

/** Makes the club's `pilot_register:daily` job state due and runs one sweep of that job type (the server's worker). */
async function sweepDaily(club: CliClub): Promise<void> {
  await withClient((client) =>
    client.query(
      `insert into foundation_club_jobs (tenant_id, organization_id, job_key, next_due_at, created_at, updated_at)
         values ($1, $2, 'pilot_register:daily', now() - interval '1 minute', now(), now())
         on conflict (tenant_id, organization_id, job_key)
         do update set next_due_at = now() - interval '1 minute', lease_until = null`,
      [club.tenantId, club.organizationId],
    ),
  )
  mercato(['foundation', 'club-jobs', 'sweep', '--job', 'pilot_register:daily'])
}

async function inAppCount(club: CliClub): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*)::text as count from notifications where organization_id = $1 and type = 'club_core.access_ending'`,
      [club.organizationId],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

test('TEST-PR06 the pilot reminders go once, in the club’s language, and the administrator sees the dates', async ({
  request,
  page,
}, testInfo) => {
  const { token: operator } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const club = createCliClub('pr06')
    clubs.push(club)
    const other = createCliClub('pr06b')
    clubs.push(other)
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    const today = calendarDate(0, ZONE)

    // A 1-month pilot from today ends in 27–30 days: inside the 30-day window, outside the 7-day one.
    const started = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: counted.updatedAt,
      startDate: today,
      lengthMonths: 1,
      reason: 'pilot ending soon for the test',
    })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const end30 = pilotEnd(today, 1)
    expect(started.body).toMatchObject({ status: 'pilot', endDate: end30 })

    // --- The daily job through the foundation sweep: Deciding and the 30-day reminder ---
    await sweepDaily(club)
    await expect
      .poll(async () => (await pilotOf(request, operator, club.slug)).status, { timeout: 60_000 })
      .toBe('deciding')
    await expect.poll(async () => (await reminderStamps(counted.id)).r30, { timeout: 60_000 }).not.toBeNull()
    const sent30 = await reminderDeliveries(counted.id)
    const key30 = `pilot:${club.organizationId}:${end30}:30`
    expect(sent30.filter((row) => row.idempotency_key === key30)).toEqual([
      expect.objectContaining({ template_id: 'club_core.access_ending', channel: 'email', locale: 'pl' }),
      expect.objectContaining({ template_id: 'club_core.access_ending', channel: 'in_app' }),
    ])
    expect(sent30.filter((row) => row.idempotency_key === `${key30}:operator`)).toEqual([
      expect.objectContaining({
        template_id: 'pilot_register.operator_pilot_ending',
        channel: 'email',
        person_id: null,
      }),
    ])
    await expect.poll(() => inAppCount(club), { timeout: 60_000 }).toBe(1)

    // A rerun the same day moves nothing and sends nothing.
    const rerun = runPilotDaily(club)
    expect(rerun).toMatchObject({
      status: 'ok',
      advance: { done: false, skipped: 'unchanged' },
      reminder: { done: false, skipped: 'not_due' },
      sync: { done: true, hasState: true, changed: false, notices: [] },
    })
    expect(await reminderDeliveries(counted.id)).toHaveLength(sent30.length)
    const history = await historyOf(request, operator, counted.id)
    expect(history.slice(0, 2).map((entry) => entry.action)).toEqual(['reminder', 'advance'])
    expect(history[1].changes).toContainEqual({ field: 'status', before: 'pilot', after: 'deciding' })

    // --- The club administrator's view ---
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    expect(await clubPilotOf(request, admin.token)).toMatchObject({
      status: 'deciding',
      endDate: end30,
      contactEmail: CONTACT,
      banner: 'ending',
    })
    // The club access state read (#1529), which the alias above maps back to the old shape.
    expect(await clubAccessStateOf(request, admin.token)).toMatchObject({
      status: 'deciding',
      termEndsOn: end30,
      contactEmail: CONTACT,
      banner: 'ending',
      restrictionStage: null,
    })
    // Club B (not counted) reads no pilot: never club A's.
    const otherAdmin = await signInWithNewPassword(request, other.adminUserId, other.email)
    expect(await clubPilotOf(request, otherAdmin.token)).toBeNull()
    expect(await clubAccessStateOf(request, otherAdmin.token)).toBeNull()

    await signInBrowserContext(page.request, club.email, admin.password)
    const refused: string[] = []
    page.on('response', (response) => {
      const handled = response.request().headers()['x-om-forbidden-redirect'] === '0'
      if (response.status() >= 400 && !handled && response.url().includes('/api/pilot_register/')) {
        refused.push(`${String(response.status())} ${new URL(response.url()).pathname}`)
      }
    })
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          await page.goto('/backend/club/settings')
          const banner = page.getByTestId('pilot-register-banner')
          await expect(banner).toBeVisible()
          await expect(banner).toContainText(uiText('club_core.access.banner.endingTitle'))
          await expect(page.getByTestId('pilot-register-banner-contact')).toHaveAttribute('href', `mailto:${CONTACT}`)
          const section = page.getByTestId('pilot-register-settings')
          await expect(section).toBeVisible()
          await expect(section).toContainText(uiText('club_core.access.settings.title'))
          await expect(page.getByTestId('pilot-register-settings-status')).toHaveText(
            uiText('club_core.access.status.deciding'),
          )
          // No horizontal scroll at 375 px.
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
          await testInfo.attach(`pr06-settings-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
        }
      }
    }
    expect(refused).toEqual([])

    // --- An extension resets the reminders; the pilot runs again ---
    const deciding = await pilotOf(request, operator, club.slug)
    const extended = await pilotWrite(request, operator, counted.id, 'extend', {
      updatedAt: deciding.updatedAt,
      months: 1,
      reason: 'the club asked for more time',
    })
    expect(extended.status, JSON.stringify(extended.body)).toBe(200)
    expect(extended.body).toMatchObject({ status: 'pilot', lengthMonths: 2 })
    expect(await reminderStamps(counted.id)).toEqual({ r30: null, r7: null })

    // --- The 7-day reminder, with the operator copy address unset ---
    const start7 = startEndingIn(today, 1, 7)
    const moved = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: extended.body?.updatedAt,
      startDate: start7,
      lengthMonths: 1,
      reason: 'seven days left for the test',
    })
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    const end7 = pilotEnd(start7, 1)
    const run7 = runPilotDaily(club, { VEREINO_OPERATOR_EMAIL: '' })
    expect(run7).toMatchObject({
      status: 'ok',
      advance: { done: true, to: 'deciding' },
      reminder: { done: true, days: 7, operator: 'skipped' },
      sync: { done: true, notices: [{ kind: 'ending_7', recipients: 1 }] },
    })
    const sent7 = (await reminderDeliveries(counted.id)).filter((row) => row.idempotency_key.includes(`:${end7}:`))
    expect(sent7.map((row) => `${row.idempotency_key}/${row.channel}`)).toEqual([
      `pilot:${club.organizationId}:${end7}:7/email`,
      `pilot:${club.organizationId}:${end7}:7/in_app`,
    ])
    expect(sent7[0].locale).toBe('pl')
    expect(runPilotDaily(club).reminder).toMatchObject({ done: false, skipped: 'not_due' })

    // --- A club marked paid before its 7-day date gets no reminder and no banner ---
    const beforePaid = await pilotOf(request, operator, club.slug)
    const paid = await pilotWrite(request, operator, counted.id, 'mark-paid', {
      updatedAt: beforePaid.updatedAt,
      firstPaidMonth: beforePaid.firstPaidMonth,
      agreedTierLabel: 'M',
    })
    expect(paid.status, JSON.stringify(paid.body)).toBe(200)
    const startPaid = startEndingIn(today, 1, 7, [end7])
    const movedPaid = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: paid.body?.updatedAt,
      startDate: startPaid,
      lengthMonths: 1,
      reason: 'another end for the test',
    })
    expect(movedPaid.status, JSON.stringify(movedPaid.body)).toBe(200)
    expect(movedPaid.body?.status).toBe('paid')
    expect(await reminderStamps(counted.id)).toEqual({ r30: null, r7: null })
    expect(runPilotDaily(club)).toMatchObject({
      advance: { done: false, skipped: 'unchanged' },
      reminder: { done: false, skipped: 'not_due' },
    })
    expect(await clubPilotOf(request, admin.token)).toMatchObject({ status: 'paid', banner: null })
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
