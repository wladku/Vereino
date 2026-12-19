import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createCliClub, operatorSession, pilotOf, removeCliClub, type CliClub } from '../_fixtures/pilot-register'

// TEST-PR02 (pilot register spec *Security*, REQ-PR04, PR-AC-04; DD-PR10; #993): only the operator's account reaches
// the register. The administrators of two clubs and the platform superadmin (who holds every feature) get 403 on every
// operator route, and a club administrator's browser never gets a register answer from the page; the operator gets 200
// on the register and no access to a club's routes. No role outside the operator tenant holds a `pilot_register.*`
// feature.
test.describe.configure({ timeout: 600_000 })

type Probe = { method: 'GET' | 'PUT' | 'POST'; url: string; data?: Record<string, unknown> }

function operatorRoutes(id: string): Probe[] {
  const version = { updatedAt: new Date().toISOString() }
  return [
    { method: 'GET', url: '/api/pilot_register/pilots' },
    { method: 'GET', url: `/api/pilot_register/pilots/${id}` },
    { method: 'GET', url: `/api/pilot_register/pilots/${id}/history` },
    { method: 'PUT', url: `/api/pilot_register/pilots/${id}`, data: { ...version, reason: 'probe', note: 'x' } },
    {
      method: 'POST',
      url: `/api/pilot_register/pilots/${id}/mark-paid`,
      data: { ...version, firstPaidMonth: '2030-01-01', agreedTierLabel: 'M' },
    },
    {
      method: 'POST',
      url: `/api/pilot_register/pilots/${id}/extend`,
      data: { ...version, months: 1, reason: 'probe' },
    },
    { method: 'POST', url: `/api/pilot_register/pilots/${id}/end`, data: { ...version, reason: 'probe' } },
    // The staging pilot mark stays public when the usage statistics move to the Enterprise package (#1750).
    {
      method: 'POST',
      url: `/api/pilot_register/pilots/${id}/staging-pilot`,
      data: { ...version, stagingPilot: true, reason: 'probe' },
    },
  ]
}

test('TEST-PR02 club administrators and the superadmin get 403 on every operator route', async ({ request, page }) => {
  const { init, token: operator } = await operatorSession(request)
  const clubA: Club = await createClub(request, 'test-pr02-a')
  const clubB: Club = await createClub(request, 'test-pr02-b')
  let cliClub: CliClub | null = null
  try {
    cliClub = createCliClub('pr02')
    const row = await pilotOf(request, operator, cliClub.slug)
    const superToken = await getAuthToken(request, 'superadmin')
    const outsiders = [
      ['club A administrator', clubA.adminToken],
      ['club B administrator', clubB.adminToken],
      ['platform superadmin', superToken],
    ] as const
    for (const [who, token] of outsiders) {
      for (const probe of operatorRoutes(row.id)) {
        const answer = await call(request, probe.method, probe.url, token, probe.data ? { data: probe.data } : {})
        expect(answer.status, `${who} ${probe.method} ${probe.url} ${JSON.stringify(answer.body)}`).toBe(403)
      }
    }
    // Nothing above changed the row.
    expect((await pilotOf(request, operator, cliClub.slug)).updatedAt).toBe(row.updatedAt)

    // The operator reads the register and nothing of a club.
    for (const probe of operatorRoutes(row.id).filter((entry) => entry.method === 'GET')) {
      const answer = await call(request, 'GET', probe.url, operator)
      expect(answer.status, `operator GET ${probe.url}`).toBe(200)
    }
    for (const url of ['/api/club_core/settings', '/api/people/persons', '/api/groups/groups']) {
      const answer = await call(request, 'GET', url, operator)
      expect([403, 404], `operator GET ${url} ${String(answer.status)}`).toContain(answer.status)
    }

    // Only the operator tenant's roles hold a register feature.
    const holders = await withClient(async (client) => {
      const { rows } = await client.query<{ tenant_id: string; name: string }>(
        `select r.tenant_id, r.name from role_acls a join roles r on r.id = a.role_id
         where a.deleted_at is null and a.features_json::text like '%pilot_register.%'`,
      )
      return rows
    })
    expect(holders.length).toBeGreaterThan(0)
    for (const holder of holders) expect(holder).toEqual({ tenant_id: init.tenantId, name: 'operator' })

    // A club administrator's browser on the operator page never gets a register answer. The club's own status
    // (`/api/pilot_register/club-status`, read by the pilot banner on every backend page; #995) is a club route, not
    // the register, so only the operator routes count here.
    const registerAnswers: number[] = []
    page.on('response', (response) => {
      if (new URL(response.url()).pathname.startsWith('/api/pilot_register/pilots')) {
        registerAnswers.push(response.status())
      }
    })
    await signInBrowser(page, request, clubA, clubA.adminUserId, clubA.tenant.email)
    await page.goto('/backend/operator/pilots')
    await page.waitForLoadState('networkidle')
    expect(registerAnswers.filter((status) => status < 400)).toEqual([])
    await expect(page.getByTestId('pilot-not-counted')).toHaveCount(0)
  } finally {
    if (cliClub) await removeCliClub(request, cliClub)
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
