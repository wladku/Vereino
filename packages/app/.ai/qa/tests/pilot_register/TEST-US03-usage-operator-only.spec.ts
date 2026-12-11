import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createCliClub, operatorSession, pilotOf, removeCliClub, type CliClub } from '../_fixtures/pilot-register'

// TEST-US03 (operator usage statistics spec *Security*, REQ-US11, US-AC-11; #1396): only the operator reaches the usage
// statistics. The administrators of two clubs and the platform superadmin (who holds every feature) get 403 on the
// usage list and on the staging pilot action; a club administrator's browser on the usage page never gets a usage
// answer; the operator reads the list (200). The isolation inventory lists both routes (`ISSUE-628` runs them).
// Phase 2 (#1397): the same for the comparison (`usage/summary`) and the club detail (`usage/clubs/{id}`) and their
// pages.
test.describe.configure({ timeout: 600_000 })

test('TEST-US03 club administrators and the superadmin get 403 on the usage routes', async ({ request, page }) => {
  const { token: operator } = await operatorSession(request)
  const clubA: Club = await createClub(request, 'test-us03-a')
  const clubB: Club = await createClub(request, 'test-us03-b')
  let cliClub: CliClub | null = null
  try {
    cliClub = createCliClub('us03')
    const row = await pilotOf(request, operator, cliClub.slug)
    const probes = [
      { method: 'GET' as const, url: '/api/pilot_register/usage/clubs' },
      { method: 'GET' as const, url: '/api/pilot_register/usage/clubs?counted=not_counted' },
      { method: 'GET' as const, url: '/api/pilot_register/usage/summary' },
      { method: 'GET' as const, url: '/api/pilot_register/usage/summary?period=month&month=2027-03' },
      { method: 'GET' as const, url: `/api/pilot_register/usage/clubs/${row.id}` },
      {
        method: 'POST' as const,
        url: `/api/pilot_register/pilots/${row.id}/staging-pilot`,
        data: { updatedAt: row.updatedAt, stagingPilot: true, reason: 'probe' },
      },
    ]
    const superToken = await getAuthToken(request, 'superadmin')
    const outsiders = [
      ['club A administrator', clubA.adminToken],
      ['club B administrator', clubB.adminToken],
      ['platform superadmin', superToken],
    ] as const
    for (const [who, token] of outsiders) {
      for (const probe of probes) {
        const answer = await call(request, probe.method, probe.url, token, probe.data ? { data: probe.data } : {})
        expect(answer.status, `${who} ${probe.method} ${probe.url} ${JSON.stringify(answer.body)}`).toBe(403)
      }
    }
    // Nothing above marked the row.
    const after = await pilotOf(request, operator, cliClub.slug)
    expect(after.updatedAt).toBe(row.updatedAt)

    const list = await call<{ items: { pilotId: string }[] }>(
      request,
      'GET',
      '/api/pilot_register/usage/clubs',
      operator,
    )
    expect(list.status).toBe(200)
    const notCounted = await call<{ items: { pilotId: string }[] }>(
      request,
      'GET',
      '/api/pilot_register/usage/clubs?counted=not_counted&pageSize=100',
      operator,
    )
    expect(notCounted.status).toBe(200)
    expect(notCounted.body?.items.map((item) => item.pilotId)).toContain(row.id)
    expect((await call(request, 'GET', '/api/pilot_register/usage/summary', operator)).status).toBe(200)
    expect((await call(request, 'GET', `/api/pilot_register/usage/clubs/${row.id}`, operator)).status).toBe(200)

    // A club administrator's browser on the usage page never gets a usage answer.
    const usageAnswers: number[] = []
    page.on('response', (response) => {
      if (new URL(response.url()).pathname.startsWith('/api/pilot_register/usage')) usageAnswers.push(response.status())
    })
    await signInBrowser(page, request, clubA, clubA.adminUserId, clubA.tenant.email)
    for (const path of [
      '/backend/operator/usage',
      '/backend/operator/usage/summary',
      `/backend/operator/usage/${row.id}`,
    ]) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
    }
    expect(usageAnswers.filter((status) => status < 400)).toEqual([])
    await expect(page.getByTestId('usage-active7d')).toHaveCount(0)
    await expect(page.getByTestId('usage-detail')).toHaveCount(0)
  } finally {
    if (cliClub) await removeCliClub(request, cliClub)
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
