import { expect, test, type APIRequestContext, type Page, type Response } from '@playwright/test'
import { deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, nextWeekday, zoneInstant } from '../_fixtures/activities'
import { getAuthToken, signInBrowserContext } from '../_fixtures/auth'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createAccount,
  createClub,
  createPerson,
  mercato,
  testEmailFor,
  type Club,
} from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import {
  childApplication,
  confirmApplication,
  confirmToken as applicationConfirmToken,
  createGroup,
  openApplications,
  submitApplication,
} from '../_fixtures/enrolment'
import { ORLIK_HOURS, bulkAvailability, postRate, setOpeningHours } from '../_fixtures/facilities'
import { confirmationToken, requestForm, submitRequest, verifyRequest } from '../_fixtures/facility-requests'
import { signedInStaff } from '../_fixtures/groups'
import { personVersion } from '../_fixtures/medical'
import { updateClubSettings } from '../_fixtures/members'
import { uniqueAddress } from '../_fixtures/messaging'
import {
  confirmEntry,
  confirmToken as entryConfirmToken,
  openEventWithSignup,
  submitEntry,
  teamEntry,
} from '../_fixtures/open-events'
import { createGuardianship, setConsents } from '../_fixtures/people'
import {
  clubCoreCli,
  clubPilotOf,
  createCliClub,
  markCounted,
  operatorSession,
  pilotOf,
  pilotWrite,
  reminderDeliveries,
  removeCliClub,
  runPilotDaily,
  signInWithNewPassword,
  startEndingIn,
  type CliClub,
  type DailyRun,
} from '../_fixtures/pilot-register'
import { setPlacePublic } from '../_fixtures/public-places'
import { publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// TEST-PR09 (pilot register spec REQ-PR12, PR-AC-12, J-PR05; #1027): the lapse rule behind the operator switch
// `VEREINO_PILOT_LAPSE_RULE`. A counted club past its end without a decision, with its administrator, a coach and a
// guardian. (a) With the switch off the daily job moves nothing past `no_decision`, sends no lapse notice and every
// route works, however long ago the pilot ended. (b) With the switch on: the grace starts on the first run (never
// retroactively), read-only after 14 days (the job sets the club's 90-day offboarding notice: the administrator reads
// and exports, every save answers 403 `club_read_only`, the coach and the guardian get 403 `club_access_lapsed` and
// the message page at 375 px in Polish), notices 30 and 7 days before the deletion date, then "Do usunięcia" — nothing
// deleted, the `delete-club` dry run lists and deletes nothing. Marking the club paid clears the lapse, withdraws the
// notice and every role works again; another club is never touched. The app runs with the switch on (the runner); the
// job's switch is the CLI's (`runPilotDaily`), and the clock is moved by shifting the stored dates.
// #1233 (security report M-1, M-2; revised after the owner's review on #1255): while the club is read-only or due for
// deletion the data-subject rights stay open — the guardian reads and corrects their own data, withdraws a ward's
// consent through the API and, at 375 px, from the message page through the profile to the ward page, and files a
// departure request; the administrator withdraws a consent on a person's behalf, corrects a person, records a
// departure request, erases a person and records a departure — while every other club route and write stays refused.
// Every sessionless public intake of the club answers 403 `club_unavailable` instead of taking a new person's data:
// a section application and the confirmation link of one sent during the grace (the page shows "club unavailable"),
// an open event entry and its confirmation, a rental request and its verification; applications work again once paid.
test.describe.configure({ timeout: 900_000 })

const ZONE = 'Europe/Warsaw'
const ON = { VEREINO_PILOT_LAPSE_RULE: 'on' }

type Person = { userId: string; email: string; token: string }
type Coded = { code?: string } | null

function expectRefused(answer: { status: number; text?: string; body?: unknown }, code: string): void {
  expect(answer.status, answer.text ?? JSON.stringify(answer.body)).toBe(403)
  expect((answer.body as Coded)?.code).toBe(code)
}

type MeView = {
  person?: { updatedAt?: string | null }
  wards?: { personId: string; guardianship: { id: string; updatedAt: string | null } }[]
}

async function meOf(request: APIRequestContext, token: string): Promise<MeView> {
  const me = await call<MeView>(request, 'GET', '/api/people/me', token)
  expect(me.status, JSON.stringify(me.body)).toBe(200)
  return me.body ?? {}
}

async function setLapseStart(pilotId: string, startedOn: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(`update pilot_register_pilots set lapse_started_on = $2 where id = $1`, [pilotId, startedOn])
  })
}

