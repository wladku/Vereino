import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, call, createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { addPart, cancelClubEvent, clubEventId, examplePlaces, readClubEvent } from '../_fixtures/club-events'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import { publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// Open tournaments spec TEST-OE01 (REQ-OE01, REQ-OE02, AC-OE01; phase 1, #1111). Rafał, coordinator of "Akademia
// piłkarska", organises the public club event "Turniej Mikołajkowy" of his section (one open part ten days ahead at an
// external hall). Through the API: a non-public event refuses sign-up (422 `event_not_public`), a deadline after the
// start is refused (422 `deadline_after_start`), a team category takes no member fee; a coordinator of another section
// and a coach who is not named get 404 and an empty list; another club's administrator gets 404. In the browser at
// 375 px Rafał opens `/club/open-events`, sets up sign-up with a deadline, a contact phone, two partner clubs (typed
// and picked from the club's institutions of type `club`), the coach Piotr as an organiser and two categories (a team
// one with places and a partner fee, an individual one with a member fee), axe clean in light and dark. Piotr then
// reads and saves the set-up as a named organiser but cannot change the organisers. The public event page shows the
// block with both categories and the deadline in English and Polish, light and dark, without sideways scroll; a stale
// version answers 409; switched off, the block hides (404); the cancelled club event shows "Cancelled".
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Detail = {
  clubEvent?: { id: string; isPublic: boolean }
  openEvent?: {
    id: string
    signupEnabled: boolean
    signupClosesAt: string | null
    contactPhone: string | null
    organizerPersonIds: string[]
    partnerClubs: { name: string; institutionId: string | null }[]
    updatedAt: string
  } | null
  categories?: {
    name: string
    kind: string
    places: number | null
    feeStandard: number
    feeMember: number | null
    feePartner: number | null
  }[]
  actingRole?: string
  canNameOrganisers?: boolean
  code?: string
}

type Board = {
  signupState?: string
  signupClosesAt?: string | null
  categories?: { name: string; full: boolean; feeStandard: number }[]
  code?: string
}

const setupUrl = (id: string) => `/api/open_events/events/${id}`

function save(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<Detail>(request, 'PUT', setupUrl(id), token, { data })
}

/** The sessionless public block (no token). */
async function board(request: APIRequestContext, clubSlug: string, eventSlug: string) {
  const response = await request.get(`/api/open_events/public/${clubSlug}/events/${eventSlug}/board`)
  return { status: response.status(), body: (await response.json().catch(() => null)) as Board | null }
}

async function listIds(request: APIRequestContext, token: string): Promise<string[]> {
  const list = await call<{ items?: { clubEventId: string }[]; total?: number }>(
    request,
    'GET',
    '/api/open_events/events',
    token,
  )
  expect(list.status, JSON.stringify(list.body)).toBe(200)
  return (list.body?.items ?? []).map((item) => item.clubEventId)
}

async function fillCategory(
  page: Page,
  index: number,
  values: {
    name: string
    kind: 'team' | 'individual'
    from: string
    to: string
    places?: string
    fees: Record<string, string>
  },
): Promise<void> {
  const row = page.getByTestId('open-event-category').nth(index)
  await row.getByTestId('category-name').fill(values.name)
  await row.getByTestId('category-kind').selectOption(values.kind)
  await row.getByTestId('category-year-from').fill(values.from)
  await row.getByTestId('category-year-to').fill(values.to)
  if (values.places) await row.getByTestId('category-places').fill(values.places)
  for (const [field, value] of Object.entries(values.fees)) await row.getByTestId(`category-fee-${field}`).fill(value)
}

test('TEST-OE01 an organiser sets up sign-up for a public club event and its public page shows the categories', async ({
  page,
  request,
  playwright,
}, testInfo) => {
  // Sessionless reads through a fresh context (lesson `sessionless-tests-new-request-context`).
  const anonymous = await playwright.request.newContext({ baseURL: process.env.BASE_URL || 'http://localhost:3000' })
  const club = await createClub(request, 'test-oe01')
  const other: Club = await createClub(request, 'test-oe01-other')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const fitness = await createStructure(request, admin, 'sections', { name: 'Ogólnorozwojowe' })
    const { hall } = await examplePlaces(request, club)
    const sparta = await createStructure(request, admin, 'institutions', { name: `Sparta ${tag}`, type: 'club' })
    const clubSlug = `oe01-${tag}`
    await publish(request, admin, clubSlug, ['events'])
    const rafal = await signedInStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Malinowski',
      role: 'coordinator',
      sectionId: academy,
    })
    const ewa = await signedInStaff(request, club, {
      firstName: 'Ewa',
      lastName: 'Fitness',
      role: 'coordinator',
      sectionId: fitness,
    })
    const piotr = await signedInStaff(request, club, { firstName: 'Piotr', lastName: 'Trener', role: 'coach' })

    const day = addDays(calendarDate(), 10)
    const eventSlug = `turniej-mikolajkowy-${tag}`
    const eventId = await clubEventId(request, rafal.token, {
      name: 'Turniej Mikołajkowy',
      publicSlug: eventSlug,
      sectionId: academy,
      placeId: hall,
      isPublic: true,
    })
    const part = await addPart(request, rafal.token, eventId, {
      title: 'Turniej otwarty',
      groupId: null,
      startsAt: zoneInstant(day, '10:00'),
      endsAt: zoneInstant(day, '16:00'),
    })
    expect(part.status, JSON.stringify(part.body)).toBe(201)
    const hiddenId = await clubEventId(request, rafal.token, {
      name: 'Sparing wewnętrzny',
      publicSlug: `sparing-${tag}`,
      sectionId: academy,
      placeId: hall,
    })
    const team = { name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, feeStandard: 15000 }

    // --- The API rules: a non-public event, a deadline after the start, a member fee on a team category ---
    const notPublic = await save(request, rafal.token, hiddenId, {
      signupEnabled: true,
      signupClosesAt: zoneInstant(addDays(day, -3), '20:00'),
      categories: [team],
    })
    expect(notPublic.status, JSON.stringify(notPublic.body)).toBe(422)
    expect(notPublic.body?.code).toBe('event_not_public')
    const late = await save(request, rafal.token, eventId, {
      signupEnabled: true,
      signupClosesAt: zoneInstant(day, '10:30'),
      categories: [team],
    })
    expect(late.status, JSON.stringify(late.body)).toBe(422)
    expect(late.body?.code).toBe('deadline_after_start')
    const memberFee = await save(request, rafal.token, eventId, {
      signupEnabled: false,
      signupClosesAt: null,
      categories: [{ ...team, feeMember: 10000 }],
    })
    expect(memberFee.status, JSON.stringify(memberFee.body)).toBe(422)
    expect(memberFee.body?.code).toBe('category_member_fee_team')

    // --- Who does not organise it: another section's coordinator, a coach not named, another club ---
    for (const token of [ewa.token, piotr.token, other.adminToken]) {
      const read = await call<Detail>(request, 'GET', setupUrl(eventId), token)
      expect(read.status, JSON.stringify(read.body)).toBe(404)
      expect(read.body?.code).toBe('open_event_not_found')
    }
    expect(await listIds(request, ewa.token)).not.toContain(eventId)
    expect(await listIds(request, piotr.token)).toEqual([])
    expect(await listIds(request, rafal.token)).toEqual(expect.arrayContaining([eventId, hiddenId]))

    // --- M-OE1 and M-OE2 at 375 px: Rafał sets up sign-up on the phone ---
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, rafal.userId, rafal.email)
    // The browser sign-in ends Rafał's API token (lesson `sign-in-browser-ends-the-api-token`).
    rafal.token = await getAuthToken(request, rafal.email, password)
    await page.goto('/club/open-events')
    const item = page.locator(`[data-testid="open-event-item"][data-club-event-id="${eventId}"]`)
    await expect(item).toBeVisible()
    await expect(item.getByTestId('open-event-item-status')).toHaveAttribute('data-status', 'none')
    await item.getByTestId('open-event-setup-link').click()
    await expect(page).toHaveURL(new RegExp(`/club/open-events/${eventId}/setup`))
    const form = page.getByTestId('open-event-setup-form')
    await expect(form).toBeVisible()
    await page.getByTestId('open-event-signup-enabled').check()
    await page.getByTestId('open-event-deadline-date').fill(addDays(day, -3))
    await page.getByTestId('open-event-deadline-time').fill('20:00')
    await page.getByTestId('open-event-contact-phone').fill('600 100 200')
    await page.getByTestId('open-event-partner-input').fill('KS Wola')
    await page.getByTestId('open-event-partner-add').click()
    await page.getByTestId('open-event-partner-institution').selectOption(sparta)
    await expect(page.getByTestId('open-event-partner-chip')).toHaveCount(2)
    await page.locator(`[data-testid="open-event-organiser"][data-person-id="${piotr.personId}"]`).check()
    await page.getByTestId('open-event-category-add').click()
    await fillCategory(page, 0, {
      name: 'Rocznik 2016',
      kind: 'team',
      from: '2016',
      to: '2016',
      places: '12',
      fees: { standard: '150', partner: '100' },
    })
    await page.getByTestId('open-event-category-add').click()
    await fillCategory(page, 1, {
      name: 'Trening otwarty',
      kind: 'individual',
      from: '2014',
      to: '2016',
      fees: { standard: '50', member: '30' },
    })
    await expectNoPageOverflow(page, 375)
    await page.getByTestId('open-event-save').click()
    await expect(page.getByTestId('open-event-saved')).toBeVisible()
    const violations: Record<string, unknown> = {}
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club/open-events/[id]/setup', async () => {
        await expect(page.getByTestId('open-event-setup-form')).toBeVisible()
        await expect(page.getByTestId('open-event-category')).toHaveCount(2)
      }),
    )

    const saved = await call<Detail>(request, 'GET', setupUrl(eventId), rafal.token)
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(saved.body?.openEvent).toMatchObject({
      signupEnabled: true,
      signupClosesAt: zoneInstant(addDays(day, -3), '20:00'),
      contactPhone: '600 100 200',
      organizerPersonIds: [piotr.personId],
    })
    expect(saved.body?.openEvent?.partnerClubs).toEqual([
      expect.objectContaining({ name: 'KS Wola', institutionId: null }),
      expect.objectContaining({ name: `Sparta ${tag}`, institutionId: sparta }),
    ])
    expect(saved.body?.categories).toEqual([
      expect.objectContaining({
        name: 'Rocznik 2016',
        kind: 'team',
        places: 12,
        feeStandard: 15000,
        feePartner: 10000,
        feeMember: null,
      }),
      expect.objectContaining({
        name: 'Trening otwarty',
        kind: 'individual',
        places: null,
        feeStandard: 5000,
        feeMember: 3000,
      }),
    ])
    expect(saved.body).toMatchObject({ actingRole: 'coordinator', canNameOrganisers: true })

    // --- Piotr, named organiser: reads and saves, but his list of organisers is ignored ---
    const asPiotr = await call<Detail>(request, 'GET', setupUrl(eventId), piotr.token)
    expect(asPiotr.status, JSON.stringify(asPiotr.body)).toBe(200)
    expect(asPiotr.body).toMatchObject({ actingRole: 'self', canNameOrganisers: false })
    expect(await listIds(request, piotr.token)).toEqual([eventId])
    const piotrSave = await save(request, piotr.token, eventId, {
      signupEnabled: true,
      signupClosesAt: saved.body?.openEvent?.signupClosesAt,
      contactPhone: '600 100 200',
      partnerClubs: saved.body?.openEvent?.partnerClubs,
      organizerPersonIds: [],
      categories: saved.body?.categories,
      updatedAt: saved.body?.openEvent?.updatedAt,
    })
    expect(piotrSave.status, JSON.stringify(piotrSave.body)).toBe(200)
    expect(piotrSave.body?.openEvent?.organizerPersonIds).toEqual([piotr.personId])
    // The first version is stale now.
    const stale = await save(request, rafal.token, eventId, {
      signupEnabled: true,
      signupClosesAt: saved.body?.openEvent?.signupClosesAt,
      categories: saved.body?.categories,
      updatedAt: saved.body?.openEvent?.updatedAt,
    })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)

    // --- P-OE1: the public block in English and Polish, light and dark, at 375 px ---
    const open = await board(anonymous, clubSlug, eventSlug)
    expect(open.status, JSON.stringify(open.body)).toBe(200)
    expect(open.body).toMatchObject({ signupState: 'open' })
    expect(open.body?.categories?.map((category) => [category.name, category.full])).toEqual([
      ['Rocznik 2016', false],
      ['Trening otwarty', false],
    ])
    await page.context().clearCookies()
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      const ready = async (): Promise<void> => {
        await expect(page.getByTestId('open-event-board')).toHaveAttribute('data-state', 'open')
        await expect(page.getByTestId('open-event-board-category')).toHaveCount(2)
        await expect(page.getByTestId('open-event-board-deadline')).toBeVisible()
      }
      await page.goto(`/p/${clubSlug}/events/${eventSlug}`)
      await expect(page.getByTestId('public-club-event-name')).toBeVisible()
      await ready()
      await expect(page.getByTestId('open-event-board')).toContainText(uiText('open_events.public.title'))
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `/p/[club]/events/[event] sign-up block (${locale})`, ready),
      )
    }
    expect(violations).toEqual({})

    // --- Switched off, the block hides; the cancelled club event shows "Cancelled" ---
    const current = await call<Detail>(request, 'GET', setupUrl(eventId), rafal.token)
    const off = await save(request, rafal.token, eventId, {
      signupEnabled: false,
      signupClosesAt: current.body?.openEvent?.signupClosesAt,
      categories: current.body?.categories,
      updatedAt: current.body?.openEvent?.updatedAt,
    })
    expect(off.status, JSON.stringify(off.body)).toBe(200)
    expect((await board(anonymous, clubSlug, eventSlug)).status).toBe(404)
    await page.goto(`/p/${clubSlug}/events/${eventSlug}`)
    await expect(page.getByTestId('public-club-event-name')).toBeVisible()
    await expect(page.getByTestId('open-event-board')).toHaveCount(0)
    const reopened = await save(request, rafal.token, eventId, {
      signupEnabled: true,
      signupClosesAt: off.body?.openEvent?.signupClosesAt,
      categories: off.body?.categories,
      updatedAt: off.body?.openEvent?.updatedAt,
    })
    expect(reopened.status, JSON.stringify(reopened.body)).toBe(200)
    const event = await readClubEvent(request, rafal.token, eventId)
    const cancelled = await cancelClubEvent(request, rafal.token, eventId, 'Śnieg', event.body?.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    await expect.poll(async () => (await board(anonymous, clubSlug, eventSlug)).body?.signupState).toBe('cancelled')
    await page.goto(`/p/${clubSlug}/events/${eventSlug}`)
    await expect(page.getByTestId('open-event-board')).toHaveAttribute('data-state', 'cancelled')
    // A cancelled club event takes no further set-up.
    const afterCancel = await call<Detail>(request, 'GET', setupUrl(eventId), rafal.token)
    const refused = await save(request, rafal.token, eventId, {
      signupEnabled: true,
      signupClosesAt: afterCancel.body?.openEvent?.signupClosesAt,
      categories: afterCancel.body?.categories,
      updatedAt: afterCancel.body?.openEvent?.updatedAt,
    })
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('event_cancelled')
  } finally {
    await anonymous.dispose()
    await other.cleanup()
    await club.cleanup()
  }
})
