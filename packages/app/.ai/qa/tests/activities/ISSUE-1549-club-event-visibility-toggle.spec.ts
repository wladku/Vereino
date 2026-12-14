import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { clubEventId, examplePlaces, partIds, readClubEvent, updateClubEvent } from '../_fixtures/club-events'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { publicGet, publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// #1549 (mockup M-25, D-031): on the phone the club event page shows "On the website" or "Club only" and, for a caller
// who may edit the event, one button that shows the event on the public Events page (P-06) or hides it from there.
// The academy coordinator opens an unpublished event of the academy at 375 px: "Club only", no public link, P-06
// does not list it. One tap: "On the website", the public link, P-06 lists it. Another tap: "Club only" again and P-06
// drops it. A change saved elsewhere meanwhile makes the next tap a 409: the conflict banner shows and nothing
// changes. The pool coordinator, who reads the event but does not manage it, sees the tag and no button.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const EVENT = 'Turniej Jesienny Akademii'

async function listedOnP06(request: APIRequestContext, slug: string): Promise<boolean> {
  const answer = await publicGet(request, `/api/club_core/public/${slug}/events`)
  expect(answer.status, JSON.stringify(answer.body)).toBe(200)
  const upcoming = (answer.body?.upcoming ?? []) as Array<{ name: string }>
  return upcoming.some((entry) => entry.name === EVENT)
}

async function expectVisibility(page: Page, isPublic: boolean): Promise<void> {
  const block = page.getByTestId('club-event-member-visibility')
  await expect(block).toHaveAttribute('data-public', isPublic ? '1' : '0')
  await expect(page.getByTestId('club-event-member-visibility-tag')).toHaveText(
    isPublic
      ? uiText('activities.clubEvents.club.event.onWebsite', { exact: true })
      : uiText('activities.clubEvents.club.event.clubOnly', { exact: true }),
  )
  await expect(page.getByTestId('club-event-member-public')).toHaveCount(isPublic ? 1 : 0)
}

test('ISSUE-1549 one tap shows or hides a club event on the public Events page; a reader who does not manage it sees only the tag', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1549-club-event-visibility')
  try {
    const admin = club.adminToken
    const family = await familyFor(request, club)
    const slug = `i1549-${uniqueSuffix()}`
    const { hall } = await examplePlaces(request, club)
    const eventId = await clubEventId(request, admin, { name: EVENT, sectionId: family.academy, placeId: hall })
    const day = addDays(calendarDate(), 7)
    await partIds(request, admin, eventId, {
      title: 'Część otwarta',
      groupId: null,
      startsAt: zoneInstant(day, '10:00'),
      endsAt: zoneInstant(day, '12:00'),
    })
    await publish(request, admin, slug, ['description_schedule', 'events'])
    expect(await listedOnP06(request, slug)).toBe(false)

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.context().addCookies([{ name: 'locale', value: 'en', url: BASE_URL }])
    const coordinator = family.academyCoordinator
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)
    await page.goto(`/club/club-events/${eventId}`)
    await expect(page.getByRole('heading', { level: 1, name: EVENT })).toBeVisible()
    await expectVisibility(page, false)
    await expectNoPageOverflow(page)

    // --- One tap: on the website, P-06 lists it ---
    const toggle = page.getByTestId('club-event-member-visibility-toggle')
    await expect(toggle).toHaveText(uiText('activities.clubEvents.club.event.show', { exact: true }))
    await toggle.click()
    await expectVisibility(page, true)
    await expect(toggle).toHaveText(uiText('activities.clubEvents.club.event.hide', { exact: true }))
    await expect.poll(() => listedOnP06(request, slug)).toBe(true)
    expect((await readClubEvent(request, admin, eventId)).body?.isPublic).toBe(true)

    // --- Another tap: club only again, P-06 drops it ---
    await toggle.click()
    await expectVisibility(page, false)
    await expect.poll(() => listedOnP06(request, slug)).toBe(false)

    // --- A change saved elsewhere meanwhile: the tap is a 409, the conflict shows and nothing changes ---
    const current = await readClubEvent(request, admin, eventId)
    const renamed = await updateClubEvent(
      request,
      admin,
      { id: eventId, description: 'Opis zmieniony w panelu.' },
      current.body?.updatedAt,
    )
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200)
    await toggle.click()
    await expect(page.getByTestId('record-conflict-banner')).toBeVisible()
    await expect(toggle).toBeEnabled()
    expect((await readClubEvent(request, admin, eventId)).body?.isPublic).toBe(false)
    expect(await listedOnP06(request, slug)).toBe(false)
    // After a reload the next tap carries the new version and goes through.
    await page.reload()
    await expectVisibility(page, false)
    await page.getByTestId('club-event-member-visibility-toggle').click()
    await expectVisibility(page, true)
    await expect.poll(() => listedOnP06(request, slug)).toBe(true)

    // --- The pool coordinator reads the academy's event without managing it: the tag, no button ---
    const reader = family.poolCoordinator
    await switchBrowserUser(page, request, club, reader.userId, reader.email)
    await page.goto(`/club/club-events/${eventId}`)
    await expect(page.getByRole('heading', { level: 1, name: EVENT })).toBeVisible()
    await expectVisibility(page, true)
    await expect(page.getByTestId('club-event-member-visibility-toggle')).toHaveCount(0)
    await expect(page.getByTestId('club-event-member-edit')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
