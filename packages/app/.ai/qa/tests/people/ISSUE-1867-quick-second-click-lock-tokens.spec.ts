import { expect, test, type Locator, type Page } from '@playwright/test'
import { addDays, weekdayOf } from '../_fixtures/activities'
import { declare, familyFor, oneOff, personOf, readCalendarItem } from '../_fixtures/attendance'
import { getAuthToken } from '../_fixtures/auth'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { askForSeat, liftsClubFor, offerSeats, readyToLift, sessionLifts } from '../_fixtures/lifts'
import { createGuardianship, guardianships } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// #1867 (follow-up of #1795): three lists sent a row's `updatedAt` as its lock token and released their buttons
// before the refresh that brings the new one. A quick second click on the same row (a double click) then sent the
// spent token and the server answered 409 ("record changed"). Each test clicks a write twice without waiting: the
// second click must either wait until the row holds its new token (and then find nothing left to do) or go through,
// never answer 409. The fourth component the follow-up named, `RolesPanel`, was checked and is not affected.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** Collects every write the page sent under `pathPrefix` with its answer status. */
function recordWrites(page: Page, pathPrefix: string): { method: string; path: string; status: number }[] {
  const writes: { method: string; path: string; status: number }[] = []
  page.on('response', (response) => {
    const method = response.request().method()
    const path = new URL(response.url()).pathname
    if (WRITE_METHODS.has(method) && path.startsWith(pathPrefix))
      writes.push({ method, path, status: response.status() })
  })
  return writes
}

/**
 * Slows every API read down once `arm()` was called, as on a slow phone connection. A local refetch takes a few
 * milliseconds, and Playwright re-checks a disabled button only after 20, 100 and 500 ms, so without the delay the
 * window between the released button and the finished refresh is too short to hit reliably.
 */
async function slowReadsAfterArm(page: Page): Promise<{ arm: () => void }> {
  let armed = false
  await page.route('**/api/**', async (route) => {
    if (armed && route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, 1_500))
    await route.continue()
  })
  return {
    arm: () => {
      armed = true
    },
  }
}

/**
 * The quick second click: Playwright clicks as soon as the button is enabled again. Once the fixed list has refreshed,
 * the button may be gone or disabled for good, so a click that finds nothing to do within a few seconds is fine.
 */
async function secondClick(button: Locator) {
  await button.click({ timeout: 5_000 }).catch(() => undefined)
}

test('ISSUE-1867 guardianships panel: a second Save right after the first sends no spent lock token', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1867-guardianship')
  try {
    const guardian = await createPerson(request, club.adminToken, {
      firstName: 'Ewa',
      lastName: 'Szybka',
      birthDate: birthDateTurning(40),
    })
    const ward = await createPerson(request, club.adminToken, {
      firstName: 'Kuba',
      lastName: 'Szybki',
      birthDate: birthDateTurning(10),
    })
    const guardianshipId = await createGuardianship(request, club.adminToken, {
      guardianPersonId: guardian,
      wardPersonId: ward,
      validFrom: calendarDate(-20),
    })

    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const token = await getAuthToken(request, club.tenant.email, password)
    const writes = recordWrites(page, '/api/people/guardianships')
    const reads = await slowReadsAfterArm(page)

    await page.goto(`/backend/people/persons/${ward}`)
    await page.getByRole('tab', { name: uiText('people.persons.tabs.guardianship', { exact: true }) }).click()
    const row = page.getByTestId('people-guardianship-row')
    await expect(row).toHaveCount(1)
    await row.getByRole('button', { name: uiText('people.guardianships.actions.edit', { exact: true }) }).click()
    await row.locator(`#valid-from-${guardianshipId}`).fill(calendarDate(-40))
    const save = row.getByRole('button', { name: uiText('people.common.save', { exact: true }) })
    reads.arm()
    await save.click()
    await secondClick(save)

    await expect(row.getByTestId('people-guardianship-period')).toContainText(calendarDate(-40))
    await expect(page.getByText(uiText('ui.forms.flash.recordModified'))).toHaveCount(0)
    expect(writes.filter((write) => write.status === 409)).toEqual([])
    expect(writes.filter((write) => write.method === 'PUT').length).toBeGreaterThanOrEqual(1)
    const stored = await guardianships(request, token, `personId=${ward}`)
    expect(stored.items[0]?.validFrom, stored.raw).toBe(calendarDate(-40))
  } finally {
    await club.cleanup()
  }
})

