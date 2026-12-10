import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { operatorSession } from '../_fixtures/pilot-register'
import { insertOperatorRow, removeOperatorRows } from '../_fixtures/pilot-usage'

// TEST-US03 (operator usage statistics spec REQ-US11, US-AC-11; DD-PR10; #1400): only the operator reaches the usage
// statistics. The administrators of two clubs and the platform superadmin (who holds every feature) get 403 on the
// usage list and on the staging pilot action, and nothing changes; the operator gets 200; a club administrator's
// browser on the usage page never gets a usage answer. The routes are `exempt` in the isolation inventory with this
// test as the proof.
test.describe.configure({ timeout: 600_000 })

test('ISSUE-1400 club administrators and the superadmin get 403 on every usage route', async ({ request, page }) => {
  const { init, token: operator } = await operatorSession(request)
  const clubA: Club = await createClub(request, 'us03-a')
  const clubB: Club = await createClub(request, 'us03-b')
  const suffix = uniqueSuffix()
  const row = await insertOperatorRow(init, {
    name: `US03 ${suffix}`,
    slug: `us03-${suffix}`,
    counted: false,
    status: 'pilot',
  })
  try {
    const before = await call<{ updatedAt: string; stagingPilot: boolean }>(
      request,
      'GET',
      `/api/pilot_register/pilots/${row.id}`,
      operator,
    )
    expect(before.status).toBe(200)
    const version = String(before.body?.updatedAt)
    const probes = [
      { method: 'GET', url: '/api/pilot_register/usage/clubs' },
      { method: 'GET', url: '/api/pilot_register/usage/clubs?counted=not_counted' },
      {
        method: 'POST',
        url: `/api/pilot_register/pilots/${row.id}/staging-pilot`,
        data: { stagingPilot: true, reason: 'probe', updatedAt: version },
      },
    ] as const
    const superToken = await getAuthToken(request, 'superadmin')
    for (const [who, token] of [
      ['club A administrator', clubA.adminToken],
      ['club B administrator', clubB.adminToken],
      ['platform superadmin', superToken],
    ] as const) {
      for (const probe of probes) {
        const answer = await call(request, probe.method, probe.url, token, 'data' in probe ? { data: probe.data } : {})
        expect(answer.status, `${who} ${probe.method} ${probe.url} ${JSON.stringify(answer.body)}`).toBe(403)
      }
    }
    const unchanged = await call<{ updatedAt: string; stagingPilot: boolean }>(
      request,
      'GET',
      `/api/pilot_register/pilots/${row.id}`,
      operator,
    )
    expect(unchanged.body).toMatchObject({ updatedAt: version, stagingPilot: false })

    // The operator gets the list and the action.
    for (const probe of probes) {
      const answer = await call(request, probe.method, probe.url, operator, 'data' in probe ? { data: probe.data } : {})
      expect(answer.status, `operator ${probe.method} ${probe.url} ${JSON.stringify(answer.body)}`).toBe(200)
    }

    // A club administrator's browser on the usage page never gets a usage answer.
    const usageAnswers: number[] = []
    page.on('response', (response) => {
      if (new URL(response.url()).pathname.startsWith('/api/pilot_register/usage')) usageAnswers.push(response.status())
    })
    await signInBrowser(page, request, clubA, clubA.adminUserId, clubA.tenant.email)
    await page.goto('/backend/operator/usage')
    await page.waitForLoadState('networkidle')
    expect(usageAnswers.filter((status) => status < 400)).toEqual([])
    await expect(page.getByTestId('usage-active7d')).toHaveCount(0)
  } finally {
    await removeOperatorRows([row.id])
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
