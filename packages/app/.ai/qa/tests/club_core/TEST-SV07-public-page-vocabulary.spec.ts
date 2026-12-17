import { expect, test, type APIRequestContext } from '@playwright/test'
import { calendarDate, createClub, createPerson } from '../_fixtures/club'
import { publicCall } from '../_fixtures/declaration-links'
import { createSection } from '../_fixtures/disciplines'
import { addMembership, createGroup, getGroup, updateGroup } from '../_fixtures/groups'
import { formApi, openEventWithSignup } from '../_fixtures/open-events'
import { publicGet, publish, putSectionPublic } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// TEST-SV07, public page part (section vocabulary spec REQ-SV08, Q-SV07, phase 3; #1683): the public pages speak the
// words of the section they show, without a session. A club with a swimming and a football section: the swimming
// section page answers `section.vocabulary: 'instruction'` and its team card names the anonymous coach "Instruktor
// sekcji" (en "Section instructor"); the football section page keeps "Trener sekcji". The sign-up form of an open event
// held by the swimming section answers `vocabulary: 'instruction'` and labels the team size "Liczba uczestników".
test.describe.configure({ timeout: 300_000 })

type SectionAnswer = { section?: { vocabulary?: string } }

async function publicSectionGroup(
  request: APIRequestContext,
  token: string,
  input: { sectionId: string; slug: string; groupName: string; coach: string },
) {
  expect(
    (await putSectionPublic(request, token, input.sectionId, { isPublic: true, publicSlug: input.slug })).status,
  ).toBe(200)
  const groupId = await createGroup(request, token, { sectionId: input.sectionId, name: input.groupName, kind: 'team' })
  const before = await getGroup(request, token, groupId)
  const opened = await updateGroup(request, token, { id: groupId, isPublic: true }, String(before.body?.updatedAt))
  expect(opened.status, JSON.stringify(opened.body)).toBe(200)
  // A coach without the publish-name consent: the card names the role, not the person.
  await addMembership(request, token, { groupId, personId: input.coach, role: 'coach', validFrom: calendarDate(-30) })
}

test('TEST-SV07 the public section page and the open-event form speak the section words', async ({ page, request }) => {
  const club = await createClub(request, 'test-sv07-public')
  try {
    const admin = club.adminToken
    const pool = await createSection(request, admin, { name: 'Basen', discipline: 'swimming' })
    const pitch = await createSection(request, admin, { name: 'Piłka', discipline: 'football' })
    const coach = await createPerson(request, admin, {
      firstName: 'Irena',
      lastName: 'Publiczna',
      birthDate: '1990-05-05',
    })
    await publicSectionGroup(request, admin, { sectionId: pool, slug: 'basen', groupName: 'Delfinki', coach })
    await publicSectionGroup(request, admin, { sectionId: pitch, slug: 'pilka', groupName: 'Orliki', coach })
    // The open event of the swimming section publishes the club page; the section blocks are switched on after it.
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'sv07',
      sectionId: pool,
      categories: [
        { name: 'Sztafeta 2014', kind: 'team', birthYearFrom: 2014, birthYearTo: 2014, places: 8, feeStandard: 0 },
      ],
    })
    await publish(request, admin, event.clubSlug, ['events', 'description_schedule', 'coaches'])

    // The API: each section page answers its own words; the form answers the event section's.
    const swimming = await publicGet(request, `/api/club_core/public/${event.clubSlug}/sections/basen`)
    expect(swimming.status, JSON.stringify(swimming.body)).toBe(200)
    expect((swimming.body as SectionAnswer).section?.vocabulary).toBe('instruction')
    const football = await publicGet(request, `/api/club_core/public/${event.clubSlug}/sections/pilka`)
    expect(football.status, JSON.stringify(football.body)).toBe(200)
    expect((football.body as SectionAnswer).section?.vocabulary).toBe('sport')
    const form = await publicCall('GET', formApi(event.clubSlug, event.eventSlug))
    expect(form.status, form.text).toBe(200)
    expect(form.body?.vocabulary).toBe('instruction')

    // The browser, without a session, on a phone.
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/p/${event.clubSlug}/sections/basen`)
    const swimmingCards = page.getByTestId('public-block-classes')
    await expect(swimmingCards.getByText(uiText('club_core.public.classes.sectionCoach__instruction'))).toBeVisible()
    await expect(swimmingCards.getByText(uiText('club_core.public.classes.sectionCoach'))).toHaveCount(0)
    await page.goto(`/p/${event.clubSlug}/sections/pilka`)
    await expect(
      page.getByTestId('public-block-classes').getByText(uiText('club_core.public.classes.sectionCoach')),
    ).toBeVisible()

    await page.goto(`/p/${event.clubSlug}/events/${event.eventSlug}/signup`)
    await expect(page.getByTestId('open-event-signup-form')).toBeVisible()
    await page
      .locator(`[data-testid="open-event-signup-category"][data-category-id="${event.categories[0].id}"]`)
      .click()
    await page.getByTestId('open-event-signup-next').click()
    await expect(page.locator('[name="playersCount"]')).toBeVisible()
    await expect(page.getByText(uiText('open_events.public.signup.fields.playersCount__instruction'))).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
