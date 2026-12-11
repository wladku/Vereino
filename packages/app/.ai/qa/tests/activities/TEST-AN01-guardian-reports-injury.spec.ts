import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { attendanceRowsOf, listNotices } from '../_fixtures/absence-notices'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// Absence notices spec TEST-AN01 (REQ-AN01, REQ-AN03, REQ-AN04, J-AN01, AC-AN01; #1420): on a 375 px phone the guardian
// opens Hania's page, taps "Report an absence" in its Absences section and reports an injury for two weeks with a
// short note. The form previews the covered sessions; saving returns to Hania's page, which lists the notice. The
// notice holds the category and the note; every covered session — of both of Żaki's weekly trainings in the range —
// holds a final "no" with `source = notice`, linked to the notice, and their number is the preview's. The form passes
// axe in light and dark without horizontal overflow, and the page logs no errors.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: CLUB_ZONE })

test('TEST-AN01 a guardian reports an injury for two weeks on the phone; every covered session is declared absent and linked', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-an01')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const startsOn = addDays(today, 1)
    const endsOn = addDays(today, 14)
    const sessions = []
    for (const [offset, start] of [
      [2, '17:00'],
      [4, '16:00'],
    ] as const) {
      const series = await weeklySeries(request, club, family.academyCoordinator.token, {
        groupId: family.zaki,
        placeId: family.pitch,
        name: `Trening AN01 ${String(offset)}`,
        type: 'training',
        weekday: weekdayOf(addDays(today, offset)),
        start,
        end: start === '17:00' ? '18:30' : '17:00',
      })
      sessions.push(
        ...upcoming(series.sessions).filter(
          (session) => String(session.occurrenceDate) >= startsOn && String(session.occurrenceDate) <= endsOn,
        ),
      )
    }
    expect(sessions).toHaveLength(4)
    const hania = family.younger.personId

    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('response', (response) => {
      if (response.url().includes('/api/') && [403, 404].includes(response.status())) {
        errors.push(`${String(response.status())} ${response.url()}`)
      }
    })
    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    const guardianToken = await getAuthToken(request, family.guardian.email, password)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })

    await page.goto(`/club/wards/${hania}`)
    const section = page.getByTestId('club-ward-absences')
    await expect(section).toBeVisible()
    await expect(section).toContainText(uiText('activities.absenceNotices.empty'))
    await section.getByTestId('absence-notice-report').click()
    await expect(page).toHaveURL(/\/club\/absence-notices\/new/)
    const form = page.getByTestId('absence-notice-form')
    await expect(form).toBeVisible()
    await expect(page.locator('#absence-notice-person')).toHaveValue(hania)

    // Saving without a reason lists the problem and moves the focus to the category.
    await page.getByTestId('absence-notice-submit').click()
    await expect(form.locator('[data-error-summary]')).toContainText(
      uiText('activities.absenceNotices.form.errors.category'),
    )

    await page.locator('#absence-notice-starts').fill(startsOn)
    await page.locator('#absence-notice-ends').fill(endsOn)
    await form
      .locator('label')
      .filter({ has: page.getByTestId('absence-notice-category-injury') })
      .click()
    await expect(page.getByTestId('absence-notice-category-injury')).toBeChecked()
    await page.locator('#absence-notice-note').fill('Skręcona kostka')
    await expect(page.locator('#absence-notice-note')).toHaveAttribute('aria-describedby', /.+/)
    const preview = page.getByTestId('absence-notice-preview').locator('[data-count]')
    await expect(preview).toHaveAttribute('data-count', String(sessions.length))
    await expectNoPageOverflow(page)
    const violations = await scanInColorSchemes(page, testInfo, '/club/absence-notices/new', async () => {
      await expect(page.getByTestId('absence-notice-form')).toBeVisible()
    })
    expect(violations).toEqual({})
    // The scan reloaded the page: fill the form again.
    await page.locator('#absence-notice-starts').fill(startsOn)
    await page.locator('#absence-notice-ends').fill(endsOn)
    await form
      .locator('label')
      .filter({ has: page.getByTestId('absence-notice-category-injury') })
      .click()
    await page.locator('#absence-notice-note').fill('Skręcona kostka')
    await expect(preview).toHaveAttribute('data-count', String(sessions.length))

    await page.getByTestId('absence-notice-submit').click()
    await expect(page).toHaveURL(new RegExp(`/club/wards/${hania}$`))
    await expect(section.getByTestId('absence-notice-row')).toHaveCount(1)
    await expect(section.getByTestId('absence-notice-row')).toContainText(
      uiText('activities.absenceNotices.category.injury'),
    )

    // The notice and its declarations.
    const list = await listNotices(request, guardianToken, `personId=${hania}`)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    const notice = list.body?.items?.[0]
    expect(notice).toMatchObject({
      kind: 'range',
      startsOn,
      endsOn,
      category: 'injury',
      hasNote: true,
      reportedAs: 'guardian',
      open: true,
    })
    const rows = await attendanceRowsOf(
      club,
      hania,
      sessions.map((session) => session.id),
    )
    expect(rows.size).toBe(sessions.length)
    for (const session of sessions) {
      expect(rows.get(session.id)).toMatchObject({
        declared: 'no',
        declaration_status: 'final',
        source: 'notice',
        absence_notice_id: notice?.id,
      })
    }

    // The session page shows the covered state with the category.
    await page.goto(`/club/occurrences/${sessions[0].id}?as=guardian&personId=${hania}`)
    await expect(page.getByTestId('club-session-absence-notice')).toContainText(
      uiText('activities.absenceNotices.category.injury'),
    )
    expect(errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
