import { expect, test, type Page } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { clubEventId, examplePlaces, makePublic, partIds } from '../_fixtures/club-events'
import { create } from '../_fixtures/club-structure'
import { createGroup } from '../_fixtures/groups'
import { publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// Mockup P-07 on the public tournament page (#1776, E57-S03): above the event's name the line "Tournament · {club}",
// after the schedule "Questions: call the club, {phone}." as a phone link. The phone is the club's published contact
// (`contactPhone` with the `contact` block); without that block the questions line is gone and the kicker stays.
// Both locales, 375 px; a screenshot of each state is attached to the report.
test.describe.configure({ timeout: 300_000 })

const PHONE = '600 100 200'

async function setGuestLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('ISSUE-1776 the event page shows "Tournament · {club}" and the club phone line only with the contact block', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1776-event-page-lines')
  try {
    const admin = club.adminToken
    const slug = `i1776-${uniqueSuffix()}`
    const section = await create(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const group = await createGroup(request, admin, { sectionId: section, name: 'Orlik młodszy', kind: 'team' })
    const { hall } = await examplePlaces(request, club)
    const day = addDays(calendarDate(), 7)
    const cup = await clubEventId(request, admin, { name: 'VICTORIA CUP 2027', sectionId: section, placeId: hall })
    await partIds(request, admin, cup, {
      title: 'Turniej Orlika Młodszego',
      groupId: group,
      startsAt: zoneInstant(day, '09:00'),
      endsAt: zoneInstant(day, '14:00'),
    })
    await makePublic(request, admin, cup)
    await publish(request, admin, slug, ['events', 'contact'], { shortName: 'KS Victoria', contactPhone: PHONE })

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const eventPath = `/p/${slug}/events/victoria-cup-2027`
    for (const locale of ['pl', 'en'] as const) {
      await setGuestLocale(page, locale)
      await page.goto(eventPath)
      await expect(page.getByTestId('public-club-event-name')).toHaveText('VICTORIA CUP 2027')
      await expect(page.getByTestId('public-club-event-kicker')).toHaveText(
        uiText('club_core.public.clubEvent.kicker', { params: { club: 'KS Victoria' } }),
      )
      const questions = page.getByTestId('public-club-event-questions')
      await expect(questions).toHaveText(uiText('club_core.public.clubEvent.questions', { params: { phone: PHONE } }))
      await expect(questions.getByRole('link')).toHaveAttribute('href', 'tel:600100200')
      await testInfo.attach(`event-page-with-phone-${locale}`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: 'image/png',
      })
    }

    // The contact block off: the API sends no phone, so no questions line; the kicker stays.
    await publish(request, admin, slug, ['events'], { shortName: 'KS Victoria', contactPhone: PHONE })
    await setGuestLocale(page, 'en')
    await page.goto(eventPath)
    await expect(page.getByTestId('public-club-event-kicker')).toHaveText(
      uiText('club_core.public.clubEvent.kicker', { params: { club: 'KS Victoria' } }),
    )
    await expect(page.getByTestId('public-club-event-part')).toHaveCount(1)
    await expect(page.getByTestId('public-club-event-questions')).toHaveCount(0)
    await testInfo.attach('event-page-without-phone-en', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })
  } finally {
    await club.cleanup()
  }
})
