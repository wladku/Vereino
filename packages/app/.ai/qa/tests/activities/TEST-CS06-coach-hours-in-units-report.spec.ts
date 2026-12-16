import { expect, test, type APIRequestContext } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { createActivity, getOccurrence, moveOccurrence, zoneInstant } from '../_fixtures/activities'
import { familyFor, saveAttendanceList, sessionsOf } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Coach substitutions spec TEST-CS06 (REQ-CS07, AC-CS05, DD-CS09, Q-CS05; phase 3, #1583): last month Marek leads
// trainings of 60 and 90 minutes and a 120-minute match; a 75-minute training of his is handed over to Bartek, who
// closes it. The coach units report adds the minutes led (the calendar length of the sessions led) and the minutes taken
// over — Marek 270 / 0, Bartek 75 / 75 — while the units stay what they were (Marek planned 3, handed over 1, balance 2,
// matches 1; Bartek taken over 1, balance 1). The CSV keeps its old columns in their places and appends hours and hours
// as substitute, with one decimal (a decimal comma in the Polish CSV, whose separator is `;`). In the browser the
// administrator opens the report on that month from `?month=` and reads the two hours columns; Marek's "My units" on
// the phone (375 px, English and Polish, light and dark) shows his hours.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type ReportRow = {
  personId: string
  planned: number
  handedOver: number
  takenOver: number
  balance: number
  matches: number
  trips: number
  minutesLed: number
  minutesTakenOver: number
}
type Report = { items?: ReportRow[] }

