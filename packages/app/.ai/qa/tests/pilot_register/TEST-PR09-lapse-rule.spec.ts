import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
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
import { childApplication, createGroup, openApplications, submitApplication } from '../_fixtures/enrolment'
import { signedInStaff } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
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
// #1233 (security report M-1, M-2): while the club is read-only the data-subject rights stay open — the guardian still
// reads and corrects their own data and withdraws a ward's consent through the API and opens the profile from the
// message page, while every other club route stays refused — and the public sign-up form of the club answers 403
// `club_unavailable` instead of taking a new child's data; it takes applications again once the club is paid.
test.describe.configure({ timeout: 900_000 })

const ZONE = 'Europe/Warsaw'
const ON = { VEREINO_PILOT_LAPSE_RULE: 'on' }

type Person = { userId: string; email: string; token: string }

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
    ...new Set(rows.filter((row) => row.template_id.includes('pilot_lapse')).map((row) => row.idempotency_key)),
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
    expect(grace.lapseNotice.recipients).toBeGreaterThan(0)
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
    const graceApplication = await submitApplication(club.slug, sectionSlug, childApplication(testEmailFor('Ewa')))
    expect(graceApplication.status, JSON.stringify(graceApplication.body)).toBe(202)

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
    // #1233 M-2: the public sign-up form of the read-only club takes no new child's data.
    const lapsedApplication = await submitApplication(club.slug, sectionSlug, childApplication(testEmailFor('Iga')))
    expect(lapsedApplication.status, JSON.stringify(lapsedApplication.body)).toBe(403)
    expect((lapsedApplication.body as { code?: string } | null)?.code).toBe('club_unavailable')
    await openAsPhone(page, guardian, '/club')
    await expect(page).toHaveURL(/\/club\/lapsed$/)
    await expect(page.getByTestId('pilot-lapsed-page')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(uiText('pilot_register.lapsedPage.title'))
    await expect(page.getByTestId('pilot-lapsed-rights')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376)
    await testInfo.attach('pr09-guardian-lapsed-375-pl', { body: await page.screenshot(), contentType: 'image/png' })
    // The profile (consents, own data) and the leave page open from the message page; any other page does not.
    await page.getByTestId('pilot-lapsed-profile').click()
    await expect(page).toHaveURL(/\/club\/profile$/)
    await expect(page.getByText('Bartek').first()).toBeVisible()
    await testInfo.attach('pr09-guardian-profile-375-pl', { body: await page.screenshot(), contentType: 'image/png' })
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
    await expect(banner).toContainText(uiText('pilot_register.banner.lapse.read_only.title'))
    await expect(page.getByTestId('pilot-register-settings-lapse')).toHaveText(
      uiText('pilot_register.lapse.stage.read_only'),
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
