import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { packUrl, seedInspectionMonth, type PackBody } from '../_fixtures/inspection'
import { uiText } from '../_fixtures/ui-text'

// Season plan and inspection pack spec TEST-SP01 (*Inspection pack of a group and month*: mixed coverage, a series
// outline covering a session without its own copy, a cancelled session; #2026): Żaki's month holds four weekly sessions
// and one extra training. The pack lists the four non-cancelled sessions by start — two with their own copy, one
// covered "from the series", the extra training without an outline — and the cancelled session apart: "3 of 4 with an
// outline", 1 without, 1 cancelled. The coach opens "For an inspection" from the outline list on a phone (375 px):
// the counts and the cards match, and the page has no blocking axe violation at AA in both locales and both schemes.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP01 the inspection pack counts own, series and missing outlines and lists cancelled sessions apart', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp01')
  try {
    const seeded = await seedInspectionMonth(request, club)
    const { family, month } = seeded
    const [s1, s2, s3, s4] = seeded.sessions

    // --- The API: rows by start, the cancelled session apart, the counts ---
    const read = await call<PackBody>(request, 'GET', packUrl(family.zaki, month), family.coach.token)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    const pack = read.body as PackBody
    expect(pack.group?.id).toBe(family.zaki)
    expect(pack.month).toBe(month)
    expect(pack.counts).toEqual({ sessions: 4, covered: 3, missing: 1, cancelled: 1 })
    expect(pack.rows.map((row) => [row.session.id, row.outline?.source ?? null])).toEqual([
      [s1.id, 'session'],
      [s2.id, 'series'],
      [s4.id, 'session'],
      [seeded.extra.id, null],
    ])
    expect(pack.rows[0]?.outline?.id).toBe(seeded.firstCopyId)
    // Every row carries the outline's review status (#2028); no seeded outline was submitted.
    expect(pack.rows[1]?.outline).toEqual({
      id: seeded.seriesOutlineId,
      topic: seeded.seriesTopic,
      source: 'series',
      reviewStatus: 'draft',
    })
    expect(pack.rows[2]?.outline).toEqual({
      id: seeded.lastCopy.id,
      topic: seeded.lastCopy.topic,
      source: 'session',
      reviewStatus: 'draft',
    })
    expect(pack.cancelled.map((session) => [session.id, session.status])).toEqual([[s3.id, 'cancelled']])
    // No created or edited times anywhere in the pack (gate answer Q6), and no print sheets unless asked for.
    for (const key of ['"createdAt"', '"updatedAt"']) expect(JSON.stringify(pack)).not.toContain(key)
    expect(pack.sheets).toBeUndefined()

    // A month without sessions answers an empty pack; the default month is the club's current one.
    const empty = await call<PackBody>(request, 'GET', packUrl(family.zaki, '2020-01'), family.coach.token)
    expect(empty.status).toBe(200)
    expect(empty.body?.counts).toEqual({ sessions: 0, covered: 0, missing: 0, cancelled: 0 })
    const current = await call<PackBody>(request, 'GET', packUrl(null, null), family.coach.token)
    expect(current.status).toBe(200)
    expect(current.body?.group?.id).toBe(family.zaki)
    expect(current.body?.month).toMatch(/^\d{4}-\d{2}$/)
    const invalid = await call(request, 'GET', packUrl(family.zaki, '2026-13'), family.coach.token)
    expect(invalid.status).toBe(400)

    // --- The phone page: from the outline list to the pack of the month ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto('/club/training/outlines')
    await page.getByTestId('training-inspection-link').click()
    await expect(page).toHaveURL(/\/club\/training\/inspection$/)
    await expect(page.getByTestId('training-inspection-group')).toHaveValue(family.zaki)
    await page.goto(`/club/training/inspection?groupId=${family.zaki}&month=${month}`)
    const ready = async () => {
      await expect(page.getByTestId('training-inspection-session')).toHaveCount(4)
      await expect(page.getByTestId('training-inspection-cancelled-session')).toHaveCount(1)
    }
    await ready()
    await expect(page.getByTestId('training-inspection-covered')).toHaveText(
      uiText('training.inspection.counts.covered', { params: { covered: 3, sessions: 4 }, exact: true }),
    )
    await expect(page.getByTestId('training-inspection-missing-count')).toHaveText('1')
    await expect(page.getByTestId('training-inspection-cancelled-count')).toHaveText('1')
    const cards = page.getByTestId('training-inspection-session')
    await expect(cards.nth(0)).toHaveAttribute('data-covered', 'session')
    await expect(cards.nth(1)).toHaveAttribute('data-covered', 'series')
    await expect(cards.nth(1).getByTestId('training-inspection-series')).toBeVisible()
    await expect(cards.nth(1).getByTestId('training-inspection-outline')).toHaveText(seeded.seriesTopic)
    await expect(cards.nth(2).getByTestId('training-inspection-outline')).toHaveText(seeded.lastCopy.topic)
    await expect(cards.nth(3)).toHaveAttribute('data-covered', 'none')
    await expect(cards.nth(3).getByTestId('training-inspection-no-outline')).toBeVisible()

    // The month stepper moves to the previous month and back.
    await page.getByTestId('training-inspection-previous').click()
    await expect(page).not.toHaveURL(new RegExp(`month=${month}`))
    await page.getByTestId('training-inspection-next').click()
    await expect(page).toHaveURL(new RegExp(`month=${month}`))
    await ready()

    // --- 375 px, both locales, both schemes: no blocking axe violation, no horizontal overflow ---
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto(`/club/training/inspection?groupId=${family.zaki}&month=${month}`)
      await prepareForAccessibilityScan(page)
      expect(await scanInColorSchemes(page, testInfo, `/club/training/inspection (${locale})`, ready)).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
    }
  } finally {
    await club.cleanup()
  }
})
