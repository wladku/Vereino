import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { getMe, updateClubSettings } from '../_fixtures/members'
import { certifyClub, szspSessions } from '../_fixtures/szsp'
import { uiText } from '../_fixtures/ui-text'

// SZSP copy view spec TEST-SZ01 (REQ-SZ01, REQ-SZ11, J-SZ01; #1020): the club administrator sets the PZPN certification
// level and the school sections through the API and the settings form, the member profile exposes them, a stale save
// answers 409, an unknown level 400 and another club's section 404; a team of a school section gets the "Do SZSP"
// list, a group of another section and a club without a level get 404 `szsp_not_enabled` and the PZPN page shows the
// CSV downloads only. A club with one section ticks it when the level is turned on.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Settings = { pzpnCertificationLevel?: string | null; pzpnSchoolSectionIds?: string[]; updatedAt?: string }
type Profile = { club?: { pzpnLevel?: string | null; pzpnSchoolSectionIds?: string[] } }

test('TEST-SZ01 PZPN certification: level and school sections, profile, 409, 400, 404; non-school teams see nothing', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-sz01')
  const single = await createClub(request, 'test-sz01b')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()
    const period = { groupId: family.zaki, from: today, to: addDays(today, 14) }

    // Not certified: no list, nothing in the profile.
    const before = await szspSessions(request, family.coach.token, period)
    expect(before.status, JSON.stringify(before.body)).toBe(404)
    expect(before.body?.code).toBe('szsp_not_enabled')
    expect((await getMe(request, family.coach.token)).body as Profile).toMatchObject({
      club: { pzpnLevel: null, pzpnSchoolSectionIds: [] },
    })

    // Bronze, the academy only.
    const stale = (await call<Settings>(request, 'GET', '/api/club_core/settings', admin)).body?.updatedAt
    await certifyClub(request, club, 'bronze', [family.academy])
    const settings = await call<Settings>(request, 'GET', '/api/club_core/settings', admin)
    expect(settings.body).toMatchObject({ pzpnCertificationLevel: 'bronze', pzpnSchoolSectionIds: [family.academy] })
    expect((await getMe(request, family.coach.token)).body as Profile).toMatchObject({
      club: { pzpnLevel: 'bronze', pzpnSchoolSectionIds: [family.academy] },
    })

    // A save on the version read before → 409; an unknown level → 400; a section of no club → 404.
    const conflict = await call<{ code?: string }>(request, 'PUT', '/api/club_core/settings', admin, {
      data: { pzpnCertificationLevel: 'gold' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(stale) },
    })
    expect(conflict.status, JSON.stringify(conflict.body)).toBe(409)
    const badLevel = await updateClubSettings(request, admin, { pzpnCertificationLevel: 'platinum' })
    expect(badLevel.status, JSON.stringify(badLevel.body)).toBe(400)
    expect(badLevel.body?.code).toBe('pzpn_level_invalid')
    const badSection = await updateClubSettings(request, admin, { pzpnSchoolSectionIds: [randomUUID()] })
    expect(badSection.status, JSON.stringify(badSection.body)).toBe(404)
    expect(badSection.body?.code).toBe('section_not_found')

    // The school team has the list; the pool group (another section, a class group) does not.
    const list = await szspSessions(request, family.coach.token, period)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    expect(list.body?.level).toBe('bronze')
    const pool = await szspSessions(request, family.instructor.token, { ...period, groupId: family.poolGroup })
    expect(pool.status, JSON.stringify(pool.body)).toBe(404)
    expect(pool.body?.code).toBe('szsp_not_enabled')
    const tooLong = await szspSessions(request, family.coach.token, { ...period, to: addDays(today, 92) })
    expect(tooLong.status, JSON.stringify(tooLong.body)).toBe(400)
    expect(tooLong.body?.code).toBe('szsp_period_invalid')

    // A club with one section: turning the level on ticks it.
    const onlySection = await createStructure(request, single.adminToken, 'sections', { name: 'Piłka nożna SZ01' })
    await certifyClub(request, single, 'green')
    const singleSettings = await call<Settings>(request, 'GET', '/api/club_core/settings', single.adminToken)
    expect(singleSettings.body).toMatchObject({ pzpnCertificationLevel: 'green', pzpnSchoolSectionIds: [onlySection] })

    // The settings form: the group shows the level and a tick per section; "Not certified" turns the school off.
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto('/backend/club/settings')
    const level = page.locator('[data-crud-field-id="pzpnCertificationLevel"] select')
    await expect(level).toHaveValue('bronze')
    await expect(page.locator(`[data-crud-field-id="pzpnSchoolSection_${family.academy}"]`)).toBeVisible()
    await expect(page.locator(`[data-crud-field-id="pzpnSchoolSection_${family.pool}"]`)).toBeVisible()
    await level.selectOption('none')
    await page
      .getByRole('button', { name: uiText('club_core.settings.save', { exact: true }) })
      .first()
      .click()
    await expect
      .poll(async () => ((await getMe(request, family.coach.token)).body as Profile).club?.pzpnLevel)
      .toBeNull()
    // The school sections stay stored for a later level (J-SZ01 step 4); the list is gone.
    const off = await szspSessions(request, family.coach.token, period)
    expect(off.status, JSON.stringify(off.body)).toBe(404)
    expect(off.body?.code).toBe('szsp_not_enabled')

    // The coach's PZPN page: the CSV downloads only, no list and no SZSP link.
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/reports/pzpn?groupId=${family.zaki}`)
    await expect(page.getByTestId('club-pzpn-schedule')).toBeVisible()
    await expect(page.getByTestId('club-szsp-list')).toHaveCount(0)
    await expect(page.getByTestId('club-szsp-link')).toHaveCount(0)
  } finally {
    await single.cleanup()
    await club.cleanup()
  }
})
