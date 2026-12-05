import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  dbCount,
  dbRow,
  dutiesClubFor,
  dutiesView,
  dutyNoticeTypes,
  setDuties,
  signUp,
  slotOn,
  type DutiesBody,
} from '../_fixtures/duties'

// TEST-VD01 (volunteer duty spec REQ-VD01, VD-D02, B-D1; #1126): while duties are off `GET /api/duties/status` answers
// `{ enabled: false }` and every other duties route 404 `duties_disabled`; the administrator switches duties on in the
// panel page; with a future slot and a volunteer, switching off asks for a confirmation naming the counts, closes the
// slot, cancels the sign-up and notifies the volunteer; the change is in the action log.
test.describe.configure({ timeout: 600_000 })

test('TEST-VD01 the administrator switches duties on and off', async ({ page, request }) => {
  const club = await createClub(request, 'test-vd01-club-switch')
  try {
    const duties = await dutiesClubFor(request, club, { dutiesOn: false })
    const { occurrence } = duties
    const status = await call<{ enabled?: boolean }>(request, 'GET', '/api/duties/status', duties.g1.token)
    expect(status.status).toBe(200)
    expect(status.body).toEqual({ enabled: false })
    const off = await dutiesView(request, duties.g1.token, occurrence)
    expect(off.status).toBe(404)
    expect(off.body?.code).toBe('duties_disabled')
    const someId = '00000000-0000-4000-8000-000000000000'
    for (const [token, method, path, data] of [
      [duties.coach.token, 'POST', '/api/duties/slots', { occurrenceId: occurrence, name: 'Bufet', capacity: 2 }],
      [duties.coach.token, 'PUT', `/api/duties/slots/${someId}`, { capacity: 2, updatedAt: 'x' }],
      [duties.coach.token, 'POST', `/api/duties/slots/${someId}/cancel`, { updatedAt: 'x' }],
      [duties.g1.token, 'POST', `/api/duties/slots/${someId}/sign-up`, {}],
      [duties.g1.token, 'POST', `/api/duties/signups/${someId}/withdraw`, { updatedAt: 'x' }],
      [duties.coordinator.token, 'POST', `/api/duties/signups/${someId}/release`, { updatedAt: 'x' }],
      [duties.coordinator.token, 'GET', `/api/duties/slots/${someId}/contacts`, undefined],
    ] as const) {
      const result = await call<DutiesBody>(request, method, path, token, data ? { data } : {})
      expect(result.status, `${method} ${path}`).toBe(404)
      expect(result.body?.code, `${method} ${path}`).toBe('duties_disabled')
    }
    // The settings and the impact are the administrator's.
    expect((await call(request, 'GET', '/api/duties/impact', duties.g1.token)).status).toBe(403)
    expect((await call(request, 'GET', '/api/duties/settings', duties.coordinator.token)).status).toBe(403)

    // B-D1: the administrator switches duties on in the panel.
    // The browser sign-in ends the administrator's API tokens (lesson `sign-in-browser-ends-the-api-token`).
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const adminToken = await getAuthToken(request, club.tenant.email, adminPassword)
    await page.goto('/backend/duties/settings')
    await expect(page.getByTestId('duties-settings-legal-note')).toBeVisible()
    const toggle = page.getByTestId('duties-settings-enabled')
    await expect(toggle).toBeVisible()
    await toggle.click()
    await page.getByTestId('duties-settings-save').click()
    await expect
      .poll(async () => (await call<{ enabled?: boolean }>(request, 'GET', '/api/duties/status', duties.g1.token)).body)
      .toEqual({ enabled: true })

    // A future slot with one volunteer.
    const slot = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })
    const joined = await signUp(request, duties.g1.token, slot.id)
    expect(joined.status, JSON.stringify(joined.body)).toBe(201)
    const impact = await call<Record<string, number>>(request, 'GET', '/api/duties/impact', adminToken)
    expect(impact.body).toEqual({ futureSlots: 1, volunteers: 1 })

    // Switching off: the confirmation names the counts, then the slot closes and the volunteer is told.
    await page.reload()
    await expect(toggle).toBeVisible()
    await toggle.click()
    await page.getByTestId('duties-settings-save').click()
    const dialog = page.getByTestId('duties-settings-off-confirm')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('1')
    await page.getByTestId('duties-settings-off-confirm-yes').click()
    await expect
      .poll(async () => (await call<{ enabled?: boolean }>(request, 'GET', '/api/duties/status', duties.g1.token)).body)
      .toEqual({ enabled: false })
    expect((await dbRow<{ status: string }>('select status from duties_slots where id = $1', [slot.id]))?.status).toBe(
      'closed',
    )
    expect(
      (await dbRow<{ status: string; active: boolean }>('select status, active from duties_signups where id = $1', [
        joined.body?.id,
      ])) ?? {},
    ).toMatchObject({ status: 'cancelled', active: false })
    await expect
      .poll(async () => dutyNoticeTypes(request, duties.g1.token), { timeout: 30_000 })
      .toContain('duties.disabled')
    expect(
      await dbCount(`select count(*) from action_logs where resource_kind = 'duties.settings' and tenant_id = $1`, [
        club.tenant.tenantId,
      ]),
    ).toBeGreaterThanOrEqual(2)
    // Switching on again reopens nothing.
    await setDuties(request, adminToken, { enabled: true })
    expect((await dbRow<{ status: string }>('select status from duties_slots where id = $1', [slot.id]))?.status).toBe(
      'closed',
    )
  } finally {
    await club.cleanup()
  }
})