async function lapseNoticeKeys(pilotId: string): Promise<string[]> {
  const rows = await reminderDeliveries(pilotId)
  return [
    ...new Set(
      rows
        .filter((row) => row.template_id.includes('pilot_lapse') || row.template_id === 'club_core.access_restricted')
        .map((row) => row.idempotency_key),
    ),
  ].sort()
}

async function offboardingOf(
  request: APIRequestContext,
  token: string,
): Promise<{ deleteAfter: string | null; exportAvailable: boolean }> {
  const answer = await call<{ deleteAfter: string | null; exportAvailable: boolean }>(
    request,
    'GET',
    '/api/club_core/offboarding',
    token,
  )
  expect(answer.status, JSON.stringify(answer.body)).toBe(200)
  if (!answer.body) throw new Error('[internal] GET /api/club_core/offboarding answered no body')
  return answer.body
}

async function expectStatus(
  request: APIRequestContext,
  token: string,
  method: 'GET' | 'PUT' | 'POST',
  path: string,
  status: number,
  code?: string,
): Promise<void> {
  const answer = await call<{ code?: string }>(request, method, path, token)
  expect(answer.status, `${method} ${path} ${JSON.stringify(answer.body)}`).toBe(status)
  if (code) expect(answer.body?.code).toBe(code)
}

async function openAsPhone(page: Page, person: Person & { password: string }, path: string): Promise<void> {
  await page.context().clearCookies()
  await signInBrowserContext(page.request, person.email, person.password)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(path)
  await page.context().addCookies([{ name: 'locale', value: 'pl', url: new URL(page.url()).origin }])
  await page.reload()
}