test('ISSUE-1867 club session page: a second "Not attending" right after the first sends no spent lock token', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1867-declaration')
  try {
    const family = await familyFor(request, club)
    const matchDay = addDays(calendarDate(), 3)
    const match = await oneOff(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ligowy',
      type: 'match',
      weekday: weekdayOf(matchDay),
      fromDaysAhead: 3,
      start: '10:00',
      end: '11:30',
    })
    // The guardian's own answer is final at once; the page then offers "Not attending" with this lock token.
    const first = await declare(request, family.guardian.token, {
      occurrenceId: match.session.id,
      personId: family.younger.personId,
      declared: 'yes',
    })
    expect(first.status, JSON.stringify(first.body)).toBe(201)

    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    const guardianToken = await getAuthToken(request, family.guardian.email, password)
    const writes = recordWrites(page, '/api/activities/attendance')
    const reads = await slowReadsAfterArm(page)

    await page.goto(`/club/occurrences/${match.session.id}`)
    const younger = page.getByTestId('club-session-person').filter({ hasText: family.younger.firstName })
    const notAttending = younger.locator('button[data-declared="no"]')
    await expect(notAttending).toBeEnabled()
    reads.arm()
    await notAttending.click()
    await secondClick(notAttending)

    await expect(notAttending).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText(uiText('ui.forms.flash.recordModified'))).toHaveCount(0)
    expect(writes.filter((write) => write.status === 409)).toEqual([])
    const stored = await readCalendarItem(request, guardianToken, match.session.id, 'as=guardian')
    expect(stored.status, JSON.stringify(stored.body)).toBe(200)
    expect(personOf(stored.body as never, family.younger.personId).declaration?.declared).toBe('no')
  } finally {
    await club.cleanup()
  }
})

test('ISSUE-1867 session lifts: a second "Accept" right after the first sends no spent lock token', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1867-lifts')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g3.token, occurrence)
    const offer = await offerSeats(request, lifts.g3.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    expect(offer.status, JSON.stringify(offer.body)).toBe(201)
    const ask = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
      targetOfferId: offer.body?.id,
    })
    expect(ask.status, JSON.stringify(ask.body)).toBe(201)

    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, lifts.g3.userId, lifts.g3.email)
    const driverToken = await getAuthToken(request, lifts.g3.email, password)
    const writes = recordWrites(page, '/api/lifts/requests')
    const reads = await slowReadsAfterArm(page)

    await page.goto(`/club/occurrences/${occurrence}`)
    const accept = page.getByTestId('lifts-decision').getByTestId('lifts-accept')
    await expect(accept).toBeEnabled()
    reads.arm()
    await accept.click()
    await secondClick(accept)

    await expect(page.getByTestId('lifts-decision')).toHaveCount(0)
    await expect(page.getByText(uiText('ui.forms.flash.recordModified'))).toHaveCount(0)
    // The request was accepted once; the second click found the decision gone and sent nothing.
    expect(writes).toEqual([
      { method: 'POST', path: `/api/lifts/requests/${String(ask.body?.id)}/accept`, status: 200 },
    ])
    const view = await sessionLifts(request, driverToken, occurrence)
    expect(view.status, JSON.stringify(view.body)).toBe(200)
    expect(
      view.body?.myLifts.some((lift) => lift.requestId === ask.body?.id),
      JSON.stringify(view.body),
    ).toBe(true)
  } finally {
    await club.cleanup()
  }
})
