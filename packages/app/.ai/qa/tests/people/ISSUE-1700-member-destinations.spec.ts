import { expect, test } from '@playwright/test'
import { createUserFixture } from '@open-mercato/core/helpers/integration/authFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, uniqueSuffix } from '../_fixtures/club'
import { setUserFeatures } from '../_fixtures/members'

// Issue #1700 (D-067 PC-4): `GET /api/people/member-destinations` lists the `/club` menu entries other modules declare
// through DI (`people.memberDestination.<id>`) for the signed-in user. The public build declares none, so it answers an
// empty list — for a club administrator and for a user linked to no person alike — and needs `people.self`. The shell
// for an unlinked user without any module entry stays the "not linked" notice (E02-S03).
type Destinations = { items: unknown[]; total: number; page: number; pageSize: number; totalPages: number }

test('ISSUE-1700 the member destinations route lists no module entry in the public build and needs people.self', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1700-destinations')
  try {
    const admin = await call<Destinations>(request, 'GET', '/api/people/member-destinations', club.adminToken)
    expect(admin.status).toBe(200)
    expect(admin.body).toEqual({ items: [], total: 0, page: 1, pageSize: 1, totalPages: 1 })
    expect(admin.response.headers()['cache-control']).toContain('no-store')

    const email = `issue-1700-${uniqueSuffix()}@example.org`
    const password = `Vereino-${uniqueSuffix()}-Aa1!`
    const userId = await createUserFixture(request, club.superToken, {
      email,
      password,
      organizationId: club.tenant.organizationId,
      roles: [club.tenant.roleId],
    })
    club.extraUserIds.push(userId)
    await setUserFeatures(request, club, userId, [])
    const refused = await call(
      request,
      'GET',
      '/api/people/member-destinations',
      await getAuthToken(request, email, password),
    )
    expect(refused.status).toBe(403)

    await setUserFeatures(request, club, userId, ['people.self'])
    const unlinked = await call<Destinations>(
      request,
      'GET',
      '/api/people/member-destinations',
      await getAuthToken(request, email, password),
    )
    expect(unlinked.status).toBe(200)
    expect(unlinked.body?.items).toEqual([])
  } finally {
    await club.cleanup()
  }
})
