import { expect, test } from '@playwright/test'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { createNotice, endNotice, listNotices, readNotice } from '../_fixtures/absence-notices'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// Absence notices spec TEST-AN06 (REQ-AN07, J-AN03, AC-AN06; #1421): in Żaki three notices are open — Staś "other",
// Kuba "illness", Hania "injury" (reported in that order) — and a fourth one of Hania has ended. The API lists the
// group's open notices injuries first, each with the sessions it covers in the next 14 days; the instructor of the pool
// group is refused (403). On the phone (375 px) the academy's coordinator opens Żaki: "Absences (3 open)" leads to the
// list with the three rows in that order and without the ended notice. No console error and no refused API call on
// either page; axe passes in light and dark without horizontal overflow.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: CLUB_ZONE })

test('TEST-AN06 the coordinator sees the group’s open absences, injuries first; another group’s instructor does not', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-an06')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN06',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const guardian = family.guardian.token
    const start = addDays(today, 1)

    // The ended notice first: Hania, two days, "back from" the second day.
    const short = await createNotice(request, guardian, {
      personId: family.younger.personId,
      kind: 'range',
      startsOn: start,
      endsOn: addDays(today, 3),
      category: 'illness',
    })
    expect(short.status, JSON.stringify(short.body)).toBe(201)
    const shortRead = await readNotice(request, guardian, String(short.body?.id))
    const ended = await endNotice(request, guardian, String(short.body?.id), {
      backOn: addDays(today, 2),
      updatedAt: shortRead.body?.updatedAt,
    })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)

    for (const [token, personId, category] of [
      [family.other.guardian.token, family.other.child.personId, 'other'],
      [guardian, family.elder.personId, 'illness'],
      [guardian, family.younger.personId, 'injury'],
    ] as const) {
      const created = await createNotice(request, token, { personId, kind: 'open', startsOn: start, category })
      expect(created.status, JSON.stringify(created.body)).toBe(201)
    }

    const list = await listNotices(request, family.academyCoordinator.token, `groupId=${family.zaki}&open=true`)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    expect(list.body?.total).toBe(3)
    const items = list.body?.items ?? []
    expect(items.map((item) => [item.personId, item.category])).toEqual([
      [family.younger.personId, 'injury'],
      [family.elder.personId, 'illness'],
      [family.other.child.personId, 'other'],
    ])
    for (const item of items) {
      expect((item as { upcomingSessions?: number }).upcomingSessions).toBeGreaterThanOrEqual(1)
    }
    const refused = await listNotices(request, family.instructor.token, `groupId=${family.zaki}&open=true`)
    expect(refused.status, JSON.stringify(refused.body)).toBe(403)
    for (const code of ['injury', 'illness']) expect(JSON.stringify(refused.body)).not.toContain(code)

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
    await signInBrowser(page, request, club, family.academyCoordinator.userId, family.academyCoordinator.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/groups/${family.zaki}`)
    const link = page.getByTestId('club-group-absences')
    await expect(link).toHaveText(uiText('activities.absenceNotices.group.link', { params: { count: '3' } }))
    await link.click()
    await expect(page).toHaveURL(new RegExp(`/club/absence-notices\\?groupId=${family.zaki}`))
    const rows = page.getByTestId('group-absence-row')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toContainText(family.younger.firstName)
    await expect(rows.nth(0)).toContainText(uiText('activities.absenceNotices.category.injury'))
    await expect(rows.nth(1)).toContainText(family.elder.firstName)
    await expect(rows.nth(1)).toContainText(uiText('activities.absenceNotices.category.illness'))
    await expect(rows.nth(2)).toContainText(family.other.child.firstName)
    await expect(rows.nth(2)).toContainText(uiText('activities.absenceNotices.category.other'))
    await expectNoPageOverflow(page)
    const violations = await scanInColorSchemes(page, testInfo, '/club/absence-notices?groupId', async () => {
      await expect(page.getByTestId('group-absences-list')).toBeVisible()
    })
    expect(violations).toEqual({})

    // A row opens the notice, where the coordinator may end or withdraw it.
    await rows.nth(0).getByRole('link').click()
    await expect(page).toHaveURL(/\/club\/absence-notices\/[0-9a-f-]{36}/)
    expect(errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
