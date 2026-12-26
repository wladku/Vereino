import { expect, test } from '@playwright/test'
import { addDays, createActivity } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { outlineContent } from '../_fixtures/inspection'

// Season plan and inspection pack spec TEST-SP00 (characterization before phase 1; extends TEST-O07 and ISSUE-1270;
// #2026): pins what the inspection pack reuses and must not change. (1) The outline list ordered by session date
// lists the next session's outline first, then the later one, then an own outline attached nowhere. (2) The
// single-outline print page renders exactly one sheet, which is itself the printed element (`data-print-sheet`), in
// the outline's language, with the header and the three part tables, the document titled with the PDF's file name,
// the toolbar's "back" link to the outline, and nothing of the inspection pack.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Listed = { items?: { id: string }[] }

test('TEST-SP00 the single-outline print page and the list order stay as they are', async ({ page, request }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp00')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const sooner = addDays(calendarDate(), 4)
    const later = addDays(calendarDate(), 11)
    const outlineFor = async (day: string, topic: string) => {
      const activity = await createActivity(request, club.adminToken, {
        groupId: family.zaki,
        name: `Trening ${day}`,
        type: 'training',
        placeId: family.pitch,
        coachPersonId: family.coach.personId,
        startsOn: day,
        startTime: '17:00',
        endTime: '18:00',
      })
      const session = (await sessionsOf(request, club, activity.id)).at(0)
      if (!session) throw new Error('[test] the training has no session')
      const created = await call<{ id: string }>(request, 'POST', '/api/training/outlines', coach, {
        data: { ...outlineContent(topic), occurrenceId: session.id },
      })
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      return String(created.body?.id)
    }
    const laterId = await outlineFor(later, 'Później – gra 4×4')
    const soonerId = await outlineFor(sooner, 'Wcześniej – rondo')
    const own = await call<{ id: string }>(request, 'POST', '/api/training/outlines', coach, {
      data: outlineContent('Własny – bez zajęć'),
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)

    // --- (1) The list by session date: the next session first, then the later one, then the own outline ---
    const listed = await call<Listed>(
      request,
      'GET',
      '/api/training/outlines?sortField=sessionDate&sortDir=desc&pageSize=50',
      coach,
    )
    expect(listed.status, JSON.stringify(listed.body)).toBe(200)
    expect(listed.body?.items?.map((item) => item.id)).toEqual([soonerId, laterId, String(own.body?.id)])

    // --- (2) The single-outline print page ---
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/training/outlines/${soonerId}/print`)
    const sheet = page.getByTestId('training-print-sheet')
    await expect(sheet).toHaveCount(1)
    await expect(sheet).toHaveAttribute('lang', 'pl')
    await expect(sheet).toHaveAttribute('data-print-sheet')
    await expect(sheet.getByTestId('training-print-header')).toContainText('Wcześniej – rondo')
    for (const part of ['warm_up', 'main', 'cool_down']) {
      await expect(sheet.getByTestId(`training-print-part-${part}`)).toBeVisible()
    }
    await expect(page).toHaveTitle(`konspekt-${sooner}-wczesniej-rondo`)
    await expect(page.getByTestId('training-print-toolbar').getByRole('link')).toHaveAttribute(
      'href',
      `/club/training/outlines/${soonerId}`,
    )
    await expect(page.getByTestId('training-inspection-cover')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
