import { expect, test, type Page } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { getAuthToken } from '../_fixtures/auth'
import {
  addDays,
  createEvent,
  getActivity,
  nextWeekday,
  postActivity,
  updateActivity,
  zoneInstant,
} from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { getGroup, updateGroup } from '../_fixtures/groups'
import { actionLogEntries } from '../_fixtures/people'
import { publicGet, publish, putSectionPublic } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// Issue #1576 (owner decision item 7 on #1541; club spec REQ-027, navigation spec REQ-N13): the organiser's public notes
// on a one-off event. The Żaki coach creates a match on the phone form (375 px) with public notes and an internal note;
// a second match through the API has an internal description only. P-06 (`GET /api/club_core/public/{slug}/events`
// and `/p/{slug}/events` in pl and en at 375 px) shows the notes on the first match's card as plain text with their
// line breaks and nothing extra on the second; no internal description ever reaches the public JSON. A series with
// notes answers 422 `public_notes_requires_one_off` and 2001 characters 422 `public_notes_too_long`, both at
// `publicNotes`. The administrator edits the notes in the panel form (B-14), P-06 follows, and the undo of that edit
// restores the old notes.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type PublicEventItem = { name: string; notes: string | null }
type EventsPage = { upcoming: PublicEventItem[]; past: PublicEventItem[] }

const NOTES = 'Wstęp wolny dla kibiców\nStart 10:00, zapisy na miejscu'
const EDITED = 'Wpisowe 20 zł\nZapisy do piątku'
const INTERNAL = `Tylko dla trenerów ${uniqueSuffix()}`
const INTERNAL_API = `Wewnętrzny opis ${uniqueSuffix()}`

