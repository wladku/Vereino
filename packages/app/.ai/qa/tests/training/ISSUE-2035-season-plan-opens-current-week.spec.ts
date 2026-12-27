import { expect, test, type Locator, type Page } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, createSeason } from '../_fixtures/groups'
import { changeGroup, mondayOf, readPlan } from '../_fixtures/plan'
import { uiText } from '../_fixtures/ui-text'

// #2035: the season plan opens at the current week. In the TEST-008 family's club the coach of Żaki also coaches
// Orliki; both teams play a season that started four months ago, Skrzaty one that starts next month. On the phone
// (375 px) the plan of Żaki opens with the current week's card in view, below the sticky top bar and marked "This
// week"; saving that week does not move the page; switching to Orliki shows Orliki's current week; switching to
// Skrzaty, whose season has not started, opens at the top. The read names the club's current week.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

function weekCard(page: Page, monday: string): Locator {
  return page.locator(`[data-testid="training-plan-week"][data-week-start="${monday}"]`)
}

/** The card is in the viewport and its top is not covered (by the sticky top bar or anything else). */
async function expectUncovered(card: Locator) {
  await expect(card).toBeInViewport()
  const uncovered = await card.evaluate((element) => {
    const box = element.getBoundingClientRect()
    if (box.top < 0) return false
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 8)
    return hit !== null && element.contains(hit)
  })
  expect(uncovered).toBe(true)
}

test('ISSUE-2035 the season plan opens at the current week of the team', async ({ page, request }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2035')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate(0)
    const current = mondayOf(today)

    const running = await createSeason(request, admin, {
      name: 'Sezon trwający',
      startsOn: calendarDate(-120),
      endsOn: calendarDate(150),
    })
    const upcoming = await createSeason(request, admin, {
      name: 'Sezon przyszły',
      startsOn: calendarDate(30),
      endsOn: calendarDate(250),
    })
    await changeGroup(request, admin, family.zaki, { seasonId: running })
    const orliki = await createGroup(request, admin, { sectionId: family.academy, name: 'Orliki', kind: 'team' })
    await changeGroup(request, admin, orliki, { seasonId: running })
    const skrzaty = await createGroup(request, admin, { sectionId: family.academy, name: 'Skrzaty', kind: 'team' })
    await changeGroup(request, admin, skrzaty, { seasonId: upcoming })
    for (const groupId of [orliki, skrzaty]) {
      await addMembership(request, admin, {
        groupId,
        personId: family.coach.personId,
        role: 'coach',
        validFrom: calendarDate(-30),
      })
    }

    // --- The read names the club's current week ---
    const read = await readPlan(request, family.coach.token, { groupId: family.zaki })
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body?.currentWeekStart).toBe(current)
    expect(read.body?.weeks[0]?.weekStart).not.toBe(current)

    // --- 375 px: Żaki open at the current week, marked with text, below the top bar ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/training/plan?groupId=${family.zaki}`)
    const card = weekCard(page, current)
    await expect(card).toHaveAttribute('data-current', 'yes')
    await expect(card.getByTestId('training-plan-current-week')).toHaveText(
      uiText('training.plan.currentWeek', { exact: true }),
    )
    await expect(page.getByTestId('training-plan-current-week')).toHaveCount(1)
    await expectUncovered(card)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    // The focus is not moved to the card.
    expect(await card.evaluate((element) => element.contains(document.activeElement))).toBe(false)
    // Earlier weeks stay in the list, above it.
    await expect(page.getByTestId('training-plan-week').first()).toHaveAttribute(
      'data-week-start',
      String(read.body?.weeks[0]?.weekStart),
    )

    // --- Saving the current week does not move the page ---
    await card.getByTestId('training-plan-add').click()
    await card.getByTestId('training-plan-theme').fill('Gra kombinacyjna')
    const before = await page.evaluate(() => window.scrollY)
    await card.getByTestId('training-plan-save').click()
    await expect(card).toHaveAttribute('data-planned', 'yes')
    await expect(card.getByTestId('training-plan-week-theme')).toHaveText('Gra kombinacyjna')
    await expect(card).toBeInViewport()
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(80)

    // --- Another team: its current week is shown as well ---
    await page.getByTestId('training-plan-group').selectOption(orliki)
    await expect(page).toHaveURL(new RegExp(`groupId=${orliki}`))
    await expect(page.getByTestId('training-plan-group')).toHaveValue(orliki)
    const orlikiCard = weekCard(page, current)
    await expect(orlikiCard).toHaveAttribute('data-planned', 'no')
    await expectUncovered(orlikiCard)

    // --- A season that has not started: the page opens at the top ---
    await page.getByTestId('training-plan-group').selectOption(skrzaty)
    await expect(page).toHaveURL(new RegExp(`groupId=${skrzaty}`))
    await expect(page.getByTestId('training-plan-group')).toHaveValue(skrzaty)
    await expect(page.getByTestId('training-plan-week').first()).toHaveAttribute(
      'data-week-start',
      mondayOf(calendarDate(30)),
    )
    await expect(page.getByTestId('training-plan-current-week')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await page.goto(`/club/training/plan?groupId=${skrzaty}`)
    await expect(page.getByTestId('training-plan-week').first()).toBeInViewport()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  } finally {
    await club.cleanup()
  }
})
