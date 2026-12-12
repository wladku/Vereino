import { expect, test, type Page } from '@playwright/test'
import { addDays, createActivity, juneThirtiethNextYear, nextWeekday } from '../_fixtures/activities'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import { createGroup, getGroup, updateGroup } from '../_fixtures/groups'
import { createFee } from '../_fixtures/payments'
import { publish, putSectionPublic } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1449: each section tile of the public club page P-01 carries one line of facts from what the section page
// already publishes — the age span of its public groups, the days of their regular schedule, the lowest fee while the
// club publishes prices, and the number of public groups on every tile that has some. The pool publishes all of it
// ("Age 4–14 · Tue, Thu, Sat · from 150 zł / month · 2 groups"); chess has no schedule and no fee, so its tile shows
// only the age and "1 group"; with "Prices" switched off no tile shows a fee, and no private group widens a span. The
// facts sit in the server's HTML (#487) and come with the club page's one request. At 375 px in en and pl, light and
// dark, axe clean, no sideways scroll; the desktop grid keeps both tiles.
test.describe.configure({ timeout: 300_000 })

async function makePublic(page: Page, token: string, id: string, ages: { ageFrom: number; ageTo: number }) {
  const current = await getGroup(page.request, token, id)
  const updated = await updateGroup(
    page.request,
    token,
    { id, isPublic: true, ...ages },
    (current.body as { updatedAt?: string } | null)?.updatedAt,
  )
  expect(updated.status, JSON.stringify(updated.body)).toBe(200)
}

