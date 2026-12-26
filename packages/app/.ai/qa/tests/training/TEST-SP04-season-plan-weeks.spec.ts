import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createWeek, deleteWeek, mondayOf, plusDays, readPlan, updateWeek } from '../_fixtures/plan'
import { uiText } from '../_fixtures/ui-text'

// Season plan and inspection pack spec TEST-SP04 (*Season plan week* → *Coach writes the plan*, *One row per week*;
// #2027). In the TEST-008 family's club (default setting `coach`): the coach of Żaki adds a week (any day names it, the
// row keeps its Monday), a second row for the same week answers 409 `plan_week_exists`, the week is changed with its
// lock token (none: 400, a stale one: 409) and removed, after which the week can be planned again; a short theme is
// refused, a group that is not a team answers 404 and a role without `training.plan.view` 403. On the phone (375 px)
// the coach adds a week through the form, which first lists a missing theme; the page has no blocking axe violation at
// AA in both locales and both schemes.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP04 a coach keeps one plan row per week of their team', async ({ page, request }, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp04')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const wednesday = (() => {
      const monday = mondayOf(calendarDate(14))
      return plusDays(monday, 2)
    })()
    const monday = mondayOf(wednesday)

    // --- Create: the row keeps the Monday of the week ---
    const created = await createWeek(request, coach, {
      groupId: family.zaki,
      weekStart: wednesday,
      theme: 'Prowadzenie piłki',
      goal: 'Głowa w górze przy prowadzeniu',
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.body?.weekStart).toBe(monday)
    const id = String(created.body?.id)

    // --- One row per week: a second create for the same week (another day) is refused ---
    const second = await createWeek(request, coach, { groupId: family.zaki, weekStart: monday, theme: 'Drugi plan' })
    expect(second.status, JSON.stringify(second.body)).toBe(409)
    expect(second.body?.code).toBe('plan_week_exists')

    // --- The plan shows the week ---
    const plan = await readPlan(request, coach, { groupId: family.zaki })
    expect(plan.status, JSON.stringify(plan.body)).toBe(200)
    expect(plan.body?.author).toBe('coach')
    expect(plan.body?.canWrite).toBe(true)
    const week = plan.body?.weeks.find((entry) => entry.weekStart === monday)
    expect(week?.plan).toMatchObject({ id, theme: 'Prowadzenie piłki', goal: 'Głowa w górze przy prowadzeniu' })
    expect(week?.weekEnd).toBe(plusDays(monday, 6))

    // --- Change: the lock token is required and checked ---
    expect((await updateWeek(request, coach, id, { theme: 'Bez tokenu' }, null)).status).toBe(400)
    const changed = await updateWeek(
      request,
      coach,
      id,
      { theme: 'Prowadzenie i zwody', note: 'Boisko B' },
      String(created.body?.updatedAt),
    )
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    const stale = await updateWeek(request, coach, id, { theme: 'Stara wersja' }, String(created.body?.updatedAt))
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    const short = await updateWeek(request, coach, id, { theme: 'ab' }, String(changed.body?.updatedAt))
    expect(short.status, JSON.stringify(short.body)).toBe(400)

    // --- Remove, then the week can be planned again ---
    const removed = await deleteWeek(request, coach, id, String(changed.body?.updatedAt))
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    const after = await readPlan(request, coach, { groupId: family.zaki })
    expect(after.body?.weeks.find((entry) => entry.weekStart === monday)?.plan).toBeNull()
    expect((await deleteWeek(request, coach, id, String(changed.body?.updatedAt))).status).toBe(404)
    const again = await createWeek(request, coach, { groupId: family.zaki, weekStart: monday, theme: 'Nowy plan' })
    expect(again.status, JSON.stringify(again.body)).toBe(201)

    // --- A group that is not a team, a role without the feature ---
    const pool = await createWeek(request, club.adminToken, {
      groupId: family.poolGroup,
      weekStart: monday,
      theme: 'Pływanie',
    })
    expect(pool.status, JSON.stringify(pool.body)).toBe(404)
    expect(pool.body?.code).toBe('group_not_in_scope')
    expect((await readPlan(request, club.adminToken, { groupId: family.poolGroup })).status).toBe(404)
    expect((await readPlan(request, family.guardian.token, { groupId: family.zaki })).status).toBe(403)
    expect(
      (await createWeek(request, family.guardian.token, { groupId: family.zaki, weekStart: monday, theme: 'Rodzic' }))
        .status,
    ).toBe(403)

    // --- The phone page: from the outline list to the plan; the form lists a missing theme, then saves ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto('/club/training/outlines')
    await page.getByTestId('training-plan-link').click()
    await expect(page).toHaveURL(/\/club\/training\/plan$/)
    await expect(page.getByTestId('training-plan-group')).toHaveValue(family.zaki)
    const nextWeek = page.locator(`[data-testid="training-plan-week"][data-week-start="${plusDays(monday, 7)}"]`)
    await nextWeek.getByTestId('training-plan-add').click()
    await nextWeek.getByTestId('training-plan-save').click()
    await expect(nextWeek.getByTestId('training-plan-theme')).toHaveAttribute('aria-invalid', 'true')
    await expect(nextWeek.getByTestId('training-plan-theme')).toBeFocused()
    await nextWeek.getByTestId('training-plan-theme').fill('Gra w przewadze')
    await expect(nextWeek.getByTestId('training-plan-theme')).not.toHaveAttribute('aria-invalid', 'true')
    await nextWeek.getByTestId('training-plan-goal').fill('Szukanie wolnego zawodnika')
    await nextWeek.getByTestId('training-plan-save').click()
    await expect(nextWeek).toHaveAttribute('data-planned', 'yes')
    await expect(nextWeek.getByTestId('training-plan-week-theme')).toHaveText('Gra w przewadze')
    const planned = page.locator(`[data-testid="training-plan-week"][data-week-start="${monday}"]`)
    await expect(planned.getByTestId('training-plan-week-theme')).toHaveText('Nowy plan')

    // --- 375 px, both locales, both schemes: no blocking axe violation, no horizontal overflow ---
    const ready = async () => {
      await expect(planned.getByTestId('training-plan-week-theme')).toBeVisible()
      await expect(page.getByTestId('training-plan-new-outline').first()).toBeVisible()
    }
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto(`/club/training/plan?groupId=${family.zaki}`)
      await expect(page.getByRole('heading', { name: uiText('training.plan.title', { exact: true }) })).toBeVisible()
      await prepareForAccessibilityScan(page)
      expect(await scanInColorSchemes(page, testInfo, `/club/training/plan (${locale})`, ready)).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
    }
  } finally {
    await club.cleanup()
  }
})
