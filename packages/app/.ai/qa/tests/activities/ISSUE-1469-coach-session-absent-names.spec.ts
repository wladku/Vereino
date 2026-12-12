import { expect, test, type Page } from '@playwright/test'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { createNotice } from '../_fixtures/absence-notices'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { declare, familyFor, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// #1469: the coach opens a session on the phone (375 px). "Running the session" comes before the details card, so
// "Attendance list" is fully on the first screen above the bottom bar, in pl and en. Under the count the block names
// the absent children: Hania with her notice's category (illness), never its note, and the other family's child with a
// plain "no" by name only; each name opens the attendance list. A guardian reads the same page with the details first
// and makes no attendance request; no console error and no refused API call for either; axe passes in light and dark.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: CLUB_ZONE })

const NOTE = 'Gorączka od wczoraj'

function watch(page: Page): { errors: string[]; attendanceCalls: string[] } {
  const errors: string[] = []
  const attendanceCalls: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    const url = response.url()
    if (url.includes('/api/') && [403, 404].includes(response.status())) {
      errors.push(`${String(response.status())} ${url}`)
    }
    if (/\/api\/activities\/occurrences\/[^/]+\/attendance/.test(url)) attendanceCalls.push(url)
  })
  return { errors, attendanceCalls }
}

test('ISSUE-1469 the coach sees "Running the session" first with the absent children named', async ({
  page,
  request,
  browser,
}, testInfo) => {
  const club = await createClub(request, 'issue-1469')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening 1469',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const session = upcoming(series.sessions)[0]
    const hania = family.younger
    const child = family.other.child
    const notice = await createNotice(request, family.guardian.token, {
      personId: hania.personId,
      kind: 'session',
      occurrenceId: session.id,
      category: 'illness',
      note: NOTE,
    })
    expect(notice.status, JSON.stringify(notice.body)).toBe(201)
    const plainNo = await declare(request, family.other.guardian.token, {
      occurrenceId: session.id,
      personId: child.personId,
      declared: 'no',
    })
    expect(plainNo.status, JSON.stringify(plainNo.body)).toBeLessThan(300)

    const coach = watch(page)
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 667 })

    await page.goto(`/club/occurrences/${session.id}`)
    const origin = new URL(page.url()).origin
    for (const wanted of ['pl', 'en'] as const) {
      await page.context().addCookies([{ name: 'locale', value: wanted, url: origin }])
      await page.goto(`/club/occurrences/${session.id}`)
      const block = page.getByTestId('club-session-coach')
      const attendance = page.getByTestId('club-session-attendance')
      await expect(attendance).toBeVisible()
      const absent = block.getByTestId('club-session-absent')
      await expect(absent).toContainText(uiText('activities.club.session.absentNames'))
      // The texts follow the locale the page rendered in (the cookie may lose to the member's own language).
      const shown = (await absent.textContent()) ?? ''
      const locale = shown.startsWith(uiTextIn('en', 'activities.club.session.absentNames')) ? 'en' : 'pl'

      // "Running the session" precedes the details card, and "Attendance list" ends above the bottom bar.
      const details = page.getByRole('region', { name: uiTextIn(locale, 'activities.club.session.details') })
      const blockBox = await block.boundingBox()
      const detailsBox = await details.boundingBox()
      expect(blockBox && detailsBox && blockBox.y < detailsBox.y).toBe(true)
      const button = await attendance.boundingBox()
      const bar = await page.getByTestId('club-bottom-bar').boundingBox()
      const top = button ? button.y : -1
      const bottom = button ? button.y + button.height : Number.POSITIVE_INFINITY
      expect(top).toBeGreaterThanOrEqual(0)
      expect(bottom).toBeLessThanOrEqual(bar ? bar.y : 667)

      // The absent children: Hania with the category, the other child by name; never the note.
      await expect(absent.getByTestId('club-session-absent-person')).toHaveCount(2)
      const haniaName = absent.locator(`[data-person-id="${hania.personId}"]`)
      await expect(haniaName).toHaveText(
        `${hania.firstName} ${hania.lastName} (${uiTextIn(locale, 'activities.absenceNotices.category.illness').toLocaleLowerCase(locale)})`,
      )
      await expect(absent.locator(`[data-person-id="${child.personId}"]`)).toHaveText(
        `${child.firstName} ${child.lastName}`,
      )
      await expect(page.getByText(NOTE)).toHaveCount(0)
      await expectNoPageOverflow(page)
    }

    const violations = await scanInColorSchemes(page, testInfo, '/club/occurrences/[id] (coach)', async () => {
      await expect(page.getByTestId('club-session-absent')).toBeVisible()
    })
    expect(violations).toEqual({})

    // A name opens the attendance list, where the same two rows carry their marks.
    await page
      .getByTestId('club-session-absent')
      .locator(`[data-person-id="${child.personId}"]`)
      .getByRole('link')
      .click()
    await expect(page).toHaveURL(new RegExp(`/club/occurrences/${session.id}/attendance`))
    await expect(
      page
        .getByTestId('club-attendance-row')
        .filter({ hasText: hania.firstName })
        .getByTestId('club-attendance-notice-tag'),
    ).toContainText(uiText('activities.absenceNotices.category.illness'))
    expect(coach.errors).toEqual([])

    // The guardian reads the page as today: details first, no coach block and no attendance request.
    const context = await browser.newContext({ viewport: { width: 375, height: 667 }, timezoneId: CLUB_ZONE })
    try {
      const guardianPage = await context.newPage()
      const guardian = watch(guardianPage)
      guardianPage.setDefaultTimeout(30_000)
      await signInBrowser(guardianPage, request, club, family.guardian.userId, family.guardian.email)
      await guardianPage.goto(`/club/occurrences/${session.id}`)
      await expect(guardianPage.getByTestId('club-session-person').first()).toBeVisible()
      await expect(guardianPage.getByTestId('club-session-coach')).toHaveCount(0)
      await expect(guardianPage.getByTestId('club-session-absent')).toHaveCount(0)
      expect(guardian.attendanceCalls).toEqual([])
      expect(guardian.errors).toEqual([])
    } finally {
      await context.close()
    }
  } finally {
    await club.cleanup()
  }
})