/** The month before `month` (`YYYY-MM`). */
function previousMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthNumber - 2, 1))
  return `${String(date.getUTCFullYear())}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

async function unitsCsv(request: APIRequestContext, token: string, month: string, locale: 'en' | 'pl') {
  const response = await request.get(`/api/activities/reports/coach-units?month=${month}&format=csv`, {
    headers: { authorization: `Bearer ${token}`, cookie: `locale=${locale}` },
  })
  expect(response.status()).toBe(200)
  return response.text()
}

/** A training slot of a new weekly series today, at its own hour, so no two series of a coach collide. */
let nextSlot = 6

/**
 * A session of last month to close later: the first session of a new weekly series (a one-off event cannot be a
 * training), moved by the administrator to `day` `times.from`–`times.to`; returns it with its version.
 */
async function pastSession(
  request: APIRequestContext,
  club: Club,
  input: { groupId: string; placeId: string; name: string; type: string; coachPersonId: string; day: string },
  times: { from: string; to: string },
): Promise<{ id: string; version: string }> {
  const slot = String(nextSlot).padStart(2, '0')
  nextSlot += 1
  const { id: activityId } = await createActivity(request, club.adminToken, {
    groupId: input.groupId,
    name: input.name,
    type: input.type,
    placeId: input.placeId,
    coachPersonId: input.coachPersonId,
    startsOn: calendarDate(),
    startTime: `${slot}:00`,
    endTime: `${slot}:45`,
  })
  const first = (await sessionsOf(request, club, activityId)).at(0)
  if (!first) throw new Error(`[test] ${input.name} has no session`)
  const moved = await moveOccurrence(
    request,
    club.adminToken,
    first.id,
    { startAt: zoneInstant(input.day, times.from), endAt: zoneInstant(input.day, times.to) },
    first.updatedAt,
  )
  expect(moved.status, JSON.stringify(moved.body)).toBe(200)
  return { id: first.id, version: String(moved.body?.updatedAt) }
}

async function close(request: APIRequestContext, token: string, id: string, version: string) {
  const closed = await saveAttendanceList(request, token, id, { entries: [], complete: true }, version)
  expect(closed.status, JSON.stringify(closed.body)).toBe(200)
}

const rowOf = (body: Report | null, personId: string) => body?.items?.find((row) => row.personId === personId)

test('TEST-CS06 the coach units report, its CSV and My units show the hours led and taken over', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-cs06')
  try {
    const month = previousMonth(calendarDate().slice(0, 7))
    const family = await familyFor(request, club)
    const marek = family.coach
    const bartek = await signedInStaff(request, club, { firstName: 'Bartek', lastName: 'Zastępca', role: 'coach' })
    const base = { groupId: family.zaki, placeId: family.pitch, coachPersonId: marek.personId }

    const sixty = await pastSession(
      request,
      club,
      { ...base, name: 'Trening 60', type: 'training', day: `${month}-10` },
      { from: '16:00', to: '17:00' },
    )
    const handed = await pastSession(
      request,
      club,
      { ...base, name: 'Trening 75', type: 'training', day: `${month}-11` },
      { from: '16:00', to: '17:15' },
    )
    const ninety = await pastSession(
      request,
      club,
      { ...base, name: 'Trening 90', type: 'training', day: `${month}-12` },
      { from: '16:00', to: '17:30' },
    )
    const match = await pastSession(
      request,
      club,
      { ...base, name: 'Mecz ligowy', type: 'match', day: `${month}-13` },
      { from: '10:00', to: '12:00' },
    )
    // The coordinator gives the 75-minute training to Bartek, who closes it.
    const assigned = await call<{ updatedAt?: string }>(
      request,
      'POST',
      `/api/activities/occurrences/${handed.id}/coach`,
      family.academyCoordinator.token,
      { data: { coachPersonId: bartek.personId }, headers: { [OPTIMISTIC_LOCK_HEADER]: handed.version } },
    )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)
    const reread = await getOccurrence(request, club.adminToken, handed.id)
    await close(request, marek.token, sixty.id, sixty.version)
    await close(request, bartek.token, handed.id, String(reread.body?.updatedAt))
    await close(request, marek.token, ninety.id, ninety.version)
    await close(request, marek.token, match.id, match.version)

    // --- The report: minutes next to unchanged units ---
    const admin = await call<Report>(
      request,
      'GET',
      `/api/activities/reports/coach-units?month=${month}`,
      club.adminToken,
    )
    expect(admin.status, JSON.stringify(admin.body)).toBe(200)
    expect(rowOf(admin.body, marek.personId)).toMatchObject({
      planned: 3,
      handedOver: 1,
      takenOver: 0,
      balance: 2,
      matches: 1,
      trips: 0,
      minutesLed: 60 + 90 + 120,
      minutesTakenOver: 0,
    })
    expect(rowOf(admin.body, bartek.personId)).toMatchObject({
      planned: 0,
      handedOver: 0,
      takenOver: 1,
      balance: 1,
      minutesLed: 75,
      minutesTakenOver: 75,
    })
    // Marek's own row carries the same minutes.
    const own = await call<Report>(
      request,
      'GET',
      `/api/activities/reports/coach-units?month=${month}&mine=1`,
      marek.token,
    )
    expect(own.body?.items).toHaveLength(1)
    expect(own.body?.items?.at(0)).toMatchObject({ minutesLed: 270, minutesTakenOver: 0 })

    // --- The CSV: the old columns in their places (no contract → an empty amount), the hours appended last ---
    const english = (await unitsCsv(request, club.adminToken, month, 'en')).split('\r\n')
    expect(english[0].split(',')).toHaveLength(10)
    expect(english[0].split(',').slice(-2)).toEqual([
      uiTextIn('en', 'activities.reports.coachUnits.columns.hoursLed'),
      uiTextIn('en', 'activities.reports.coachUnits.columns.hoursTakenOver'),
    ])
    expect(english).toContain('Marek Trener,3,1,0,2,1,0,,4.5,0.0')
    expect(english).toContain('Bartek Zastępca,0,0,1,1,0,0,,1.3,1.3')
    const polish = (await unitsCsv(request, club.adminToken, month, 'pl')).split('\r\n')
    expect(polish[0].split(';').slice(-2)).toEqual([
      uiTextIn('pl', 'activities.reports.coachUnits.columns.hoursLed'),
      uiTextIn('pl', 'activities.reports.coachUnits.columns.hoursTakenOver'),
    ])
    expect(polish).toContain('Marek Trener;3;1;0;2;1;0;;4,5;0,0')
    expect(polish).toContain('Bartek Zastępca;0;0;1;1;0;0;;1,3;1,3')

    // --- The backend report on that month (the monthly summary's link) ---
    expect((await updateClubSettings(request, club.adminToken, { defaultLocale: 'en' })).status).toBe(200)
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, adminPassword)
    await page.goto(`/backend/activities/reports/coach-units?month=${month}`)
    await expect(page.getByTestId('coach-units-month')).toHaveValue(month)
    await expect(
      page.getByRole('columnheader', { name: uiText('activities.reports.coachUnits.columns.hoursLed') }),
    ).toBeVisible()
    await expect(
      page.getByRole('columnheader', { name: uiText('activities.reports.coachUnits.columns.hoursTakenOver') }),
    ).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'Marek Trener' })).toContainText('4.5')
    await expect(page.getByRole('row').filter({ hasText: 'Bartek Zastępca' })).toContainText('1.3')
    await expect(page.getByTestId('coach-units-hours-note')).toHaveText(
      uiText('activities.reports.coachUnits.hoursNote'),
    )
    // The month follows the URL (#1606): a month chosen on the page is written to `?month=`, and a URL change without
    // a reload — as when a summary notice for another month is opened on this page — shows the URL's month.
    const earlier = previousMonth(month)
    await page.getByRole('button', { name: uiText('activities.reports.coachUnits.previousMonth') }).click()
    await expect(page).toHaveURL(new RegExp(`[?&]month=${earlier}(&|$)`))
    await expect(page.getByTestId('coach-units-month')).toHaveValue(earlier)
    await expect(page.getByRole('row').filter({ hasText: 'Marek Trener' })).toHaveCount(0)
    await page.evaluate((target) => {
      window.history.pushState(null, '', `/backend/activities/reports/coach-units?month=${target}`)
    }, month)
    await expect(page.getByTestId('coach-units-month')).toHaveValue(month)
    await expect(page.getByRole('row').filter({ hasText: 'Marek Trener' })).toContainText('4.5')

    // --- My units on the phone: Marek's hours, both locales and both modes ---
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, marek.userId, marek.email)
    await page.goto(`/club/coach/units?month=${month}`)
    await expect(page.getByTestId('club-units-balance')).toHaveText('2')
    await expect(page.getByTestId('club-units-hours-led')).toHaveText('4.5')
    await expect(page.getByTestId('club-units-hours-taken-over')).toHaveText('0.0')
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      `/club/coach/units?month=${month}`,
      async () => {
        await expect(page.getByTestId('club-units-hours-led')).toBeVisible()
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})
    await expectNoPageOverflow(page)
    expect((await updateClubSettings(request, club.adminToken, { defaultLocale: 'pl' })).status).toBe(200)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl')
    await expect(page.getByTestId('club-units-hours-led')).toHaveText('4,5')
    await expect(page.getByTestId('club-units-hours-note')).toHaveText(
      uiTextIn('pl', 'activities.reports.coachUnits.hoursNote'),
    )
  } finally {
    await club.cleanup()
  }
})
