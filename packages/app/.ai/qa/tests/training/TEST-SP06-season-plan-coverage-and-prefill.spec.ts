import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { seedAgeCategories } from '../_fixtures/groups'
import { outlineContent, seedInspectionMonth } from '../_fixtures/inspection'
import { changeGroup, createWeek, mondayOf, readPlan, updateWeek, type PlanCounts } from '../_fixtures/plan'
import { uiText } from '../_fixtures/ui-text'

// Season plan and inspection pack spec TEST-SP06 (*Plan coverage*, *Season plan week* → *Link to an outline of another
// group*; design choices 4 and 7; #2027). The inspection pack's month of Żaki (four weekly sessions: an own copy, a
// session covered by the series outline, a cancelled one, an own copy with its topic; plus an extra training without an
// outline): each week of the month counts its non-cancelled sessions and those with an outline, the cancelled one
// neither way. A week links the series outline of Żaki; an own outline of no group and an outline of the pool group
// answer 422 `outline_not_in_group`. On the phone, "New outline for this week" opens the outline form with the week's
// theme as topic, its goal and Żaki's age category; the saved outline belongs to Żaki, so a week may link it.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP06 each plan week shows its outline coverage and prefills a new outline', async ({ page, request }) => {
  test.setTimeout(360_000)
  const club = await createClub(request, 'test-sp06')
  try {
    const seeded = await seedInspectionMonth(request, club)
    const { family, month } = seeded
    const admin = club.adminToken
    const coordinator = family.academyCoordinator.token

    // Żaki get an age category (the prefill reads it from the group).
    expect(seedAgeCategories(club)).toEqual({ created: true })
    const options = await call<{ items?: { id: string; label: string }[] }>(
      request,
      'GET',
      '/api/groups/options/age-categories',
      admin,
    )
    const category = options.body?.items?.at(0)
    if (!category) throw new Error('[test] no age category')
    await changeGroup(request, admin, family.zaki, { ageCategoryEntryId: category.id })

    // --- Coverage per week of the month ---
    const from = `${month}-01`
    const [year, monthIndex] = month.split('-').map(Number)
    const to = new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10)
    const plan = await readPlan(request, admin, { groupId: family.zaki, from, to })
    expect(plan.status, JSON.stringify(plan.body)).toBe(200)
    expect(plan.body?.group?.ageCategory).toBe(category.label)
    const [s1, s2, s3, s4] = seeded.sessions
    const expected = new Map<string, PlanCounts>()
    const add = (date: string, kind: 'covered' | 'missing' | 'cancelled') => {
      const monday = mondayOf(date)
      const counts = expected.get(monday) ?? { sessions: 0, covered: 0, missing: 0, cancelled: 0 }
      if (kind === 'cancelled') counts.cancelled += 1
      else {
        counts.sessions += 1
        counts[kind] += 1
      }
      expected.set(monday, counts)
    }
    add(s1.occurrenceDate, 'covered')
    add(s2.occurrenceDate, 'covered')
    add(s3.occurrenceDate, 'cancelled')
    add(s4.occurrenceDate, 'covered')
    add(seeded.extra.occurrenceDate, 'missing')
    for (const [monday, counts] of expected) {
      expect(plan.body?.weeks.find((week) => week.weekStart === monday)?.counts, monday).toEqual(counts)
    }
    const totals = (plan.body?.weeks ?? []).reduce(
      (sum, week) => ({
        sessions: sum.sessions + week.counts.sessions,
        covered: sum.covered + week.counts.covered,
        cancelled: sum.cancelled + week.counts.cancelled,
      }),
      { sessions: 0, covered: 0, cancelled: 0 },
    )
    expect(totals).toEqual({ sessions: 4, covered: 3, cancelled: 1 })

    // --- Links: the series outline of Żaki is accepted; outlines of no group or another group are refused ---
    const theme = 'Rondo i utrzymanie piłki'
    const goal = 'Szybkie podania pod presją'
    // The coordinator reads only under the default setting.
    const week = await createWeek(request, coordinator, {
      groupId: family.zaki,
      weekStart: s2.occurrenceDate,
      theme: 'Tydzień serii',
      outlineId: seeded.seriesOutlineId,
    })
    expect(week.status, JSON.stringify(week.body)).toBe(403)
    const linked = await createWeek(request, family.coach.token, {
      groupId: family.zaki,
      weekStart: s2.occurrenceDate,
      theme,
      goal,
      outlineId: seeded.seriesOutlineId,
    })
    expect(linked.status, JSON.stringify(linked.body)).toBe(201)
    const withLink = await readPlan(request, admin, { groupId: family.zaki, from, to })
    expect(
      withLink.body?.weeks.find((entry) => entry.weekStart === mondayOf(s2.occurrenceDate))?.plan?.outline,
    ).toEqual({
      id: seeded.seriesOutlineId,
      topic: seeded.seriesTopic,
    })
    const own = await call<{ id?: string }>(request, 'POST', '/api/training/outlines', family.coach.token, {
      data: outlineContent('Mój konspekt bez grupy'),
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)
    const pool = await call<{ id?: string }>(request, 'POST', '/api/training/outlines', admin, {
      data: { ...outlineContent('Konspekt basenu'), groupId: family.poolGroup },
    })
    expect(pool.status, JSON.stringify(pool.body)).toBe(201)
    for (const outlineId of [String(own.body?.id), String(pool.body?.id)]) {
      const refused = await createWeek(request, family.coach.token, {
        groupId: family.zaki,
        weekStart: s4.occurrenceDate,
        theme: 'Obcy konspekt',
        outlineId,
      })
      expect(refused.status, JSON.stringify(refused.body)).toBe(422)
      expect(refused.body?.code).toBe('outline_not_in_group')
    }

    // --- The phone: "New outline for this week" prefills the form; the saved outline belongs to Żaki ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    // The month's weeks lie within the default window (the current week and the next 11).
    await page.goto(`/club/training/plan?groupId=${family.zaki}`)
    const card = page.locator(`[data-testid="training-plan-week"][data-week-start="${mondayOf(s2.occurrenceDate)}"]`)
    await expect(card.getByTestId('training-plan-coverage')).toHaveText(
      uiText('training.plan.coverage', {
        params: {
          covered: expected.get(mondayOf(s2.occurrenceDate))?.covered ?? 0,
          sessions: expected.get(mondayOf(s2.occurrenceDate))?.sessions ?? 0,
        },
        exact: true,
      }),
    )
    await expect(card.getByTestId('training-plan-week-outline')).toHaveText(seeded.seriesTopic)
    await card.getByTestId('training-plan-new-outline').click()
    await expect(page).toHaveURL(new RegExp(`/club/training/outlines/new\\?groupId=${family.zaki}`))
    await expect(page.getByTestId('training-outline-topic')).toHaveValue(theme)
    await expect(page.getByTestId('training-outline-goal')).toHaveValue(goal)
    await expect(page.getByTestId('training-outline-age')).toHaveValue(category.label)
    await page.getByRole('button', { name: uiText('training.editor.save', { exact: true }) }).click()
    await expect(page).toHaveURL(/\/club\/training\/outlines\/[0-9a-f-]{36}$/)
    const createdId = new URL(page.url()).pathname.split('/').at(-1) ?? ''
    const relinked = await updateWeek(
      request,
      admin,
      String(linked.body?.id),
      { outlineId: createdId },
      String(linked.body?.updatedAt),
    )
    expect(relinked.status, JSON.stringify(relinked.body)).toBe(200)
  } finally {
    await club.cleanup()
  }
})
