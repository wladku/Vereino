import { expect, test, type APIRequestContext } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, mercato, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { dbRow, dutiesClubFor, runDutiesTick, signUp, slotOn, type DutiesBody } from '../_fixtures/duties'

// ISSUE-1263 (volunteer duty spec Q-VD04; owner decision on #1263, 2026-12-07): the instance switch `VEREINO_DUTIES`.
// The shared app runs with it on; a second app process on the same build and database runs without it (and without a
// club domain, so it serves the club like the shared app). Without the switch, a club that switched duties on has them
// inactive: `status` says off, the other routes 404 `duties_disabled`, `PUT` with `enabled: true` answers 409
// `duties_unavailable` (the cut-off still saves), the settings page hides the switch and says why, and the tick sends
// nothing. The club's saved setting, its slot and the volunteer's sign-up are kept, and the shared app (switch on)
// shows them unchanged.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

type Settings = DutiesBody & { enabled?: boolean; available?: boolean; withdrawCutoffHours?: number }

/** A call to the app without the switch (`call` resolves every path against the shared app's `BASE_URL`). */
async function offCall(
  request: APIRequestContext,
  method: string,
  path: string,
  token: string,
  data?: unknown,
): Promise<{ status: number; body: Settings | null }> {
  const response = await request.fetch(`${off.appUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(data === undefined ? {} : { data }),
  })
  const text = await response.text()
  return { status: response.status(), body: text ? (JSON.parse(text) as Settings) : null }
}

let off: ClubDomainApp
let club: Club
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  off = await startClubDomainApp({ VEREINO_DUTIES: '', VEREINO_CLUB_DOMAIN: '' })
  cleanups.push(() => off.stop())
  club = await createClub(request, 'issue-1263-duties-switch')
  cleanups.push(() => club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('ISSUE-1263 duties stay inactive without the instance switch and come back with it', async ({ page, request }) => {
  // On the shared app (switch on) the club switches duties on; a coach puts a slot and a guardian signs up.
  const duties = await dutiesClubFor(request, club)
  const slot = await slotOn(request, duties.coach.token, {
    occurrenceId: duties.occurrence,
    name: 'Bufet',
    capacity: 2,
  })
  const joined = await signUp(request, duties.g1.token, slot.id)
  expect(joined.status, JSON.stringify(joined.body)).toBe(201)
  const onSettings = await call<Settings>(request, 'GET', '/api/duties/settings', club.adminToken)
  expect(onSettings.body).toMatchObject({ enabled: true, available: true })

  // Without the switch: duties are inactive for this club although its own setting is on.
  const status = await offCall(request, 'GET', `/api/duties/status`, duties.g1.token)
  expect(status.status).toBe(200)
  expect(status.body).toEqual({ enabled: false })
  const view = await offCall(request, 'GET', `/api/duties/occurrences/${duties.occurrence}`, duties.g1.token)
  expect(view.status).toBe(404)
  expect(view.body?.code).toBe('duties_disabled')
  const signUpOff = await offCall(request, 'POST', `/api/duties/slots/${slot.id}/sign-up`, duties.g2.token, {})
  expect(signUpOff.status).toBe(404)
  expect(signUpOff.body?.code).toBe('duties_disabled')

  // The settings keep the club's own value and say the instance has duties off; switching on is refused.
  const settings = await offCall(request, 'GET', `/api/duties/settings`, club.adminToken)
  expect(settings.status).toBe(200)
  expect(settings.body).toMatchObject({ enabled: true, available: false, withdrawCutoffHours: 24 })
  const refused = await offCall(request, 'PUT', `/api/duties/settings`, club.adminToken, {
    enabled: true,
    updatedAt: settings.body?.updatedAt,
  })
  expect(refused.status, JSON.stringify(refused.body)).toBe(409)
  expect(refused.body?.code).toBe('duties_unavailable')
  // The cut-off alone still saves, and the stored switch is not overwritten.
  const cutoff = await offCall(request, 'PUT', `/api/duties/settings`, club.adminToken, {
    withdrawCutoffHours: 12,
    updatedAt: settings.body?.updatedAt,
  })
  expect(cutoff.status, JSON.stringify(cutoff.body)).toBe(200)
  expect(cutoff.body).toMatchObject({ enabled: true, available: false, withdrawCutoffHours: 12, closedSlots: 0 })

  // The tick without the switch sends nothing and changes nothing.
  const tick = mercato(
    [
      'duties',
      'tick',
      '--tenant',
      club.tenant.tenantId,
      '--org',
      club.tenant.organizationId,
      '--now',
      new Date().toISOString(),
    ],
    { VEREINO_DUTIES: '' },
  ) as Record<string, unknown>
  expect(tick).toMatchObject({ inactive: 1 })
  expect(tick.reminders).toBeUndefined()
  expect((await dbRow<{ status: string }>('select status from duties_slots where id = $1', [slot.id]))?.status).toBe(
    'open',
  )
  expect(
    (await dbRow<{ status: string; active: boolean }>('select status, active from duties_signups where id = $1', [
      joined.body?.id,
    ])) ?? {},
  ).toMatchObject({ status: 'confirmed', active: true })

  // The settings page hides the switch and says why. The browser session (cookies of 127.0.0.1) reaches both apps.
  const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
  const adminToken = await getAuthToken(request, club.tenant.email, adminPassword)
  await page.goto(`${off.appUrl}/backend/duties/settings`)
  await expect(page.getByTestId('duties-settings-unavailable')).toBeVisible()
  await expect(page.getByTestId('duties-settings-legal-note')).toBeVisible()
  await expect(page.getByTestId('duties-settings-cutoff')).toHaveValue('12')
  await expect(page.getByTestId('duties-settings-enabled')).toHaveCount(0)

  // With the switch (the shared app) nothing changed: duties are on with the slot and the sign-up as they were.
  await page.goto('/backend/duties/settings')
  await expect(page.getByTestId('duties-settings-enabled')).toBeVisible()
  await expect(page.getByTestId('duties-settings-unavailable')).toHaveCount(0)
  expect((await call<{ enabled?: boolean }>(request, 'GET', '/api/duties/status', duties.g1.token)).body).toEqual({
    enabled: true,
  })
  const back = await call<Settings>(request, 'GET', '/api/duties/settings', adminToken)
  expect(back.body).toMatchObject({ enabled: true, available: true, withdrawCutoffHours: 12 })
  const seen = await call<DutiesBody & { slots?: Array<{ id: string }> }>(
    request,
    'GET',
    `/api/duties/occurrences/${duties.occurrence}`,
    duties.g1.token,
  )
  expect(seen.status).toBe(200)
  expect(seen.body?.slots?.map((entry) => entry.id)).toContain(slot.id)
  const tickOn = runDutiesTick(club, mercato, new Date()) as Record<string, unknown>
  expect(tickOn.inactive).toBeUndefined()
})
