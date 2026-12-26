import { expect, test } from '@playwright/test'
import { createActivity } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createGroup } from '../_fixtures/groups'
import { createWeek, mondayOf, plusDays, readOverview } from '../_fixtures/plan'

// Season plan and inspection pack spec TEST-SP07 (*Coordinator overview*; #2027). In the TEST-008 family's club, with a
// second team in the pool section: the academy coordinator's overview lists Żaki only, the pool coordinator's the pool
// team only, the club administrator's both; each group shows the current week and the next four, "planned" for the
// week the coach planned and "no plan" for the others, and "x of y outlines" (a one-off training of next week without
// an outline: 0 of 1). Naming a section the caller does not coordinate answers 404, a coach alone gets no groups. The
// overview page lists the group with its five weeks.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP07 the coordinator overview shows five weeks of the own sections teams', async ({ page, request }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp07')
  try {
    const family = await familyFor(request, club)
    const poolTeam = await createGroup(request, club.adminToken, {
      sectionId: family.pool,
      name: 'Pływacy – drużyna',
      kind: 'team',
    })
    const today = calendarDate(0)
    const mondays = [0, 1, 2, 3, 4].map((offset) => plusDays(mondayOf(today), offset * 7))
    const planned = await createWeek(request, family.coach.token, {
      groupId: family.zaki,
      weekStart: today,
      theme: 'Ten tydzień',
    })
    expect(planned.status, JSON.stringify(planned.body)).toBe(201)
    const nextWeekDay = plusDays(mondays[1], 2)
    await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening bez konspektu',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: nextWeekDay,
      startTime: '17:00',
      endTime: '18:00',
    })

    // --- The academy coordinator: Żaki, five weeks ---
    const academy = await readOverview(request, family.academyCoordinator.token)
    expect(academy.status, JSON.stringify(academy.body)).toBe(200)
    expect(academy.body?.weeks).toEqual(mondays)
    expect(academy.body?.groups.map((group) => group.id)).toEqual([family.zaki])
    const zaki = academy.body?.groups[0]
    expect(zaki?.weeks.map((week) => week.planned)).toEqual([true, false, false, false, false])
    expect(zaki?.weeks[1].counts).toEqual({ sessions: 1, covered: 0, missing: 1, cancelled: 0 })

    // --- The pool coordinator, the administrator, a section filter, a coach ---
    const pool = await readOverview(request, family.poolCoordinator.token)
    expect(pool.body?.groups.map((group) => group.id)).toEqual([poolTeam])
    const admin = await readOverview(request, club.adminToken)
    expect(admin.body?.groups.map((group) => group.id).sort()).toEqual([family.zaki, poolTeam].sort())
    const filtered = await readOverview(request, club.adminToken, family.pool)
    expect(filtered.body?.groups.map((group) => group.id)).toEqual([poolTeam])
    const ownSection = await readOverview(request, family.academyCoordinator.token, family.academy)
    expect(ownSection.body?.groups.map((group) => group.id)).toEqual([family.zaki])
    const otherSection = await readOverview(request, family.academyCoordinator.token, family.pool)
    expect(otherSection.status).toBe(404)
    expect(otherSection.body?.code).toBe('group_not_in_scope')
    const coach = await readOverview(request, family.coach.token)
    expect(coach.status).toBe(200)
    expect(coach.body?.groups).toEqual([])
    expect((await readOverview(request, family.guardian.token)).status).toBe(403)

    // --- The overview page ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.academyCoordinator.userId, family.academyCoordinator.email)
    await page.goto('/club/training/plan')
    await page.getByTestId('training-plan-overview-link').click()
    await expect(page).toHaveURL(/\/club\/training\/plan\/overview$/)
    const group = page.locator(`[data-testid="training-plan-overview-group"][data-group-id="${family.zaki}"]`)
    await expect(group.getByTestId('training-plan-overview-week')).toHaveCount(5)
    await expect(group.getByTestId('training-plan-overview-week').first()).toHaveAttribute('data-planned', 'yes')
    await expect(group.getByTestId('training-plan-overview-week').nth(1)).toHaveAttribute('data-planned', 'no')
  } finally {
    await club.cleanup()
  }
})