test('TEST-PR09 the lapse rule acts only with the switch on and restores access on a decision', async ({
  request,
  page,
}, testInfo) => {
  const { token: operator } = await operatorSession(request)
  let club: CliClub | null = null
  let other: Club | null = null
  const extraUsers: string[] = []
  try {
    club = createCliClub('pr09')
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    const today = calendarDate(0, ZONE)
    // A 1-month pilot that ended 3–10 days ago, still marked Deciding.
    const start = startEndingIn(today, -10, -3)
    const past = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: counted.updatedAt,
      startDate: start,
      lengthMonths: 1,
      status: 'deciding',
      reason: 'pilot ended for the test',
    })
    expect(past.status, JSON.stringify(past.body)).toBe(200)
    // The club's people: its administrator, a coach and a guardian of a child.
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    const superToken = await getAuthToken(request, 'superadmin')
    const clubLike = {
      superToken,
      adminToken: admin.token,
      adminUserId: club.adminUserId,
      extraUserIds: [] as string[],
    } as unknown as Club
    const coach = await signedInStaff(request, clubLike, { firstName: 'Rafał', lastName: 'Trener', role: 'coach' })
    const coachLogin = await signInWithNewPassword(request, coach.userId, coach.email)
    const guardianPerson = await createPerson(request, admin.token, {
      firstName: 'Anna',
      lastName: 'Rodzic',
      birthDate: birthDateTurning(38),
    })
    const child = await createPerson(request, admin.token, {
      firstName: 'Bartek',
      lastName: 'Rodzic',
      birthDate: birthDateTurning(10),
    })
    await createGuardianship(request, admin.token, {
      guardianPersonId: guardianPerson,
      wardPersonId: child,
      relation: 'parent',
      isPrimaryPayer: true,
      validFrom: '2020-01-01',
    })
    const guardianEmail = testEmailFor('Anna')
    const account = await createAccount(request, admin.token, guardianPerson, guardianEmail)
    expect(account.status, JSON.stringify(account.body)).toBe(201)
    const guardian = {
      userId: String(account.body?.userId),
      email: guardianEmail,
      ...(await signInWithNewPassword(request, String(account.body?.userId), guardianEmail)),
    }
    const coachPerson = { userId: coach.userId, email: coach.email, ...coachLogin }
    extraUsers.push(coach.userId, guardian.userId)

    const everyRoleWorks = async (): Promise<void> => {
      await expectStatus(request, admin.token, 'GET', '/api/club_core/settings', 200)
      await expectStatus(request, coachPerson.token, 'GET', '/api/people/me', 200)
      await expectStatus(request, coachPerson.token, 'GET', '/api/groups/groups?pageSize=5', 200)
      await expectStatus(request, guardian.token, 'GET', '/api/people/me', 200)
      const saved = await updateClubSettings(request, admin.token, { defaultLocale: 'pl' })
      expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    }

    // (a) Switch off: no_decision only, however long ago the pilot ended.
    const off = runPilotDaily(club)
    expect(off).toMatchObject({
      status: 'ok',
      advance: { done: true, to: 'no_decision' },
      lapse: { done: false, skipped: 'switch_off' },
      lapseNotice: { done: false, skipped: 'switch_off' },
    })
    const longAgo = await pilotOf(request, operator, club.slug)
    const ancient = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: longAgo.updatedAt,
      startDate: calendarDate(-230, ZONE),
      reason: 'ended long ago for the test',
    })
    expect(ancient.status, JSON.stringify(ancient.body)).toBe(200)
    expect(runPilotDaily(club).lapse).toMatchObject({ done: false, skipped: 'switch_off' })
    expect(await clubPilotOf(request, admin.token)).toMatchObject({ status: 'no_decision', lapseStage: null })
    expect(await lapseNoticeKeys(counted.id)).toEqual([])
    await everyRoleWorks()
    // Back to the recent end for the switch-on part.
    const recent = await pilotOf(request, operator, club.slug)
    const restored = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: recent.updatedAt,
      startDate: start,
      reason: 'recent end again',
    })
    expect(restored.status, JSON.stringify(restored.body)).toBe(200)

    // (b) Switch on. Grace: starts today, never on an earlier day; one notice to the administrators and the operator.
    const grace = runPilotDaily(club, ON)
    expect(grace.lapse, JSON.stringify(grace)).toMatchObject({ done: true, stage: 'grace', startedOn: today })
    expect(grace.lapseNotice).toMatchObject({ done: true, notice: 'grace', operator: 'enqueued' })
    // The administrators' notice comes from the club access state (#1529).
    expect(grace.sync.notices.find((notice) => notice.kind === 'grace')?.recipients).toBeGreaterThan(0)
    const rerun = runPilotDaily(club, ON)
    expect(rerun.lapse).toMatchObject({ done: false, skipped: 'unchanged' })
    expect(rerun.lapseNotice).toMatchObject({ done: false, skipped: 'not_due' })
    expect(await clubPilotOf(request, admin.token)).toMatchObject({ lapseStage: 'grace', banner: 'ended' })
    await everyRoleWorks()
    // A public section that takes applications (set up while writes still work); the grace refuses nothing.
    const sectionSlug = 'akademia'
    const sectionId = await createStructure(request, admin.token, 'sections', { name: 'Akademia piłkarska' })
    const groupId = await createGroup(request, admin.token, { sectionId, name: 'Żaki', kind: 'team' })
    await openApplications(request, { adminToken: admin.token } as unknown as Club, {
      clubSlug: club.slug,
      sectionId,
      sectionSlug,
      groupIds: [groupId],
    })
    const ewaEmail = testEmailFor('Ewa')
    const graceApplication = await submitApplication(club.slug, sectionSlug, childApplication(ewaEmail))
    expect(graceApplication.status, JSON.stringify(graceApplication.body)).toBe(202)
    const applicationToken = await applicationConfirmToken(ewaEmail)
    // #1233: an open event with sign-up and a pitch that takes online requests, under the same public address.
    const clubFixture = {
      ...clubLike,
      tenant: { tenantId: club.tenantId, organizationId: club.organizationId },
    } as unknown as Club
    const event = await openEventWithSignup(request, clubFixture, {
      slugPrefix: 'pr09',
      categories: [{ name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, feeStandard: 15000 }],
    })
    const categoryId = event.categories[0]?.id ?? ''
    const pitch = await createStructure(request, admin.token, 'places', {
      name: 'Boisko PR09',
      kind: 'pitch',
      capacityGroups: 1,
    })
    await setOpeningHours(request, admin.token, pitch, ORLIK_HOURS)
    const windows = await bulkAvailability(request, admin.token, {
      placeIds: [pitch],
      mode: 'replace',
      validFrom: today,
      windows: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, from: '08:00', to: '16:00' })),
    })
    expect(windows.status, JSON.stringify(windows.body)).toBe(200)
    const rate = await postRate(request, admin.token, {
      placeId: pitch,
      validFrom: today,
      renterCategory: 'external_commercial',
      pricePer90: 25_000,
    })
    expect(rate.status, JSON.stringify(rate.body)).toBe(201)
    const placeSlug = 'boisko-pr09'
    const placePublic = await setPlacePublic(request, admin.token, pitch, {
      publicSlug: placeSlug,
      isPublicSchedule: true,
      acceptsOnlineRequests: true,
    })
    expect(placePublic.status, JSON.stringify(placePublic.body)).toBe(200)
    // `openEventWithSignup` published the club under its own slug: one address for every form again.
    await publish(request, admin.token, club.slug, [
      'description_schedule',
      'conditions',
      'contact',
      'events',
      'places_calendar',
      'online_requests',
    ])
    const slotDay = nextWeekday(addDays(today, 8), 'WE')
    const entryEmail = uniqueAddress('pr09-entry')
    const graceEntry = await submitEntry(club.slug, event.eventSlug, teamEntry(categoryId, entryEmail))
    expect(graceEntry.status, graceEntry.text).toBe(202)
    const entryToken = await entryConfirmToken(entryEmail)
    const rentalEmail = uniqueAddress('pr09-rental')
    const graceRental = await submitRequest(
      club.slug,
      placeSlug,
      requestForm(zoneInstant(slotDay, '10:00'), rentalEmail),
    )
    expect(graceRental.status, graceRental.text).toBe(202)
    const rentalToken = await confirmationToken(rentalEmail)
    // People whose rights the administrator carries out later, and a ward's trips consent the guardian withdraws.
    const leaving = await createPerson(request, admin.token, {
      firstName: 'Celina',
      lastName: 'Odchodząca',
      birthDate: birthDateTurning(30),
    })
    const erased = await createPerson(request, admin.token, {
      firstName: 'Damian',
      lastName: 'Usuwany',
      birthDate: birthDateTurning(31),
    })
    const graceMe = await meOf(request, guardian.token)
    const graceWard = graceMe.wards?.find((entry) => entry.personId === child)
    const trips = await setConsents(
      request,
      guardian.token,
      String(graceWard?.guardianship.id),
      { trips: true, regulations: true },
      graceWard?.guardianship.updatedAt,
    )
    expect(trips.status, JSON.stringify(trips.body)).toBe(200)

    // Read-only: 14 days later. The job records the club's 90-day offboarding notice.
    await setLapseStart(counted.id, calendarDate(-15, ZONE))
    const readOnly: DailyRun = runPilotDaily(club, ON)
    expect(readOnly.lapse).toMatchObject({ done: true, stage: 'read_only' })
    expect(readOnly.lapse.deleteAfter).toBeTruthy()
    expect(readOnly.lapseNotice).toMatchObject({ done: true, notice: 'read_only' })
    const notice = await offboardingOf(request, admin.token)
    expect(notice.exportAvailable).toBe(true)
    const days = (new Date(String(notice.deleteAfter)).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(89)
    expect(days).toBeLessThanOrEqual(90)
    expect(await clubPilotOf(request, admin.token)).toMatchObject({ lapseStage: 'read_only' })

    // The administrator reads and exports; every save is refused.
    await expectStatus(request, admin.token, 'GET', '/api/club_core/settings', 200)
    await expectStatus(request, admin.token, 'GET', '/api/people/persons?pageSize=5', 200)
    const save = await updateClubSettings(request, admin.token, { defaultLocale: 'pl' })
    expect(save.status, JSON.stringify(save.body)).toBe(403)
    expect(save.body?.code).toBe('club_read_only')
    const person = await call<{ code?: string }>(request, 'POST', '/api/people/persons', admin.token, {
      data: { firstName: 'Nowy', lastName: 'Zawodnik', birthDate: birthDateTurning(9) },
    })
    expect(person.status, JSON.stringify(person.body)).toBe(403)
    expect(person.body?.code).toBe('club_read_only')
    const exported = await call(request, 'POST', '/api/club_core/offboarding/export', admin.token, { data: {} })
    expect(exported.status, JSON.stringify(exported.body)).toBe(202)

    // The coach and the guardian: no access, the message page instead of the club.
    for (const user of [coachPerson, guardian]) {
      await expectStatus(request, user.token, 'GET', '/api/auth/profile', 200)
      await expectStatus(request, user.token, 'GET', '/api/groups/member-groups', 403, 'club_access_lapsed')
    }
    await expectStatus(request, coachPerson.token, 'GET', '/api/groups/groups?pageSize=5', 403, 'club_access_lapsed')
    // #1233 M-1: the data-subject rights stay open. The guardian reads and corrects their own data and withdraws the
    // ward's image consent; the administrator withdraws a consent on a person's behalf.
    const me = await meOf(request, guardian.token)
    const corrected = await call<{ code?: string }>(request, 'PUT', '/api/people/me', guardian.token, {
      data: { phone: '600 700 800' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(me.person?.updatedAt) },
    })
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(200)
    const ward = me.wards?.find((entry) => entry.personId === child)
    if (!ward) throw new Error('[test] the child is not a ward of the guardian')
    const withdrawn = await call<{ code?: string }>(
      request,
      'POST',
      `/api/people/guardianships/${ward.guardianship.id}/consents`,
      guardian.token,
      {
        data: { consents: { image: false } },
        headers: ward.guardianship.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: ward.guardianship.updatedAt } : {},
      },
    )
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)
    await expectStatus(request, guardian.token, 'GET', '/api/people/me/departure-requests', 200)
    const filed = await call<{ batchId?: string }>(
      request,
      'POST',
      '/api/people/me/departure-requests',
      guardian.token,
      {
        data: { subjectPersonIds: [guardianPerson], erasure: false, note: 'Przeprowadzka' },
      },
    )
    expect(filed.status, JSON.stringify(filed.body)).toBe(201)
    // The administrator carries out the rights: a consent withdrawn on the guardian's behalf, a correction, a
    // departure request recorded, an erasure and a departure.
    const onBehalf = await meOf(request, guardian.token)
    const onBehalfWard = onBehalf.wards?.find((entry) => entry.personId === child)
    const adminWithdrawn = await setConsents(
      request,
      admin.token,
      String(onBehalfWard?.guardianship.id),
      { regulations: false },
      onBehalfWard?.guardianship.updatedAt,
    )
    expect(adminWithdrawn.status, JSON.stringify(adminWithdrawn.body)).toBe(200)
    const adminCorrected = await call(request, 'PUT', '/api/people/persons', admin.token, {
      data: { id: leaving, phone: '600 100 300' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await personVersion(request, admin.token, leaving) },
    })
    expect(adminCorrected.status, JSON.stringify(adminCorrected.body)).toBe(200)
    // A departure today, then an erasure request recorded for one of the two and carried out.
    const lastDay = today
    const plan = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin.token, {
      data: { personIds: [leaving, erased], lastDay },
    })
    expect(plan.status, JSON.stringify(plan.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin.token, {
      data: { personIds: [leaving, erased], lastDay, previewToken: plan.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin.token, {
      data: { subjectPersonId: erased, requesterKind: 'self', erasure: true, note: 'Prośba o usunięcie danych' },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const anonymized = await call(request, 'POST', `/api/people/persons/${erased}/anonymize`, admin.token, {
      data: { requestId: String(recorded.body?.id), confirmLastName: 'Usuwany' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await personVersion(request, admin.token, erased) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    // #1233 M-2: no public intake of the read-only club takes a new person's data, nor confirms one sent before.
    expectRefused(
      await submitApplication(club.slug, sectionSlug, childApplication(testEmailFor('Iga'))),
      'club_unavailable',
    )
    expectRefused(await confirmApplication(club.slug, applicationToken), 'club_unavailable')
    expectRefused(
      await submitEntry(club.slug, event.eventSlug, teamEntry(categoryId, uniqueAddress('pr09-late'))),
      'club_unavailable',
    )
    expectRefused(await confirmEntry(club.slug, entryToken), 'club_unavailable')
    expectRefused(
      await submitRequest(club.slug, placeSlug, requestForm(zoneInstant(slotDay, '12:00'), uniqueAddress('pr09-late'))),
      'club_unavailable',
    )
    expectRefused(await verifyRequest(rentalToken), 'club_unavailable')
    // The confirmation link sent during the grace says so on its page (not the generic failure).
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/p/${club.slug}/applications/confirm/${encodeURIComponent(applicationToken)}`)
    await page.getByTestId('enrolment-confirm').click()
    await expect(page.getByTestId('enrolment-confirm-unavailable')).toBeVisible()
    await openAsPhone(page, guardian, '/club')
    await expect(page).toHaveURL(/\/club\/lapsed$/)
    await expect(page.getByTestId('pilot-lapsed-page')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(uiText('club_core.access.lapsedPage.title'))
    await expect(page.getByTestId('pilot-lapsed-rights')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376)
    await testInfo.attach('pr09-guardian-lapsed-375-pl', { body: await page.screenshot(), contentType: 'image/png' })
    // The profile (consents, own data) and the leave page open from the message page; any other page does not.
    // Every read those pages send that the club access state refuses (403) handles the refusal itself: without
    // `x-om-forbidden-redirect: 0` it would raise the platform's "Access denied" flash, which replaces the save's (#1727).
    const loudRefusals: string[] = []
    const onRefusal = (response: Response) => {
      if (response.status() !== 403) return
      const own = response.request().headers()['x-om-forbidden-redirect'] === '0'
      if (!own) loudRefusals.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
    }
    page.on('response', onRefusal)
    await page.getByTestId('pilot-lapsed-profile').click()
    await expect(page).toHaveURL(/\/club\/profile$/)
    await expect(page.getByText('Bartek').first()).toBeVisible()
    await testInfo.attach('pr09-guardian-profile-375-pl', { body: await page.screenshot(), contentType: 'image/png' })
    // The ward's page from the profile: the guardian withdraws the ward's trips consent by clicking (the review of #1255).
    await page.locator(`a[href="/club/wards/${child}"]`).first().click()
    await expect(page).toHaveURL(new RegExp(`/club/wards/${child}$`))
    const tripsSwitch = page.locator('#club-ward-consent-trips')
    await expect(tripsSwitch).toBeChecked()
    await tripsSwitch.click()
    await expect(tripsSwitch).not.toBeChecked()
    await page.getByRole('button', { name: uiText('people.club.ward.actions.save', { exact: true }) }).click()
    await expect(page.getByText(uiText('people.club.ward.flash.saved')).first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    page.off('response', onRefusal)
    expect(
      loudRefusals,
      'refused reads on the lapsed profile and ward pages without their own refusal handling',
    ).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376)
    await testInfo.attach('pr09-guardian-ward-375-pl', { body: await page.screenshot(), contentType: 'image/png' })
    const afterClick = await meOf(request, guardian.token)
    const wardAfter = afterClick.wards?.find((entry) => entry.personId === child) as
      { guardianship: { consents?: { trips?: { granted?: boolean } } } } | undefined
    expect(wardAfter?.guardianship.consents?.trips?.granted).toBe(false)
    await page.goto('/club/profile/leave')
    await expect(page).toHaveURL(/\/club\/profile\/leave$/)
    await page.goto('/club/profile/password')
    await expect(page).toHaveURL(/\/club\/lapsed$/)
    await openAsPhone(page, coachPerson, '/backend')
    await expect(page).toHaveURL(/\/club\/lapsed$/)
    await expect(page.getByTestId('pilot-lapsed-page')).toBeVisible()

    // The administrator's panel: the read-only banner.
    await page.context().clearCookies()
    await signInBrowserContext(page.request, club.email, admin.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/backend/club/settings')
    const banner = page.getByTestId('pilot-register-banner')
    await expect(banner).toBeVisible()
    await expect(banner).toHaveAttribute('data-lapse-stage', 'read_only')
    await expect(banner).toContainText(uiText('club_core.access.banner.lapse.read_only.title'))
    await expect(page.getByTestId('pilot-register-settings-lapse')).toHaveText(
      uiText('club_core.access.stage.read_only'),
    )
    await testInfo.attach('pr09-admin-read-only', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    // 30 and 7 days before the deletion date: one notice each; reruns send nothing.
    await setLapseStart(counted.id, calendarDate(-(14 + 60), ZONE))
    expect(runPilotDaily(club, ON).lapseNotice).toMatchObject({ done: true, notice: 'del30' })
    expect(runPilotDaily(club, ON).lapseNotice).toMatchObject({ done: false, skipped: 'not_due' })
    await setLapseStart(counted.id, calendarDate(-(14 + 83), ZONE))
    expect(runPilotDaily(club, ON).lapseNotice).toMatchObject({ done: true, notice: 'del7' })
    expect(runPilotDaily(club, ON).lapseNotice).toMatchObject({ done: false, skipped: 'not_due' })

    // Due for deletion: listed "Do usunięcia", nothing deleted.
    await setLapseStart(counted.id, calendarDate(-105, ZONE))
    const due = runPilotDaily(club, ON)
    expect(due.lapse).toMatchObject({ done: true, stage: 'due_for_deletion' })
    expect(due.lapseNotice).toMatchObject({ done: false, skipped: 'not_due' })
    const listed = await call<{ items: { id: string; lapseStage: string | null; deletionDate: string | null }[] }>(
      request,
      'GET',
      '/api/pilot_register/pilots?lapseStage=due_for_deletion',
      operator,
    )
    expect(listed.status).toBe(200)
    expect(listed.body?.items.map((item) => item.id)).toContain(counted.id)
    const status = mercato(['pilot_register', 'lapse-status']) as {
      switchOn: boolean
      dueForDeletion: { slug: string | null; dryRun: string | null }[]
    }
    expect(status.dueForDeletion.find((entry) => entry.slug === club?.slug)?.dryRun).toContain('--dry-run')
    const keys = await lapseNoticeKeys(counted.id)
    for (const step of ['grace', 'read_only', 'del30', 'del7']) {
      expect(keys.filter((key) => key.endsWith(`:${step}`))).toHaveLength(1)
      expect(keys.filter((key) => key.endsWith(`:${step}:operator`))).toHaveLength(1)
    }
    await expectStatus(request, coachPerson.token, 'GET', '/api/groups/groups?pageSize=5', 403, 'club_access_lapsed')
    await expectStatus(request, coachPerson.token, 'GET', '/api/people/me', 200)
    // #1233: due for deletion is as strict as read-only — writes and intakes refused, the rights open.
    expectRefused(await updateClubSettings(request, admin.token, { defaultLocale: 'en' }), 'club_read_only')
    expectRefused(
      await submitApplication(club.slug, sectionSlug, childApplication(testEmailFor('Iga'))),
      'club_unavailable',
    )
    const dueMe = await meOf(request, guardian.token)
    const dueCorrected = await call(request, 'PUT', '/api/people/me', guardian.token, {
      data: { phone: '600 700 900' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(dueMe.person?.updatedAt) },
    })
    expect(dueCorrected.status, JSON.stringify(dueCorrected.body)).toBe(200)
    const dueWard = dueMe.wards?.find((entry) => entry.personId === child)
    const dueWithdrawn = await setConsents(
      request,
      guardian.token,
      String(dueWard?.guardianship.id),
      { image: false },
      dueWard?.guardianship.updatedAt,
    )
    expect(dueWithdrawn.status, JSON.stringify(dueWithdrawn.body)).toBe(200)

    // The operator's dry run once the notice has run out: it lists what would go and deletes nothing.
    await withClient(async (client) => {
      await client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 day'
          where organization_id = $1`,
        [club?.organizationId],
      )
    })
    const dry = clubCoreCli(['delete-club', '--slug', club.slug, '--confirm', club.slug, '--dry-run'])
    expect(dry.exitCode, JSON.stringify(dry.output) + dry.stderr).toBe(0)
    expect(dry.output).toMatchObject({ status: 'dry-run', slug: club.slug })
    await expectStatus(request, admin.token, 'GET', '/api/club_core/settings', 200)

    // Another club is never touched.
    other = await createClub(request, 'pr09-other')
    const otherSave = await updateClubSettings(request, other.adminToken, { defaultLocale: 'pl' })
    expect(otherSave.status, JSON.stringify(otherSave.body)).toBe(200)

    // Marking the club paid clears the lapse, withdraws the notice and restores every role at once.
    const before = await pilotOf(request, operator, club.slug)
    const paid = await pilotWrite(request, operator, counted.id, 'mark-paid', {
      updatedAt: before.updatedAt,
      firstPaidMonth: `${today.slice(0, 8)}01`,
      agreedTierLabel: 'S',
    })
    expect(paid.status, JSON.stringify(paid.body)).toBe(200)
    expect(paid.body).toMatchObject({ status: 'paid', lapseStage: null })
    expect((await offboardingOf(request, admin.token)).deleteAfter).toBeNull()
    expect(await clubPilotOf(request, admin.token)).toMatchObject({ status: 'paid', lapseStage: null })
    await everyRoleWorks()
    const paidApplication = await submitApplication(club.slug, sectionSlug, childApplication(testEmailFor('Iga')))
    expect(paidApplication.status, JSON.stringify(paidApplication.body)).toBe(202)
  } finally {
    if (extraUsers.length > 0) {
      const superToken = await getAuthToken(request, 'superadmin')
      for (const userId of extraUsers) await deleteUserIfExists(request, superToken, userId)
    }
    if (other) await other.cleanup()
    if (club) await removeCliClub(request, club)
  }
})
