import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { createSeason } from '../_fixtures/groups'
import { changeGroup, createWeek, mondayOf, plusDays, readPlan } from '../_fixtures/plan'

// Season plan and inspection pack spec TEST-SP14 (*Season plan week* → *Group without a season*, *Group with a season*;
// #2027). Żaki without a season: the plan read without dates covers the current week and the next 11. With a season:
// the weeks from the season's first to its last day (widened to whole weeks). After Żaki move to the next season, the
// default window is the new season's and the week planned in the old one is still there when read by its dates. A
// window that runs backwards or is wider than 60 weeks answers 400.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP14 the plan window follows the season of the group, and a season change keeps the weeks', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp14')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate(0)

    // --- Without a season: the current week and the next 11 ---
    const plain = await readPlan(request, admin, { groupId: family.zaki })
    expect(plain.status, JSON.stringify(plain.body)).toBe(200)
    expect(plain.body?.group?.season).toBeNull()
    expect(plain.body?.from).toBe(mondayOf(today))
    expect(plain.body?.to).toBe(plusDays(mondayOf(today), 83))
    expect(plain.body?.weeks).toHaveLength(12)

    // --- With a season: its weeks ---
    const current = { startsOn: calendarDate(-30), endsOn: calendarDate(150) }
    const seasonId = await createSeason(request, admin, { name: 'Sezon bieżący', ...current })
    await changeGroup(request, admin, family.zaki, { seasonId })
    const seasonal = await readPlan(request, admin, { groupId: family.zaki })
    expect(seasonal.body?.group?.season).toEqual(current)
    expect(seasonal.body?.from).toBe(mondayOf(current.startsOn))
    expect(seasonal.body?.to).toBe(plusDays(mondayOf(current.endsOn), 6))
    const weeks = seasonal.body?.weeks ?? []
    expect(weeks[0]?.weekStart).toBe(mondayOf(current.startsOn))
    expect(weeks.at(-1)?.weekStart).toBe(mondayOf(current.endsOn))
    const planned = await createWeek(request, family.coach.token, {
      groupId: family.zaki,
      weekStart: calendarDate(14),
      theme: 'Tydzień starego sezonu',
    })
    expect(planned.status, JSON.stringify(planned.body)).toBe(201)

    // --- A season change keeps the rows by date ---
    const next = { startsOn: calendarDate(200), endsOn: calendarDate(400) }
    const nextId = await createSeason(request, admin, { name: 'Sezon następny', ...next })
    await changeGroup(request, admin, family.zaki, { seasonId: nextId })
    const moved = await readPlan(request, admin, { groupId: family.zaki })
    expect(moved.body?.group?.season).toEqual(next)
    expect(moved.body?.from).toBe(mondayOf(next.startsOn))
    expect(moved.body?.weeks.some((week) => week.plan !== null)).toBe(false)
    const byDates = await readPlan(request, admin, {
      groupId: family.zaki,
      from: calendarDate(0),
      to: calendarDate(28),
    })
    expect(byDates.status, JSON.stringify(byDates.body)).toBe(200)
    expect(byDates.body?.weeks.find((week) => week.weekStart === mondayOf(calendarDate(14)))?.plan?.theme).toBe(
      'Tydzień starego sezonu',
    )

    // --- Refused windows ---
    expect((await readPlan(request, admin, { groupId: family.zaki, from: calendarDate(30), to: today })).status).toBe(
      400,
    )
    expect(
      (await readPlan(request, admin, { groupId: family.zaki, from: today, to: calendarDate(60 * 7 + 7) })).status,
    ).toBe(400)
  } finally {
    await club.cleanup()
  }
})
