import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { birthDateTurning, calendarDate, call, createClub, createPerson } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { guardianMedicalConsent, personVersion, putMedical } from '../_fixtures/medical'
import { createGuardianship } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1575 (M-23 groups list, D-031 §3): each team card on `/club/groups` shows "{n} medicals to renew" — the active
// participants whose medical certificate is red (missing, passed) or orange (under a month left), counted on the server
// through `people.medicalStatus` (`GET /api/groups/groups?includeMedicals=true`). A team with valid certificates and a
// class group show no badge; a coach sees only the groups they coach; a coordinator's read is audited (ids only).
test.describe.configure({ timeout: 420_000 })

type ListItem = { id: string; kind: string; medicalsToRenew?: number | null }

/** Collects every 403 the page receives, so a refused read can never hide behind a quiet UI. */
function forbiddenResponses(page: Page): string[] {
  const found: string[] = []
  page.on('response', (response) => {
    if (response.status() === 403) found.push(response.url())
  })
  return found
}

async function listGroups(request: APIRequestContext, token: string, query: string): Promise<ListItem[]> {
  const read = await call<{ items?: ListItem[] }>(request, 'GET', `/api/groups/groups?isActive=true&${query}`, token)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return read.body?.items ?? []
}

async function setMedical(request: APIRequestContext, adminToken: string, personId: string, validUntil: string) {
  const saved = await putMedical(
    request,
    adminToken,
    personId,
    validUntil,
    await personVersion(request, adminToken, personId),
  )
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
}

test('ISSUE-1575 each team card shows its medicals to renew; valid teams and class groups show none', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'issue-1575')
  try {
    const admin = club.adminToken
    const family = await familyFor(request, club)
    const younger = family.younger.personId
    const elder = family.elder.personId
    // Żaki: the elder's certificate passed, the other family's child has none (both red), the younger's ends in ten
    // days (orange) → 3. The younger is also in the pool class group, which never shows a count.
    await guardianMedicalConsent(request, family.guardian.token, younger, true)
    await guardianMedicalConsent(request, family.guardian.token, elder, true)
    await setMedical(request, admin, younger, calendarDate(10))
    await setMedical(request, admin, elder, calendarDate(-1))

    // Orliki: a team of the same section whose only player holds a valid certificate → no badge.
    const orliki = await createGroup(request, admin, { sectionId: family.academy, name: 'Orliki', kind: 'team' })
    const valid = await createPerson(request, admin, {
      firstName: 'Zosia',
      lastName: 'Kowalska',
      birthDate: birthDateTurning(10),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: family.guardian.personId,
      wardPersonId: valid,
      isPrimaryPayer: true,
      consents: { regulations: true },
      validFrom: calendarDate(-30),
    })
    await guardianMedicalConsent(request, family.guardian.token, valid, true)
    await setMedical(request, admin, valid, calendarDate(200))
    await addMembership(request, admin, {
      groupId: orliki,
      personId: valid,
      role: 'participant',
      validFrom: calendarDate(-30),
    })

    // The API: the count only on request, null for a class group, and nothing for a caller without the feature.
    const adminList = await listGroups(request, admin, 'includeMedicals=true')
    const byId = new Map(adminList.map((item) => [item.id, item]))
    expect(byId.get(family.zaki)?.medicalsToRenew).toBe(3)
    expect(byId.get(orliki)?.medicalsToRenew).toBe(0)
    expect(byId.get(family.poolGroup)?.medicalsToRenew).toBeNull()
    const plain = await listGroups(request, admin, '')
    expect(plain.every((item) => item.medicalsToRenew === undefined)).toBe(true)

    const forbidden = forbiddenResponses(page)
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const card = (groupId: string) => page.locator(`[data-testid="club-group"][data-group-id="${groupId}"]`)
    const badge = (groupId: string) => card(groupId).getByTestId('club-group-medicals')

    // --- The coordinator of the academy: Żaki 3, Orliki none --------------------------------------------------------
    await signInBrowser(page, request, club, family.academyCoordinator.userId, family.academyCoordinator.email)
    await page.goto('/club/groups')
    await expect(card(family.zaki)).toBeVisible()
    await expect(card(orliki)).toBeVisible()
    await expect(badge(family.zaki)).toHaveAttribute('data-count', '3')
    await expect(badge(family.zaki)).toHaveText(
      // "3" takes the `few` form in Polish and `other` in English; the `few` key holds both texts.
      uiText('groups.club.medical.toRenew.few', { exact: true, params: { count: '3' } }),
    )
    await expect(badge(orliki)).toHaveCount(0)
    await expectNoPageOverflow(page, 375)
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/groups medicals to renew',
      async () => {
        await expect(badge(family.zaki)).toBeVisible()
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})

    // The coordinator's read was recorded (ids only, DPIA D-14).
    const logged = await withClient((client) =>
      client.query<{ acting_role: string; resource_ids: string[] }>(
        `select acting_role, resource_ids::text[] as resource_ids from people_data_export_log
          where tenant_id = $1 and organization_id = $2 and purpose = 'medical_status_read'`,
        [club.tenant.tenantId, club.tenant.organizationId],
      ),
    )
    expect(
      logged.rows.some(
        (row) =>
          row.acting_role === 'coordinator' && row.resource_ids.includes(elder) && row.resource_ids.includes(valid),
      ),
    ).toBe(true)

    // --- The coach of Żaki sees only Żaki, with its count ----------------------------------------------------------
    await switchBrowserUser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club/groups')
    await expect(badge(family.zaki)).toHaveAttribute('data-count', '3')
    await expect(card(orliki)).toHaveCount(0)
    await expect(card(family.poolGroup)).toHaveCount(0)

    // --- The pool instructor: a class group never shows a count, though the younger's certificate is orange -------
    await switchBrowserUser(page, request, club, family.instructor.userId, family.instructor.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club/groups')
    await expect(card(family.poolGroup)).toBeVisible()
    await expect(badge(family.poolGroup)).toHaveCount(0)
    await expect(page.getByTestId('club-group-medicals')).toHaveCount(0)

    expect(forbidden).toEqual([])
  } finally {
    await club.cleanup()
  }
})