async function setGuestLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('ISSUE-1576 public notes of a one-off event: the coach writes them, P-06 shows them, the description stays internal, refusals, panel edit and undo', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(600_000)
  const club = await createClub(request, 'issue-1576')
  try {
    const family = await familyFor(request, club)
    const slug = `i1576-${uniqueSuffix()}`
    const admin = club.adminToken
    expect(
      (await putSectionPublic(request, admin, family.academy, { isPublic: true, publicSlug: 'akademia' })).status,
    ).toBe(200)
    const before = await getGroup(request, admin, family.zaki)
    const madePublic = await updateGroup(
      request,
      admin,
      { id: family.zaki, isPublic: true },
      String(before.body?.updatedAt),
    )
    expect(madePublic.status, JSON.stringify(madePublic.body)).toBe(200)
    await publish(request, admin, slug, ['description_schedule', 'events'], { shortName: 'Klub 1576' })
    const saturday = nextWeekday(addDays(calendarDate(), 3), 'SA')
    const sunday = addDays(saturday, 1)

    // The coach creates the match on the phone form with public notes and an internal note.
    page.setDefaultTimeout(30_000)
    const coachPassword = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const coachToken = await getAuthToken(request, family.coach.email, coachPassword)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club/events/new')
    await expect(page.getByTestId('club-event-form')).toBeVisible()
    await page.getByTestId('club-event-type-match').click()
    await page.getByTestId('club-event-name').fill('Mecz z notatkami')
    await page.getByTestId('club-event-place').click()
    await page.getByRole('option', { name: 'Boisko A' }).click()
    await page.getByTestId('club-event-date').fill(saturday)
    await page.getByTestId('club-event-start').fill('10:00')
    await page.getByTestId('club-event-end').fill('12:00')
    await page.getByTestId('club-event-note').fill(INTERNAL)
    await page.getByTestId('club-event-public-notes').fill(`  ${NOTES}  `)
    await expectNoPageOverflow(page)
    const created = page.waitForResponse(
      (response) => response.url().endsWith('/api/activities/events') && response.request().method() === 'POST',
    )
    await page.getByTestId('club-event-submit').click()
    const answer = await created
    expect(answer.status(), await answer.text()).toBe(201)
    const matchId = String(((await answer.json()) as { id?: string }).id)
    const stored = await getActivity(request, admin, matchId)
    expect(stored.body).toMatchObject({ publicNotes: NOTES, description: INTERNAL })

    // A second match through the API: an internal description, no notes.
    const plain = await createEvent(request, coachToken, {
      groupId: family.zaki,
      type: 'match',
      name: 'Mecz bez notatek',
      placeId: family.pitch,
      startsAt: zoneInstant(sunday, '10:00'),
      endsAt: zoneInstant(sunday, '12:00'),
      description: INTERNAL_API,
      publicNotes: '   ',
    })
    expect(plain.status, JSON.stringify(plain.body)).toBe(201)
    expect((await getActivity(request, admin, String(plain.body?.id))).body).toMatchObject({ publicNotes: null })

    // Refusals at `publicNotes`: a series with notes, and 2001 characters.
    const series = await postActivity(request, admin, {
      groupId: family.zaki,
      name: 'Treningi z notatkami',
      type: 'training',
      placeId: family.pitch,
      recurrenceRule: 'FREQ=WEEKLY;BYDAY=TU',
      startsOn: addDays(calendarDate(), 1),
      startTime: '17:00',
      endTime: '18:00',
      publicNotes: 'Wstęp wolny',
    })
    expect(series.status, JSON.stringify(series.body)).toBe(422)
    expect(series.body).toMatchObject({ code: 'public_notes_requires_one_off', field: 'publicNotes' })
    const tooLong = await createEvent(request, coachToken, {
      groupId: family.zaki,
      type: 'tournament',
      name: 'Za długie notatki',
      placeId: family.pitch,
      startsAt: zoneInstant(addDays(sunday, 7), '10:00'),
      endsAt: zoneInstant(addDays(sunday, 7), '12:00'),
      publicNotes: 'x'.repeat(2001),
    })
    expect(tooLong.status, JSON.stringify(tooLong.body)).toBe(422)
    expect(tooLong.body).toMatchObject({ code: 'public_notes_too_long', field: 'publicNotes' })
    const turnedIntoSeries = await updateActivity(
      request,
      admin,
      { id: matchId, recurrenceRule: 'FREQ=WEEKLY;BYDAY=SA' },
      stored.body?.updatedAt,
    )
    expect(turnedIntoSeries.status, JSON.stringify(turnedIntoSeries.body)).toBe(422)
    expect(turnedIntoSeries.body).toMatchObject({ code: 'public_notes_requires_one_off', field: 'publicNotes' })

    // P-06's JSON: the notes on the first match, null on the second, never an internal description.
    const readPublic = async () => {
      const result = await publicGet(request, `/api/club_core/public/${slug}/events`)
      expect(result.status, JSON.stringify(result.body)).toBe(200)
      return result.body as unknown as EventsPage
    }
    const page1 = await readPublic()
    expect(page1.upcoming.map((item) => [item.name, item.notes])).toEqual([
      ['Mecz z notatkami', NOTES],
      ['Mecz bez notatek', null],
    ])
    expect(JSON.stringify(page1)).not.toContain(INTERNAL)
    expect(JSON.stringify(page1)).not.toContain(INTERNAL_API)

    // The browser at 375 px in pl and en, light and dark: the notes under the first card only, with their line breaks.
    await prepareForAccessibilityScan(page)
    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      await setGuestLocale(page, locale)
      await page.goto(`/p/${slug}/events`)
      const cards = page.getByTestId('public-events-upcoming').getByTestId('public-event')
      await expect(cards).toHaveCount(2)
      await expect(cards.nth(0).getByTestId('public-event-notes')).toHaveText(NOTES, { useInnerText: true })
      await expect(cards.nth(1).getByTestId('public-event-notes')).toHaveCount(0)
      await expect(page.getByText(INTERNAL)).toHaveCount(0)
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await page.reload()
        await expect(page.getByTestId('public-event-notes')).toBeVisible()
        const found = await scanBlockingViolations(page, testInfo, {})
        if (found.length > 0) violations[`/p/[slug]/events ${locale} (${colorScheme})`] = found
      }
      await expectNoPageOverflow(page)
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    }
    expect(violations).toEqual({})

    // The administrator edits the notes in the panel form; P-06 follows.
    await page.setViewportSize({ width: 1280, height: 900 })
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const adminToken = await getAuthToken(request, club.tenant.email, adminPassword)
    await page.goto(`/backend/activities/activities/${matchId}`)
    const notesField = page.locator('[data-crud-field-id="publicNotes"] textarea')
    await expect(notesField).toHaveValue(NOTES)
    await expect(page.locator('[data-crud-field-id="publicNotes"]')).toContainText(
      uiText('activities.fields.publicNotes.help'),
    )
    await notesField.fill(EDITED)
    await page
      .getByRole('button', { name: uiText('activities.club.attendance.save', { exact: true }) })
      .first()
      .click()
    await expect.poll(async () => (await getActivity(request, adminToken, matchId)).body?.publicNotes).toBe(EDITED)
    expect((await getActivity(request, adminToken, matchId)).body?.description).toBe(INTERNAL)
    expect((await readPublic()).upcoming[0]).toMatchObject({ name: 'Mecz z notatkami', notes: EDITED })

    // The undo of the edit restores the old notes on P-06.
    const updateLog = (await actionLogEntries(request, adminToken, matchId)).find(
      (entry) => entry.commandId === 'activities.activities.update',
    )
    expect(updateLog?.undoToken).toBeTruthy()
    const undone = await undoByToken(request, adminToken, String(updateLog?.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    expect((await getActivity(request, adminToken, matchId)).body?.publicNotes).toBe(NOTES)
    expect((await readPublic()).upcoming[0]).toMatchObject({ name: 'Mecz z notatkami', notes: NOTES })
  } finally {
    await club.cleanup()
  }
})
