import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { readNotifications } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  askForSeat,
  joinLifts,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  sessionLifts,
} from '../_fixtures/lifts'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-LF01 (parent lifts spec REQ-LF01, LF-D08, B-P1; #922): while lifts are off every lifts route answers 404
// `lifts_disabled` and the profile offers no lifts consent; the administrator switches lifts on in the panel; with an
// agreed lift and an open request, switching off asks for a confirmation naming the counts, then closes the open offer
// and request, cancels the agreed lift and notifies both sides; the reconciliation is in the action log. The settings
// page with the switch is axe-clean in en and pl, light and dark, without overflow (#1035).
test.describe.configure({ timeout: 600_000 })

test('TEST-LF01 the administrator switches lifts on and off', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-lf01-club-switch')
  try {
    const lifts = await liftsClubFor(request, club, { liftsOn: false })
    const { occurrence } = lifts
    const off = await sessionLifts(request, lifts.g1.token, occurrence)
    expect(off.status).toBe(404)
    expect(off.body?.code).toBe('lifts_disabled')
    for (const [method, path, data] of [
      [
        'POST',
        '/api/lifts/offers',
        { occurrenceId: occurrence, direction: 'to', seats: 2, pickupPlace: 'P', pickupTime: '15:00' },
      ],
      [
        'POST',
        '/api/lifts/requests',
        { occurrenceId: occurrence, direction: 'to', passengerPersonIds: [lifts.c1], pickupPlace: 'P' },
      ],
      ['GET', '/api/lifts/my', undefined],
      ['POST', '/api/lifts/notice', { version: 'x' }],
    ] as const) {
      const result = await call<{ code?: string }>(request, method, path, lifts.g1.token, data ? { data } : {})
      expect(result.status, `${method} ${path}`).toBe(404)
      expect(result.body?.code).toBe('lifts_disabled')
    }
    const profile = await call<{ club?: { liftsEnabled?: boolean } }>(request, 'GET', '/api/people/me', lifts.g1.token)
    expect(profile.body?.club?.liftsEnabled).toBe(false)

    // B-P1: the administrator switches lifts on.
    // The browser sign-in ends the administrator's API tokens (lesson `sign-in-browser-ends-the-api-token`).
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const adminToken = await getAuthToken(request, club.tenant.email, adminPassword)
    await page.goto('/backend/club/settings')
    const field = page.locator('[data-crud-field-id="liftsEnabled"]').getByRole('checkbox')
    await expect(field).toBeVisible()
    await field.check()
    await page
      .getByRole('button', { name: uiText('club_core.settings.save', { exact: true }) })
      .first()
      .click()
    await expect
      .poll(async () => (await sessionLifts(request, lifts.g1.token, occurrence)).status, { timeout: 30_000 })
      .toBe(200)

    // #1035: B-P1 in en and pl, light and dark.
    const viewport = page.viewportSize()
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/backend/club/settings')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(field).toBeChecked()
      await expect(page.locator('[data-crud-field-id="liftsEnabled"]')).toContainText(
        uiTextIn(locale, 'club_core.settings.fields.liftsEnabled'),
      )
      await expectNoPageOverflow(page)
      if (viewport) await page.setViewportSize(viewport)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(
        page,
        testInfo,
        `/backend/club/settings lifts switch (${locale})`,
        async () => {
          await expect(field).toBeChecked()
        },
        { platformBaseline: true },
      )
      expect(violations).toEqual({})
    }

    // An agreed lift and an open request.
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g3.token, occurrence)
    await joinLifts(request, lifts.g2.token)
    await readyToLift(request, lifts.g2.token, occurrence, false)
    const offer = await offerSeats(request, lifts.g3.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    const ask = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
      targetOfferId: offer.body?.id,
    })
    const accepted = await requestAction(request, lifts.g3.token, String(ask.body?.id), 'accept', {
      updatedAt: ask.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    const open = await askForSeat(request, lifts.g2.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c3],
    })
    expect(open.status, JSON.stringify(open.body)).toBe(201)
    const impact = await call<Record<string, number>>(request, 'GET', '/api/lifts/impact', adminToken)
    expect(impact.body).toEqual({ openOffers: 1, openRequests: 1, agreedFutureLifts: 1, families: 2 })
    expect((await call(request, 'GET', '/api/lifts/impact', lifts.g1.token)).status).toBe(403)

    // Switching off: the confirmation names the counts.
    await page.reload()
    await field.uncheck()
    await page
      .getByRole('button', { name: uiText('club_core.settings.save', { exact: true }) })
      .first()
      .click()
    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(dialog).toContainText(
      uiText('club_core.settings.liftsOff.text', { params: { open: '2', agreed: '1', families: '2' } }),
    )
    await dialog.getByRole('button', { name: uiText('club_core.settings.liftsOff.confirm', { exact: true }) }).click()
    await expect
      .poll(async () => (await sessionLifts(request, lifts.g1.token, occurrence)).body?.code, { timeout: 30_000 })
      .toBe('lifts_disabled')
    await expect
      .poll(
        () =>
          withClient(async (client) => {
            const result = await client.query<{ status: string }>(
              'select status from lifts_requests where occurrence_id = $1 order by created_at',
              [occurrence],
            )
            return result.rows.map((row) => row.status)
          }),
        { timeout: 30_000 },
      )
      .toEqual(['closed', 'closed'])
    for (const member of [lifts.g1, lifts.g3]) {
      await expect
        .poll(
          async () =>
            (await readNotifications(request, member.token)).filter((item) => item.type === 'lifts.disabled').length,
          {
            timeout: 30_000,
          },
        )
        .toBeGreaterThan(0)
    }
    const logged = await withClient(async (client) => {
      const result = await client.query<{ count: string }>(
        `select count(*) from action_logs where resource_kind = 'lifts.organization' and resource_id = $1`,
        [club.tenant.organizationId],
      )
      return Number(result.rows[0]?.count ?? 0)
    })
    expect(logged).toBeGreaterThan(0)
  } finally {
    await club.cleanup()
  }
})
