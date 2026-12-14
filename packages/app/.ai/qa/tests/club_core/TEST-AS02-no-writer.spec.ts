import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { signInBrowserContext } from '../_fixtures/auth'
import { call, testEmailFor, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { childApplication, createGroup, openApplications, submitApplication } from '../_fixtures/enrolment'
import { updateClubSettings } from '../_fixtures/members'
import {
  clubAccessStateOf,
  createCliClub,
  removeCliClub,
  signInWithNewPassword,
  type CliClub,
} from '../_fixtures/pilot-register'

// TEST-AS02 (club access state spec REQ-AS05, AS-AC-05, J-AS03; #1529 phase 2): a club no writer ever wrote an access
// state for is restricted by nothing, while the restriction switch is on (the runner's app runs with
// `VEREINO_PILOT_LAPSE_RULE=on` and the allow flag, so `club_core`'s guards are registered). The club has no
// `club_core_access_states` row; its administrator reads no state, saves the club settings, opens the panel with no
// banner and never lands on `/club/lapsed`; a public section application is accepted. The switch-off case stays in
// TEST-PR09; the build without `pilot_register` is phase 2's exit gate (recorded in the PR).
test.describe.configure({ timeout: 300_000 })

async function stateRowCount(club: CliClub): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `select count(*)::text as count from club_core_access_states where tenant_id = $1`,
      [club.tenantId],
    )
    return Number(result.rows[0]?.count ?? '0')
  })
}

test('TEST-AS02 a club without an access state is restricted by nothing while the switch is on', async ({
  page,
  request,
}) => {
  const club = createCliClub('as02')
  try {
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    expect(await stateRowCount(club)).toBe(0)
    expect(await clubAccessStateOf(request, admin.token)).toBeNull()

    // A write and a read of the club administrator: no 403.
    const saved = await updateClubSettings(request, admin.token, { defaultLocale: 'pl' })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    const read = await call(request, 'GET', '/api/club_core/sections', admin.token)
    expect(read.status, JSON.stringify(read.body)).toBe(200)

    // A sessionless public intake is accepted (no `club_unavailable`).
    const sectionSlug = 'akademia'
    const sectionId = await createStructure(request, admin.token, 'sections', { name: 'Akademia AS02' })
    const groupId = await createGroup(request, admin.token, { sectionId, name: 'Żaki', kind: 'team' })
    await openApplications(request, { adminToken: admin.token } as unknown as Club, {
      clubSlug: club.slug,
      sectionId,
      sectionSlug,
      groupIds: [groupId],
    })
    const application = await submitApplication(club.slug, sectionSlug, childApplication(testEmailFor('As02')))
    expect(application.status, JSON.stringify(application.body)).toBe(202)
    expect(await stateRowCount(club)).toBe(0)

    // The panel: no banner, no message page; the message page itself sends the administrator back to `/club`.
    await signInBrowserContext(page.request, club.email, admin.password)
    await page.goto('/backend/club/settings')
    await expect(page).toHaveURL(/\/backend\/club\/settings/)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.getByTestId('pilot-register-banner')).toHaveCount(0)
    await page.goto('/club/lapsed')
    await expect(page).not.toHaveURL(/\/club\/lapsed/)
  } finally {
    await removeCliClub(request, club)
  }
})
