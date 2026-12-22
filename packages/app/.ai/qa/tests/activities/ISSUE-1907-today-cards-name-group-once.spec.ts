import { expect, test, type Locator } from '@playwright/test'
import { addDays, createEvent, zoneInstant } from '../_fixtures/activities'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'

// ISSUE-1907 (phone review round 3, #1903): Today's session cards name the group and the section once each. An activity
// named after its group ("Sparing: Żaki") no longer reads "Sparing: Żaki · Żaki" on the coach's "My sessions" row (the
// #1465 `sessionTitle` rule), and the guardian's card neither repeats the group under such a title nor the section that
// the card's facts already show with its dot. An activity that does not name its group keeps the group. 375 px.
test.describe.configure({ timeout: 240_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

/** How often `text` appears in the element's visible text, read until the list settles. */
function occurrencesOf(locator: Locator, text: string): () => Promise<number> {
  return async () => (await locator.innerText()).split(text).length - 1
}

test('ISSUE-1907 Today names the group and the section once on the coach row and on the guardian card', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1907')
  try {
    const family = await familyFor(request, club)
    const tomorrow = addDays(calendarDate(), 1)
    const named = await createEvent(request, family.coach.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      type: 'sparring',
      name: 'Sparing: Żaki',
      startsAt: zoneInstant(tomorrow, '10:00'),
      endsAt: zoneInstant(tomorrow, '11:30'),
      coachPersonId: family.coach.personId,
    })
    expect(named.status, JSON.stringify(named.body)).toBe(201)
    const plain = await createEvent(request, family.coach.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      type: 'sparring',
      name: 'Rozruch',
      startsAt: zoneInstant(tomorrow, '15:00'),
      endsAt: zoneInstant(tomorrow, '16:00'),
      coachPersonId: family.coach.personId,
    })
    expect(plain.status, JSON.stringify(plain.body)).toBe(201)
    const namedId = String(named.body?.occurrenceId)
    const plainId = String(plain.body?.occurrenceId)

    // --- The guardian on a phone ---
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club')
    const namedCard = page.locator(`[data-testid="club-today-card"][data-occurrence-id="${namedId}"]`)
    await expect(namedCard.getByTestId('club-today-session')).toContainText('Sparing: Żaki')
    await expect(namedCard.getByTestId('session-facts-section')).toContainText('Akademia piłkarska')
    await expect.poll(occurrencesOf(namedCard, 'Żaki')).toBe(1)
    await expect.poll(occurrencesOf(namedCard, 'Akademia piłkarska')).toBe(1)
    const plainCard = page.locator(`[data-testid="club-today-card"][data-occurrence-id="${plainId}"]`)
    await expect(plainCard.getByTestId('club-today-session')).toContainText('Rozruch')
    await expect(plainCard.getByTestId('club-today-session')).toContainText('Żaki')
    await expect.poll(occurrencesOf(plainCard, 'Żaki')).toBe(1)
    await expect.poll(occurrencesOf(plainCard, 'Akademia piłkarska')).toBe(1)
    await expectNoPageOverflow(page, 375)

    // --- The group's coach: "My sessions" ---
    await switchBrowserUser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto('/club')
    const coachTile = page.getByTestId('club-tile-coach')
    const namedRow = coachTile.getByTestId('club-today-coach-session').filter({ hasText: 'Sparing: Żaki' })
    await expect(namedRow).toHaveCount(1)
    await expect.poll(occurrencesOf(namedRow, 'Żaki')).toBe(1)
    await expect(coachTile.getByTestId('club-today-coach-session').filter({ hasText: 'Rozruch' })).toContainText(
      'Rozruch · Żaki',
    )
    await expectNoPageOverflow(page, 375)
  } finally {
    await club.cleanup()
  }
})