test('ISSUE-1449 section tiles show age, days, lowest fee and group count from the published blocks', async ({
  page,
}, testInfo) => {
  const request = page.request
  const club = await createClub(request, 'issue-1449-tile-facts')
  try {
    const admin = club.adminToken
    const slug = `t1449-${uniqueSuffix()}`
    const today = calendarDate()
    const pool = await create(request, admin, 'sections', { name: 'Basen 1449' })
    const chess = await create(request, admin, 'sections', { name: 'Szachy 1449' })
    for (const [id, publicSlug] of [
      [pool, 'basen'],
      [chess, 'szachy'],
    ]) {
      expect((await putSectionPublic(request, admin, id, { isPublic: true, publicSlug })).status).toBe(200)
    }
    const hall = await create(request, admin, 'places', { name: 'Pływalnia 1449', kind: 'hall' })
    const small = await createGroup(request, admin, { sectionId: pool, name: 'Maluchy', kind: 'class_group' })
    const big = await createGroup(request, admin, { sectionId: pool, name: 'Starsi', kind: 'class_group' })
    const hidden = await createGroup(request, admin, { sectionId: pool, name: 'Prywatna', kind: 'class_group' })
    const players = await createGroup(request, admin, { sectionId: chess, name: 'Szachiści', kind: 'class_group' })
    await makePublic(page, admin, small, { ageFrom: 4, ageTo: 6 })
    await makePublic(page, admin, big, { ageFrom: 7, ageTo: 14 })
    await makePublic(page, admin, players, { ageFrom: 8, ageTo: 12 })
    // The private group would widen the pool's span to 2–18 and add Friday and a lower fee; none of it may show.
    const current = await getGroup(request, admin, hidden)
    expect(
      (
        await updateGroup(
          request,
          admin,
          { id: hidden, ageFrom: 2, ageTo: 18 },
          (current.body as { updatedAt?: string } | null)?.updatedAt,
        )
      ).status,
    ).toBe(200)

    const tuesday = nextWeekday(addDays(today, 1), 'TU')
    const until = juneThirtiethNextYear(today).until
    const series = (groupId: string, name: string, byDay: string) =>
      createActivity(request, admin, {
        type: 'training',
        groupId,
        name,
        placeId: hall,
        recurrenceRule: `FREQ=WEEKLY;BYDAY=${byDay};UNTIL=${until}`,
        startsOn: tuesday,
        startTime: '17:00',
        endTime: '18:00',
      })
    await series(small, 'Maluchy wt/czw', 'TU,TH')
    await series(big, 'Starsi sob', 'SA')
    await series(hidden, 'Prywatna pt', 'FR')
    for (const [groupId, amount] of [
      [small, 15000],
      [big, 18000],
      [hidden, 9000],
    ] as const) {
      await createFee(request, admin, {
        name: `Składka ${String(amount)}`,
        groupId,
        period: 'monthly',
        amount,
        dueDay: 5,
        validFrom: today,
      })
    }
    await publish(request, admin, slug, ['description_schedule', 'prices', 'contact'])

    const tile = (section: string, fact: string) => page.getByTestId(`public-section-${section}-${fact}`)
    const twoGroups = uiText('club_core.public.sections.groups.few', { params: { count: 2 }, exact: true })
    const oneGroup = uiText('club_core.public.sections.groups.one', { params: { count: 1 }, exact: true })
    // The reader's short weekday names, as the page builds them (2024-01-01 was a Monday).
    const days = (locale: string) =>
      [1, 3, 5]
        .map((offset) =>
          new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
            new Date(Date.UTC(2024, 0, 1 + offset)),
          ),
        )
        .join(', ')

    // One request: the club page loads no section page for its tiles.
    const sectionCalls: string[] = []
    page.on('request', (req) => {
      if (/\/api\/club_core\/public\/[^/]+\/sections\//.test(req.url())) sectionCalls.push(req.url())
    })

    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/p/${slug}`)
      await expect(tile('basen', 'age')).toHaveText(
        uiText('club_core.public.classes.ageRange', { params: { from: 4, to: 14 }, exact: true }),
      )
      await expect(tile('basen', 'days')).toContainText(days(locale))
      await expect(tile('basen', 'fee')).toHaveText(uiText('club_core.public.finder.feeFrom', { exact: true }))
      await expect(tile('basen', 'fee')).toContainText('150')
      await expect(tile('basen', 'groups')).toHaveText(twoGroups)
      await expect(tile('szachy', 'age')).toHaveText(
        uiText('club_core.public.classes.ageRange', { params: { from: 8, to: 12 }, exact: true }),
      )
      await expect(tile('szachy', 'groups')).toHaveText(oneGroup)
      await expect(tile('szachy', 'days')).toHaveCount(0)
      await expect(tile('szachy', 'fee')).toHaveCount(0)
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `/p/[club] tiles (${locale})`, async () => {
          await expect(tile('basen', 'facts')).toBeVisible()
        }),
      )
    }
    expect(violations).toEqual({})
    expect(sectionCalls).toEqual([])

    // Desktop: both tiles side by side, each fact line within its tile.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`/p/${slug}`)
    const poolBox = await page.getByTestId('public-section-basen').boundingBox()
    const factsBox = await tile('basen', 'facts').boundingBox()
    expect(factsBox && poolBox && factsBox.x + factsBox.width <= poolBox.x + poolBox.width + 1).toBe(true)

    // Server-rendered: the facts are in the HTML without JavaScript.
    const html = await (await request.get(`/p/${slug}`)).text()
    expect(html).toContain('data-testid="public-section-basen-facts"')
    expect(html).toContain('data-testid="public-section-basen-fee"')

    // "Prices" off: no tile shows a fee; age, days and the group count stay.
    await publish(request, admin, slug, ['description_schedule', 'contact'])
    await page.goto(`/p/${slug}`)
    await expect(tile('basen', 'groups')).toHaveText(twoGroups)
    await expect(tile('basen', 'days')).toBeVisible()
    await expect(tile('basen', 'age')).toBeVisible()
    await expect(tile('basen', 'fee')).toHaveCount(0)
    const noPrices = await (await request.get(`/p/${slug}`)).text()
    expect(noPrices).not.toContain('public-section-basen-fee')
  } finally {
    await club.cleanup()
  }
})
