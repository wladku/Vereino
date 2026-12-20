import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { signInBrowserContext } from '../_fixtures/auth'
import { calendarDate, createClub } from '../_fixtures/club'
import { clubEventId, examplePlaces, partIds } from '../_fixtures/club-events'
import { create as createStructure } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// #1775 (mockup B-34, D-031): the panel's club events list carries an "Open on the phone" link in its header, next to
// "New club event", for a user who manages club events and has the member interface (`activities.manage` and
// `people.self`, the features of `/club/club-events`). The administrator of KS Victoria opens B-T1 at desktop width,
// sees the link in English and in Polish, and follows it to the phone list, which shows the same upcoming club event.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const EVENT = 'Turniej KS Victoria 2026'

test('ISSUE-1775 the club events list in the panel links to the same club events on the phone', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1775-club-events-open-on-phone')
  try {
    const admin = club.adminToken
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const { hall } = await examplePlaces(request, club)
    const eventId = await clubEventId(request, admin, { name: EVENT, sectionId: academy, placeId: hall })
    const day = addDays(calendarDate(), 10)
    await partIds(request, admin, eventId, {
      title: 'Część otwarta',
      groupId: null,
      startsAt: zoneInstant(day, '10:00'),
      endsAt: zoneInstant(day, '12:00'),
    })

    page.setDefaultTimeout(30_000)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    await page.setViewportSize({ width: 1280, height: 900 })

    // --- Polish: the header link carries the catalog text and points at the phone list ---
    expect((await page.request.post('/api/auth/locale', { data: { locale: 'pl' } })).ok()).toBe(true)
    await page.goto('/backend/activities/club-events')
    await expect(page.getByRole('link', { name: EVENT })).toBeVisible()
    const phoneLinkPl = page.getByTestId('club-events-open-on-phone')
    await expect(phoneLinkPl).toHaveText(uiText('activities.clubEvents.actions.openOnPhone', { exact: true }))
    await expect(phoneLinkPl).toHaveAttribute('href', '/club/club-events')

    // --- English: the link sits next to "New club event"; following it opens the same event on the phone ---
    expect((await page.request.post('/api/auth/locale', { data: { locale: 'en' } })).ok()).toBe(true)
    await page.goto('/backend/activities/club-events')
    await expect(page.getByRole('link', { name: EVENT })).toBeVisible()
    const phoneLink = page.getByRole('link', {
      name: uiText('activities.clubEvents.actions.openOnPhone', { exact: true }),
    })
    await expect(phoneLink).toBeVisible()
    await expect(page.getByTestId('club-events-create')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('issue-1775-club-events-panel.png') })
    await phoneLink.click()
    await expect(page).toHaveURL(/\/club\/club-events$/)
    const upcoming = page.getByTestId('club-events-upcoming')
    await expect(upcoming).toBeVisible()
    await expect(upcoming.getByTestId('club-events-card').filter({ hasText: EVENT })).toBeVisible()
    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
