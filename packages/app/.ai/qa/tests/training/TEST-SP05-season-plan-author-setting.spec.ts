import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createWeek, mondayOf, plusDays, readPlan, setPlanAuthor, updateWeek } from '../_fixtures/plan'

// Season plan and inspection pack spec TEST-SP05 (*Season plan week* → *Coach writes the plan (default club setting)*,
// *Coordinator mode*, *Administrator*; design choices 1 and 5; AF-2; #2027). In the TEST-008 family's club: the setting
// reads `coach` by default; the coach of Żaki writes, the academy coordinator reads (`canWrite` false) and gets 403
// `plan_forbidden_by_setting`, the club administrator writes. After the administrator switches the setting to
// `coordinator`, the coordinator writes and changes the coach's week, the coach reads and gets 403, the administrator
// still writes; the coach's page shows the "coordinator writes the plan" banner and no edit button. A coach of another
// group (the pool instructor) gets 404 for Żaki under either setting.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP05 the club setting decides whether the coach or the coordinator writes the plan', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp05')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const coordinator = family.academyCoordinator.token
    const first = mondayOf(calendarDate(7))
    const week = (offset: number) => plusDays(first, offset * 7)

    // --- Default `coach` ---
    const settings = await call<{ trainingPlanAuthor?: string }>(
      request,
      'GET',
      '/api/club_core/settings',
      club.adminToken,
    )
    expect(settings.body?.trainingPlanAuthor).toBe('coach')
    const byCoach = await createWeek(request, coach, {
      groupId: family.zaki,
      weekStart: week(0),
      theme: 'Trener pisze',
    })
    expect(byCoach.status, JSON.stringify(byCoach.body)).toBe(201)
    const refused = await createWeek(request, coordinator, {
      groupId: family.zaki,
      weekStart: week(1),
      theme: 'Koordynator pisze',
    })
    expect(refused.status, JSON.stringify(refused.body)).toBe(403)
    expect(refused.body?.code).toBe('plan_forbidden_by_setting')
    const coordinatorView = await readPlan(request, coordinator, { groupId: family.zaki })
    expect(coordinatorView.status).toBe(200)
    expect(coordinatorView.body).toMatchObject({ author: 'coach', canWrite: false })
    expect(coordinatorView.body?.weeks.find((entry) => entry.weekStart === week(0))?.plan?.theme).toBe('Trener pisze')
    expect((await readPlan(request, coach, { groupId: family.zaki })).body?.canWrite).toBe(true)
    const byAdmin = await createWeek(request, club.adminToken, {
      groupId: family.zaki,
      weekStart: week(2),
      theme: 'Administrator pisze',
    })
    expect(byAdmin.status, JSON.stringify(byAdmin.body)).toBe(201)
    const foreign = await createWeek(request, family.instructor.token, {
      groupId: family.zaki,
      weekStart: week(3),
      theme: 'Obcy trener',
    })
    expect(foreign.status).toBe(404)
    expect(foreign.body?.code).toBe('group_not_in_scope')

    // --- `coordinator` ---
    await setPlanAuthor(request, club.adminToken, 'coordinator')
    const byCoordinator = await createWeek(request, coordinator, {
      groupId: family.zaki,
      weekStart: week(1),
      theme: 'Koordynator pisze',
    })
    expect(byCoordinator.status, JSON.stringify(byCoordinator.body)).toBe(201)
    const coachRefused = await createWeek(request, coach, { groupId: family.zaki, weekStart: week(3), theme: 'Trener' })
    expect(coachRefused.status).toBe(403)
    expect(coachRefused.body?.code).toBe('plan_forbidden_by_setting')
    const coachChange = await updateWeek(
      request,
      coach,
      String(byCoach.body?.id),
      { theme: 'Zmiana trenera' },
      String(byCoach.body?.updatedAt),
    )
    expect(coachChange.status).toBe(403)
    expect(coachChange.body?.code).toBe('plan_forbidden_by_setting')
    const coordinatorChange = await updateWeek(
      request,
      coordinator,
      String(byCoach.body?.id),
      { theme: 'Zmiana koordynatora' },
      String(byCoach.body?.updatedAt),
    )
    expect(coordinatorChange.status, JSON.stringify(coordinatorChange.body)).toBe(200)
    expect((await readPlan(request, coach, { groupId: family.zaki })).body).toMatchObject({
      author: 'coordinator',
      canWrite: false,
    })
    expect((await readPlan(request, coordinator, { groupId: family.zaki })).body?.canWrite).toBe(true)
    const adminAgain = await createWeek(request, club.adminToken, {
      groupId: family.zaki,
      weekStart: week(4),
      theme: 'Administrator nadal pisze',
    })
    expect(adminAgain.status).toBe(201)
    expect(
      (await createWeek(request, family.instructor.token, { groupId: family.zaki, weekStart: week(5), theme: 'Obcy' }))
        .status,
    ).toBe(404)

    // --- The coach's page: the banner, no edit or add button, "New outline for this week" stays ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/training/plan?groupId=${family.zaki}`)
    await expect(page.getByTestId('training-plan-read-only')).toBeVisible()
    const card = page.locator(`[data-testid="training-plan-week"][data-week-start="${week(0)}"]`)
    await expect(card.getByTestId('training-plan-week-theme')).toHaveText('Zmiana koordynatora')
    await expect(card.getByTestId('training-plan-new-outline')).toBeVisible()
    await expect(page.getByTestId('training-plan-edit')).toHaveCount(0)
    await expect(page.getByTestId('training-plan-add')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
