import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { addDays, createActivity } from '../_fixtures/activities'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { seedAgeCategories } from '../_fixtures/groups'
import { ensureLibrary, outlineContent, publishOutline, uniqueTopic, type Created } from '../_fixtures/library'
import { uiText } from '../_fixtures/ui-text'

// #1693: on a 375 px phone the library offers "My outlines" and "New outline" next to its title; opened from a session
// (`?occurrenceId=`), "New outline" writes the outline straight for that session. The age category filter of the
// library and of the outline list is a select of the club's age categories (the groups' dictionary, PZPN defaults),
// and picking one filters the list.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const ORLIK = 'Orlik (U10–U11)'
const ZAK = 'Żak (U8–U9)'

test('ISSUE-1693 the library offers "New outline" and "My outlines"; the age category filter is a select', async ({
  page,
  request,
}) => {
  ensureLibrary()
  const club = await createClub(request, 'issue-1693')
  try {
    const family = await familyFor(request, club)
    const topic = uniqueTopic('Biblioteka 1693')
    // Two own outlines of different age categories; the Orlik one is shared with clubs on Vereino.
    const outlines: Record<string, Created> = {}
    for (const ageCategory of [ORLIK, ZAK]) {
      const created = await call<Created>(request, 'POST', '/api/training/outlines', family.coach.token, {
        data: { ...outlineContent(`${topic} ${ageCategory}`), ageCategory },
      })
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      outlines[ageCategory] = created.body as Created
    }
    const shared = await publishOutline(request, family.coach.token, outlines[ORLIK].id, {
      visibility: 'clubs',
      acceptTerms: true,
    })
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    const activity = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening Żaków',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(calendarDate(), 4),
      startTime: '17:00',
      endTime: '18:30',
    })
    const session = (await sessionsOf(request, club, activity.id)).at(0)
    if (!session) throw new Error('[test] the training has no session')

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const coachToken = await getAuthToken(request, family.coach.email, password)

    // --- A club without age categories keeps the free-text filter ---
    await page.goto('/club/training/library')
    await expect(page.getByTestId('training-library-age')).toHaveJSProperty('tagName', 'INPUT')
    seedAgeCategories(club)

    // --- The library: "My outlines" and "New outline" in one tap ---
    await page.reload()
    await expect(page.getByTestId('training-library-new')).toBeVisible()
    await expect(page.getByTestId('training-library-new')).toHaveText(uiText('training.list.new', { exact: true }))
    await expect(page.getByTestId('training-library-my-outlines')).toHaveAttribute('href', '/club/training/outlines')
    await expectNoPageOverflow(page)

    // The age category select lists the club's categories; picking one filters the library.
    const libraryAge = page.getByTestId('training-library-age')
    await expect(libraryAge).toHaveJSProperty('tagName', 'SELECT')
    await expect(libraryAge).toBeEnabled()
    await expect(libraryAge.locator('option', { hasText: ORLIK })).toHaveCount(1)
    await expect(libraryAge.locator('option', { hasText: ZAK })).toHaveCount(1)
    await page.getByTestId('training-library-search').fill(topic)
    const card = page.getByTestId('training-library-card').filter({ hasText: topic })
    await expect(card).toHaveCount(1)
    await libraryAge.selectOption({ label: ZAK })
    await expect(page.getByTestId('training-library-empty')).toBeVisible()
    await expect(page.getByTestId('training-library-empty-new')).toHaveCount(0)
    await libraryAge.selectOption({ label: ORLIK })
    await expect(card).toHaveCount(1)

    await page.getByTestId('training-library-new').click()
    await expect(page).toHaveURL(/\/club\/training\/outlines\/new$/)

    // --- The outline list: the same select filters the coach's own outlines ---
    await page.goto('/club/training/outlines')
    await page.getByTestId('training-outlines-search').fill(topic)
    const cards = page.getByTestId('training-outline-card')
    await expect(cards).toHaveCount(2)
    const listAge = page.getByTestId('training-outlines-age')
    await expect(listAge).toBeEnabled()
    await listAge.selectOption({ label: ORLIK })
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText(ORLIK)
    await listAge.selectOption('')
    await expect(cards).toHaveCount(2)

    // --- From a session: "New outline" writes the outline for that session ---
    await page.goto(`/club/training/library?occurrenceId=${session.id}`)
    await page.getByTestId('training-library-new').click()
    await expect(page).toHaveURL(new RegExp(`/club/training/outlines/new\\?occurrenceId=${session.id}$`))
    const sessionTopic = `${topic} termin`
    await page.getByTestId('training-outline-topic').fill(sessionTopic)
    await page.getByTestId('training-outline-age').fill(ZAK)
    await page.getByTestId('training-outline-duration').fill('60')
    await page.getByTestId('training-outline-save').click()
    await expect(page).toHaveURL(new RegExp(`/club/occurrences/${session.id}`))
    const listed = await call<{ items?: { topic: string; occurrenceId: string | null }[] }>(
      request,
      'GET',
      `/api/training/outlines?view=sessions&occurrenceId=${session.id}`,
      coachToken,
    )
    expect(listed.status, JSON.stringify(listed.body)).toBe(200)
    expect(listed.body?.items?.map((item) => [item.topic, item.occurrenceId])).toEqual([[sessionTopic, session.id]])
  } finally {
    await club.cleanup()
  }
})
