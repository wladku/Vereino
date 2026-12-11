import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { createNotice } from '../_fixtures/absence-notices'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, startNow, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// Absence notices spec TEST-AN05 (REQ-AN06, J-AN02, J-AN05, AC-AN05; #1420): the guardian reported Hania's injury with
// a note for the next week. On the phone (375 px) the coach of Żaki opens the session's attendance list: Hania's row
// carries "Excused · injury" with the end date, the summary counts one excused; Kuba and Staś carry no tag but offer
// "Report an absence". A tap on the tag shows the note and who reported it, and the read is logged. Once the session
// has started, "fill from declarations" prefills Hania absent. No console error and no refused API call on the page;
// axe passes in light and dark without horizontal overflow.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: CLUB_ZONE })

async function noteReadCount(tenantId: string, noticeId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `select count(*)::text as count from activities_contact_access_log
        where tenant_id = $1 and purpose = 'absence_note' and $2 = any(resource_ids)`,
      [tenantId, noticeId],
    )
    return Number(result.rows[0]?.count ?? 0)
  })
}

test('TEST-AN05 the coach sees the excused child with the category, reads the note (logged) and gets the absence prefilled', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-an05')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN05',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const session = upcoming(series.sessions)[0]
    const hania = family.younger
    const endsOn = addDays(today, 8)
    const notice = await createNotice(request, family.guardian.token, {
      personId: hania.personId,
      kind: 'range',
      startsOn: addDays(today, 1),
      endsOn,
      category: 'injury',
      note: 'Skręcona kostka',
    })
    expect(notice.status, JSON.stringify(notice.body)).toBe(201)
    const noticeId = String(notice.body?.id)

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
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/occurrences/${session.id}/attendance`)

    const rowOf = (name: string) => page.getByTestId('club-attendance-row').filter({ hasText: name })
    const haniaRow = rowOf(hania.firstName)
    const tag = haniaRow.getByTestId('club-attendance-notice-tag')
    await expect(tag).toContainText(uiText('activities.absenceNotices.category.injury'))
    await expect(tag).toContainText(uiText('activities.absenceNotices.attendance.excusedWith'))
    await expect(page.getByTestId('club-attendance-excused')).toHaveAttribute('data-count', '1')
    for (const name of [family.elder.firstName, family.other.child.firstName]) {
      await expect(rowOf(name).getByTestId('club-attendance-notice')).toHaveCount(0)
      await expect(rowOf(name).getByTestId('club-attendance-report-absence')).toBeVisible()
    }
    await expectNoPageOverflow(page)
    const violations = await scanInColorSchemes(page, testInfo, '/club/occurrences/[id]/attendance', async () => {
      await expect(page.getByTestId('club-attendance-notice-tag')).toBeVisible()
    })
    expect(violations).toEqual({})

    // A tap shows the note and who reported it; the read is logged.
    expect(await noteReadCount(club.tenant.tenantId, noticeId)).toBe(0)
    await page.getByTestId('club-attendance-notice-tag').click()
    await expect(page.getByTestId('club-attendance-notice-note')).toHaveText('Skręcona kostka')
    await expect(page.getByTestId('club-attendance-notice-details')).toContainText(
      uiText('activities.absenceNotices.reportedBy', { params: { name: 'Anna Kowalska' } }),
    )
    await expect.poll(() => noteReadCount(club.tenant.tenantId, noticeId)).toBe(1)

    // The session starts: the quick fill marks the others present and leaves Hania for absent (closing records an
    // unmarked person absent, R11).
    await startNow(request, club, session.id)
    await page.reload()
    await page.getByTestId('club-attendance-fill-declared').click()
    await expect(rowOf(family.elder.firstName).getByRole('radio', { checked: true })).toHaveCount(1)
    await expect(rowOf(hania.firstName).getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(rowOf(hania.firstName).getByTestId('club-attendance-notice-tag')).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
