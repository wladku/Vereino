import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { packUrl, seedInspectionMonth, type PackBody } from '../_fixtures/inspection'

// Season plan and inspection pack spec TEST-SP02 (*Pack scope*: a coach sees only the groups they coach, a coordinator
// only the groups of their sections, the club administrator every group; any other group answers 404, a role without
// `training.inspection.view` 403; #2026). In the TEST-008 family's club: the coach of Żaki and the academy coordinator
// read Żaki's pack; the pool instructor and the pool coordinator get 404 `group_not_in_scope` for it and see only the
// pool group in their picker; the administrator reads both groups; a guardian (no feature) gets 403; an unknown group
// id answers 404 like another coach's group.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP02 the inspection pack shows each role only the groups it coaches or coordinates', async ({ request }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp02')
  try {
    const { family, month } = await seedInspectionMonth(request, club)
    const pack = (token: string, groupId: string | null) =>
      call<PackBody & { code?: string }>(request, 'GET', packUrl(groupId, month), token)

    // --- The coach of Żaki and the academy coordinator: Żaki only ---
    for (const token of [family.coach.token, family.academyCoordinator.token]) {
      const own = await pack(token, family.zaki)
      expect(own.status, JSON.stringify(own.body)).toBe(200)
      expect(own.body?.counts).toEqual({ sessions: 4, covered: 3, missing: 1, cancelled: 1 })
      expect(own.body?.groups.map((group) => group.id)).toEqual([family.zaki])
      const other = await pack(token, family.poolGroup)
      expect(other.status, JSON.stringify(other.body)).toBe(404)
      expect(other.body?.code).toBe('group_not_in_scope')
    }

    // --- The pool instructor and the pool coordinator: the pool group only; Żaki answers 404 ---
    for (const token of [family.instructor.token, family.poolCoordinator.token]) {
      const zaki = await pack(token, family.zaki)
      expect(zaki.status, JSON.stringify(zaki.body)).toBe(404)
      expect(zaki.body?.code).toBe('group_not_in_scope')
      const own = await pack(token, null)
      expect(own.status, JSON.stringify(own.body)).toBe(200)
      expect(own.body?.groups.map((group) => group.id)).toEqual([family.poolGroup])
      expect(own.body?.group?.id).toBe(family.poolGroup)
    }

    // --- The club administrator: every group ---
    const admin = await pack(club.adminToken, family.zaki)
    expect(admin.status, JSON.stringify(admin.body)).toBe(200)
    expect(admin.body?.counts.covered).toBe(3)
    expect(admin.body?.groups.map((group) => group.id)).toEqual(expect.arrayContaining([family.zaki, family.poolGroup]))

    // --- An unknown group answers like another coach's group ---
    const unknown = await pack(family.coach.token, '00000000-0000-4000-8000-000000000000')
    expect(unknown.status).toBe(404)
    expect(unknown.body?.code).toBe('group_not_in_scope')

    // --- A role without `training.inspection.view`: 403 ---
    const guardian = await pack(family.guardian.token, family.zaki)
    expect(guardian.status, JSON.stringify(guardian.body)).toBe(403)
    const guardianDefault = await pack(family.guardian.token, null)
    expect(guardianDefault.status).toBe(403)
  } finally {
    await club.cleanup()
  }
})
